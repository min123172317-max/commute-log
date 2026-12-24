'use strict';
process.env.TZ='Asia/Seoul';
// 지도 시험: 누르기 전에는 바깥 서버에 접속하지 않고, 누르면 경로·정차가 지도에 그려지며, 지도 그림을 못 받아도 멈추지 않음.
// 지도 그림은 가짜로 돌려준다(시험이 지도 서버를 두드리지 않게).
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path');
const C=require('../core.js'),{makeTrip}=require('./sim.js');
const OUT=process.argv[2]||'.',root=path.join(__dirname,'..'),MIME={'.js':'text/javascript','.css':'text/css'};
const TILE=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mM8c+bMfwAGgAL+3kqfbAAAAABJRU5ErkJggg==','base64');
const srv=http.createServer((q,r)=>{let f=q.url.split('?')[0];if(f==='/')f='/index.html';const p=path.join(root,f);
  if(!fs.existsSync(p)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':MIME[path.extname(f)]||'text/html; charset=utf-8'});r.end(fs.readFileSync(p))});
const must=(c,m)=>{if(!c)throw new Error(m)};
(async()=>{
  await new Promise(r=>srv.listen(8767,r));
  const st=new Date(2026,11,14,6,30).getTime(),t=makeTrip('m1',st,'A','out',55,3);C.finalizeTrip(t,t.pts[t.pts.length-1][0]+5000,'manual');
  const b=await chromium.launch(),ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,locale:'ko-KR',serviceWorkers:'block'});
  for(const mode of ['ok','fail']){
    const pg=await ctx.newPage(),out=[],errs=[];pg.on('pageerror',e=>errs.push(e.message));
    await pg.route(u=>u.hostname!=='localhost',r=>{out.push(r.request().url());return mode==='ok'?r.fulfill({status:200,contentType:'image/png',body:TILE}):r.abort()});
    await pg.goto('http://localhost:8767/');
    await pg.evaluate(async t=>{await DB.put(t);await loadTrips();openResult(TRIPS.find(x=>x.id==='m1'))},t);
    must(await pg.isVisible('svg.route'),'선 그림이 없음');must(out.length===0,'누르기 전에 바깥 접속: '+out[0]);
    await pg.click('#btnMap');await pg.waitForSelector('.map .leaflet-overlay-pane path',{state:'attached',timeout:8000});await pg.waitForTimeout(500);
    must(out.length>0&&out.every(u=>u.startsWith('https://tile.openstreetmap.org/')),'지도 주소가 다름: '+out[0]);
    const n=await pg.locator('.map .leaflet-overlay-pane path').count();must(n===3+t.sum.stops.length,'지도에 그린 것 '+n+'개');
    must(await pg.isVisible('.leaflet-control-attribution'),'지도 출처 표시가 없음');
    must(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'옆으로 넘침');
    must(!errs.length,errs.join());if(mode==='ok')await pg.screenshot({path:OUT+'/map.png',fullPage:true});await pg.close();
  }
  // 어떤 화면에서든 글자 대비·이름 없는 단추 같은 문제가 없어야 함(axe-core)
  let axe;try{axe=require.resolve('axe-core/axe.min.js')}catch(e){console.log('axe-core 없음 → npm i --prefix test 뒤 다시(읽기 쉬움 검사 건너뜀)')}
  if(axe){const pg=await ctx.newPage(),bad=[];await pg.goto('http://localhost:8767/');await pg.addScriptTag({path:axe});
    const scan=async name=>{const v=await pg.evaluate(()=>axe.run(document,{runOnly:['wcag2a','wcag2aa']}).then(r=>r.violations.map(x=>x.id+' '+x.nodes.length+'곳 '+x.nodes.slice(0,3).map(n=>n.target+' '+(n.any[0]?n.any[0].message:'')).join(' / '))));v.forEach(x=>bad.push(name+': '+x))};
    await pg.evaluate(t=>openResult(t),t);await scan('결과');
    await pg.evaluate(()=>goHome());
    for(const v of ['home','time','sig','set']){await pg.click(`nav [data-v=${v}]`);await scan(v)}
    must(!bad.length,'읽기 어려운 곳\n'+bad.join('\n'));console.log('읽기 쉬움 검사 통과(5개 화면)')}
  await b.close();srv.close();console.log('지도 시험 통과');
})().catch(e=>{console.error(e);process.exit(1)});
