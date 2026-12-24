'use strict';
// 단축어 시험: ?go=1, ?stop=1 이 늘 '새 탭'으로 열려도 기록 하나가 망가지지 않는지 봅니다.
process.env.TZ='Asia/Seoul';
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert');
const {makeTrip}=require('./sim.js');
const root=path.join(__dirname,'..'),URL0='http://localhost:8766/';
const srv=http.createServer((q,r)=>{let f=q.url.split('?')[0];if(f==='/')f='/index.html';const p=path.join(root,f);
  if(!fs.existsSync(p)){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':f.endsWith('.js')?'text/javascript':'text/html; charset=utf-8'});r.end(fs.readFileSync(p))});
(async()=>{
  await new Promise(r=>srv.listen(8766,r));
  const b=await chromium.launch(),errs=[],pts=makeTrip('x',0,'A','out',58,999).pts;
  const fresh=async()=>{
    const ctx=await b.newContext({viewport:{width:390,height:844},locale:'ko-KR',timezoneId:'Asia/Seoul',serviceWorkers:'block'});
    await ctx.clock.install({time:new Date(2026,11,15,6,33,0)});
    await ctx.addInitScript(()=>{window.__cb=null;navigator.geolocation.watchPosition=ok=>{window.__cb=ok;return 1};navigator.geolocation.clearWatch=()=>{window.__cb=null};window.confirm=()=>true});
    const open=async q=>{const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(URL0+q);await ctx.clock.runFor(500);await p.waitForTimeout(150);return p};
    const drive=async(p,i0,i1)=>{for(let i=i0;i<i1;i++){await p.evaluate(q=>window.__cb&&window.__cb({coords:{latitude:q[1],longitude:q[2],accuracy:q[3],speed:q[4]}}),pts[i]);await ctx.clock.runFor(1000)}};
    const wait=async(p,ms)=>{await ctx.clock.runFor(ms);await p.waitForTimeout(150)};
    const db=p=>p.evaluate(async()=>(await DB.all()).map(t=>({id:t.id,status:t.status,by:t.endedBy,n:t.pts.length,min:t.sum?Math.round(t.sum.durSec/60):null})));
    return {ctx,open,drive,wait,db};
  };
  const fails=[],check=async(name,fn)=>{try{await fn();console.log('통과 ·',name)}catch(e){fails.push(name);console.log('실패 ·',name,'→',e.message.split('\n')[0])}};

  await check('새 탭에서 종료하면 옛 탭이 끝난 기록을 되돌리지 않음',async()=>{
    const s=await fresh(),a=await s.open('?go=1');await s.drive(a,0,400);
    const z=await s.open('?stop=1');await z.waitForSelector('#v-result:not(.hide)',{timeout:3000});
    const before=await s.db(z);assert.strictEqual(before[0].status,'done');
    await s.wait(a,12000); // 옛 탭이 계속 살아 있음
    assert.deepStrictEqual(await s.db(z),before);
    assert(!(await a.isVisible('#v-rec')),'옛 탭이 아직 운행 화면');
    await s.ctx.close();
  });
  await check('새 탭에서 삭제한 기록이 옛 탭 때문에 되살아나지 않음',async()=>{
    const s=await fresh(),a=await s.open('?go=1');await s.drive(a,0,400);
    const z=await s.open('?stop=1');await z.waitForSelector('#v-result:not(.hide)',{timeout:3000});await z.click('#btnResDel');
    await s.wait(a,12000);assert.deepStrictEqual(await s.db(z),[]);await s.ctx.close();
  });
  await check('시작 주소가 또 열리면 새 탭이 이어받고 점이 줄지 않음',async()=>{
    const s=await fresh(),a=await s.open('?go=1');await s.drive(a,0,300);
    const c=await s.open('?go=1');await s.drive(c,300,500);await s.wait(a,12000);
    const r=await s.db(c);assert.strictEqual(r.length,1);assert(r[0].n>=480,'점 '+r[0].n);
    assert(await c.isVisible('#v-rec'));assert(!(await a.isVisible('#v-rec')),'두 탭이 같이 기록 중');await s.ctx.close();
  });
  for(const [name,n] of [['주행 중',400],['출발 직후(3분 안)',100]])await check(name+' 블루투스가 잠깐 끊겼다 붙으면 같은 기록으로 이어짐',async()=>{
    const s=await fresh(),a=await s.open('?go=1');await s.drive(a,0,n);
    await s.open('?stop=1');await s.wait(a,20000);
    const c=await s.open('?go=1');assert(await c.isVisible('#v-rec'),'이어지지 않음');await s.drive(c,n+20,n+200);
    const z=await s.open('?stop=1');await z.waitForSelector('#v-result:not(.hide)',{timeout:3000});
    const r=await s.db(z);assert.strictEqual(r.length,1);assert.strictEqual(r[0].status,'done');assert(r[0].n>=n+170,'점 '+r[0].n);await s.ctx.close();
  });
  await check('도착을 직접 누른 직후의 시작·종료 주소는 기록을 건드리지 않음',async()=>{
    const s=await fresh(),a=await s.open('?go=1');await s.drive(a,0,400);await a.click('#btnStop');await a.waitForSelector('#v-result:not(.hide)',{timeout:3000});
    const before=await s.db(a);await s.open('?stop=1');await s.open('?go=1');await s.wait(a,6000);assert.deepStrictEqual(await s.db(a),before);await s.ctx.close();
  });
  await check('다른 앱을 오래 보다 와도(탭이 죽고 35분) 이어서 기록하거나 도착으로 끝낼 수 있음',async()=>{
    const s=await fresh(),a=await s.open('?go=1');await s.drive(a,0,120);await s.wait(a,6000);await a.goto('about:blank');await s.ctx.clock.runFor(35*60000);
    const c=await s.open('');await c.click('#rcNow');await c.waitForSelector('#v-result:not(.hide)',{timeout:3000});
    const r=await s.db(c);assert.strictEqual(r[0].status,'done');assert(r[0].min>=36&&r[0].min<=38,'분 '+r[0].min);await s.ctx.close();
  });
  await check('화면을 끄고 운전하다 도착해서 켜면(탭은 살아 있음) 전체 시간이 남음',async()=>{
    const s=await fresh(),a=await s.open('?go=1');await s.drive(a,0,120);await s.ctx.clock.runFor(30*60000);
    const L=pts[pts.length-1];for(let i=0;i<15;i++){await a.evaluate(q=>window.__cb&&window.__cb({coords:{latitude:q[1],longitude:q[2],accuracy:10,speed:0}}),L);await s.ctx.clock.runFor(1000)}
    assert(await a.isVisible('#v-rec'),'누르기 전에 끝남');await a.click('#btnStop');await a.waitForSelector('#v-result:not(.hide)',{timeout:3000});
    const r=await s.db(a);assert(r[0].min>=31&&r[0].min<=33,'분 '+r[0].min);assert(/화면을 다시 켠 때/.test(await a.textContent('#resultBody')));
    await a.screenshot({path:(process.argv[2]||'.')+'/off.png',fullPage:true});await s.ctx.close();
  });
  await check('위치 기록 앱 파일로 끊긴 기록을 채움(두 번 넣어도 하나)',async()=>{
    const s=await fresh(),a=await s.open('?go=1');const t0=await a.evaluate(()=>Date.now());
    await s.drive(a,0,100);await s.ctx.clock.runFor(700000);const z=await s.open('?stop=1');await z.waitForSelector('#v-result:not(.hide)',{timeout:3000});
    assert(await z.evaluate(()=>TRIPS[0].sum.coarse));
    const gpx='<gpx><trk><trkseg>'+pts.map((p,i)=>`<trkpt lat="${p[1]}" lon="${p[2]}"><time>${new Date(t0+i*1000).toISOString()}</time></trkpt>`).join('')+'</trkseg></trk></gpx>';
    const put=async()=>{await z.setInputFiles('#fileGpx',{name:'a.gpx',mimeType:'application/octet-stream',buffer:Buffer.from(gpx)});await s.wait(z,600)};
    await put();const g=await z.evaluate(()=>({n:TRIPS.length,coarse:!!TRIPS[0].sum.coarse,km:TRIPS[0].sum.distM/1000,toast:document.querySelector('#toast').textContent}));
    assert(g.n===1&&!g.coarse&&g.km>11.5,JSON.stringify(g));assert(/채움/.test(g.toast));await z.screenshot({path:(process.argv[2]||'.')+'/gpx.png',fullPage:true});
    await put();assert.strictEqual((await s.db(z)).length,1);
    await z.click('#resDir');await z.waitForTimeout(200);assert.strictEqual(await z.evaluate(()=>TRIPS[0].dir),'in');
    await z.evaluate(()=>openSet());await z.screenshot({path:(process.argv[2]||'.')+'/set2.png',fullPage:true});await s.ctx.close();
  });
  await b.close();srv.close();
  if(errs.length)console.log('오류',errs);
  if(fails.length||errs.length)process.exit(1);
  console.log('탭 시험 모두 통과');
})().catch(e=>{console.error(e);process.exit(1)});
