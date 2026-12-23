'use strict';
process.env.TZ='Asia/Seoul'; // 가짜 기록의 시각이 브라우저(한국 시각)와 같게
// 화면 시험: 가짜 기록 27개를 넣고, 단축어 주소(?go=1)로 열어 가짜 GPS로 한 번 달려 봅니다.
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path');
const C=require('../core.js'),{makeTrip}=require('./sim.js');
const OUT=process.argv[2]||'.';
const root=path.join(__dirname,'..');
const srv=http.createServer((q,r)=>{let f=q.url.split('?')[0];if(f==='/')f='/index.html';const p=path.join(root,f);
  if(!fs.existsSync(p)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':f.endsWith('.js')?'text/javascript':'text/html; charset=utf-8'});r.end(fs.readFileSync(p))});
(async()=>{
  await new Promise(r=>srv.listen(8765,r));
  const day=86400000,base=new Date(2026,11,1,6,30,0).getTime(),trips=[];
  for(let i=0;i<14;i++){const rk=i%5===4?'B':'A',st=base+i*day+(i%4)*7*60000+i*13000;
    for(const t of [makeTrip('o'+i,st,rk,'out',i%3===0?50:60,i+1),makeTrip('i'+i,st+10*3600000,'A','in',55,100+i)]){C.finalizeTrip(t,t.pts[t.pts.length-1][0]+5000,'manual');trips.push(t)}}
  const live=makeTrip('live',0,'A','out',58,999).pts; // 시각은 재생할 때 다시 매김
  const b=await chromium.launch(),ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,locale:'ko-KR',timezoneId:'Asia/Seoul'});
  const pg=await ctx.newPage();const errs=[];pg.on('pageerror',e=>errs.push(e.message));pg.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
  await pg.clock.install({time:new Date(2026,11,15,6,33,0)});
  await pg.addInitScript(()=>{window.__cb=null;navigator.geolocation.watchPosition=(ok)=>{window.__cb=ok;return 1};navigator.geolocation.clearWatch=()=>{window.__cb=null};
    window.confirm=()=>true});
  await pg.goto('http://localhost:8765/');
  await pg.evaluate(async ts=>{for(const t of ts)await DB.put(t);settings.sig=[];settings.per='2026-12-01';saveSettings()},trips);
  // 신호 주기 하나 넣어 두기(5km 지점, 150초)
  await pg.evaluate(async()=>{await loadTrips();const s=buildSignals(TRIPS,'out',[]).find(x=>Math.abs(x.od-5000)<300);settings.sig=[{dir:'out',la:s.la,lo:s.lo,name:'시험사거리',cycle:150}];settings.dir='in';saveSettings()});
  // 홈: 도착 목표 07:30 → 출발 시각과 남은 시간(지금 06:33). 화면이 옆으로 넘치지 않는지도 봄
  const noOverflow=async name=>{const w=await pg.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);if(w>0)throw new Error(name+' 화면이 옆으로 '+w+'px 넘침')};
  await pg.evaluate(async()=>{settings.dir='out';settings.tgt_out='07:30';saveSettings();await goHome()});
  const plan=await pg.textContent('#planBox');
  if(!/07:0\d 출발/.test(plan)||!/3\d분 뒤/.test(plan)||!/평일/.test(plan))throw new Error('홈 출발 안내가 이상함: '+plan);
  await noOverflow('홈');await pg.screenshot({path:OUT+'/home_plan.png',fullPage:true});
  await pg.clock.runFor(40*60000); // 07:13 → 출발 시각이 지남
  const late=await pg.textContent('#planBox');if(!/지남/.test(late))throw new Error('출발 시각이 지났는데 알리지 않음: '+late);
  await pg.screenshot({path:OUT+'/home_late.png'});
  await pg.fill('#homeTgt','08:10');await pg.dispatchEvent('#homeTgt','change');
  if(!/07:4\d 출발/.test(await pg.textContent('#planBox')))throw new Error('홈에서 목표 시각을 바꿔도 반영되지 않음');
  await pg.evaluate(()=>{settings.tgt_out='07:30';settings.dir='in';saveSettings()});
  await pg.goto('http://localhost:8765/?go=1');await pg.clock.runFor(500);
  if(!(await pg.isVisible('#v-rec')))throw new Error('?go=1 자동 시작 실패');
  let tips=new Set(),shot=false,etaTxt='';
  const feed=async p=>{await pg.evaluate(p=>{window.__cb&&window.__cb({coords:{latitude:p[1],longitude:p[2],accuracy:p[3],speed:p[4]},timestamp:Date.now()})},p);await pg.clock.runFor(1000)};
  for(let i=0;i<live.length;i++){
    await feed(live[i]);
    if(i%5===0){const t=await pg.evaluate(()=>document.querySelector('#r-adv').classList.contains('hide')?'':document.querySelector('#r-tip').textContent);if(t)tips.add(t.replace(/\d+/g,'N'));
      if(!shot&&/km\/h|통과/.test(t)){await pg.screenshot({path:OUT+'/hud.png'});shot=true;await noOverflow('운행');etaTxt=await pg.textContent('#r-eta')}}
    if(i===300&&!shot)await pg.screenshot({path:OUT+'/hud0.png'});
  }
  const dirLive=await pg.evaluate(()=>rec&&rec.dir);
  const lastP=live[live.length-1];
  for(let i=0;i<140&&await pg.isVisible('#v-rec');i++)await feed([0,lastP[1],lastP[2],8,0]);
  if(!(await pg.isVisible('#v-result')))throw new Error('도착 자동 종료 실패');
  await pg.screenshot({path:OUT+'/result.png',fullPage:true});
  const res=await pg.evaluate(()=>{const t=done()[0];return {dir:t.dir,route:t.route,why:t.routeWhy,by:t.endedBy,min:Math.round(t.sum.durSec/60),stops:t.sum.stops.length,coarse:!!t.sum.coarse}});
  await pg.click('#btnResHome');await pg.clock.runFor(300);await pg.screenshot({path:OUT+'/home.png',fullPage:true});
  await pg.click('nav [data-v=time]');await pg.clock.runFor(300);await pg.click('#segStat [data-v=out]');await pg.fill('#tgt','07:30');await pg.dispatchEvent('#tgt','change');await pg.screenshot({path:OUT+'/time.png',fullPage:true});await noOverflow('시간표');
  const ttRows=await pg.locator('.tt').count(),listed=await pg.locator('#tripList .trip').count();await pg.click('#btnMore');const listed2=await pg.locator('#tripList .trip').count();
  await pg.setViewportSize({width:320,height:568});await noOverflow('시간표(작은 폰)');await pg.click('nav [data-v=home]');await pg.clock.runFor(300);await noOverflow('홈(작은 폰)');await pg.screenshot({path:OUT+'/home_320.png'});await pg.setViewportSize({width:390,height:844});
  await pg.click('nav [data-v=sig]');await pg.clock.runFor(300);await pg.click('#segSig [data-v=out]');await pg.screenshot({path:OUT+'/sig.png',fullPage:true});await noOverflow('신호');
  await pg.click('nav [data-v=set]');await pg.screenshot({path:OUT+'/set.png',fullPage:true});
  // 끊김 시험: 시작 직후 페이지가 죽고 40분 뒤 종료 주소로 열림 → 간이 기록
  await pg.clock.runFor(5*60000);await pg.goto('http://localhost:8765/?go=1');await pg.clock.runFor(500);
  await pg.waitForSelector('#v-rec:not(.hide)',{timeout:5000});const st2=true;await pg.evaluate(()=>saveRec());await pg.clock.runFor(100);
  await pg.goto('about:blank');await pg.clock.runFor(40*60000);
  await pg.goto('http://localhost:8765/?stop=1');await pg.clock.runFor(500);await pg.waitForSelector('#v-result:not(.hide)',{timeout:5000});
  const res2=await pg.evaluate(()=>{const t=done()[0];return {coarse:!!t.sum.coarse,min:Math.round(t.sum.durSec/60),by:t.endedBy}});
  // 이어받기: 기록 중 새로 고침
  await pg.clock.runFor(5*60000);await pg.goto('http://localhost:8765/?go=1');await pg.clock.runFor(500);await pg.waitForSelector('#v-rec:not(.hide)',{timeout:5000});await pg.evaluate(()=>saveRec());await pg.reload();await pg.clock.runFor(500);await pg.waitForSelector('#v-rec:not(.hide)',{timeout:5000});
  const resumed=await pg.evaluate(()=>!!rec&&document.querySelector('#v-home').classList.contains('hide'));
  console.log(JSON.stringify({plan:plan.replace(/\s+/g,' '),late:late.replace(/\s+/g,' '),etaTxt,ttRows,listed,listed2,dirLive,res,tips:[...tips],started2:st2,res2,resumed,errs},null,1));
  await b.close();srv.close();
  if(!/남음/.test(etaTxt)||ttRows<2||listed!==8||listed2<=8||errs.length||dirLive!=='out'||res.route!=='A'||res.by!=='auto'||!res2.coarse||res2.min!==40||!resumed)process.exit(1);
})().catch(e=>{console.error(e);process.exit(1)});
