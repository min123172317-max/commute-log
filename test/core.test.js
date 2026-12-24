'use strict';
process.env.TZ='Asia/Seoul'; // 시각 계산이 실제 쓰는 곳(한국)과 같게
const assert=require('assert'),C=require('../core.js'),{makeTrip}=require('./sim.js');
const day=86400000,base=new Date(2026,11,1,6,30,0).getTime();
const trips=[];
for(let i=0;i<14;i++){
  const rk=i%5===4?'B':'A',st=base+i*day+(i%4)*7*60000+i*13000;
  const out=makeTrip('o'+i,st,rk,'out',i%3===0?50:60,i+1);C.finalizeTrip(out,out.pts[out.pts.length-1][0]+5000,'manual');trips.push(out);
  const inn=makeTrip('i'+i,st+10*3600000,'A','in',55,100+i);C.finalizeTrip(inn,inn.pts[inn.pts.length-1][0]+5000,'manual');trips.push(inn);
}
const outs=trips.filter(t=>t.dir==='out');
// 1) 한 번의 운행
const s=outs[0].sum;assert(s.moved&&!s.coarse);assert(Math.abs(s.distM-12000)<400,'거리 '+s.distM);
assert(s.durSec>600&&s.durSec<1500);s.stops.forEach(x=>assert(x.od>0));
// 2) 집·직장 학습과 방향 추정
const pl=C.learnPlaces(trips);assert(C.hav(pl.home[0],pl.home[1],37.5,127.0)<60);
assert.strictEqual(C.guessDir(pl,37.5,127.0005),'out');assert.strictEqual(C.guessDir(pl,pl.work[0],pl.work[1]),'in');
// 3) 경로 자동 판별
let hit=0,n=0;for(const t of outs.slice(6)){const g=C.classifyRoute(t,trips.filter(x=>x.startedAt<t.startedAt),'A');n++;if(g.route===t.route)hit++}
assert.strictEqual(hit,n,`경로 판별 ${hit}/${n}`);
// 4) 신호 학습
const meta=[];let sig=C.buildSignals(trips,'out',meta);
console.log(sig.map(x=>`${Math.round(x.od)}m 통과${x.pass} 정지${x.stopN} 대기${Math.round(x.waitMed)}s [${x.routes}]`).join('\n'));
const near=od=>sig.find(x=>Math.abs(x.od-od)<300);
assert(near(2000)&&near(5000)&&near(8000),'A 신호 3곳');
assert(near(2000).routes.includes('B'),'공통 구간 신호는 A·B 모두');
const s5=near(5000);meta.push({dir:'out',la:s5.la,lo:s5.lo,name:'시험사거리',cycle:150});
sig=C.buildSignals(trips,'out',meta);const m=C.sigModel(near(5000)||sig.find(x=>x.name==='시험사거리'),base+13*day+20*60000);
console.log('주기 맞춤',m&&{n:m.n,R:+m.R.toFixed(2),phi:Math.round(m.phi),G:Math.round(m.G)});
// 5) 조언: 제한속도를 넘는 숫자는 절대 안 나옴
const sg=sig.find(x=>x.name==='시험사거리');
for(let k=0;k<400;k++){const a=C.advise(sg,100+k*5,20+k%70,base+13*day+k*1700,60);const mm=/(\d+)km\/h/.exec(a.tip);if(mm)assert(+mm[1]<=60,a.tip)}
for(let k=0;k<400;k++){const kmh=61+k%60,a=C.advise(sg,100+k*5,kmh,base+13*day+k*1700,60);assert(!/그대로/.test(a.tip),'과속을 그대로 두라고 하면 안 됨: '+a.tip);const mm=/(\d+)km\/h/.exec(a.tip);if(mm)assert(+mm[1]<=60,a.tip)}
// 6) 다음 신호
const p=outs[0].pts.find(q=>q[0]>=outs[0].sum.tripStart+60000),lv=C.analyze(outs[0].pts.filter(q=>q[0]<=p[0]),true);
const nx=C.nextSignal(sig,p[1],p[2],lv.distM);assert(nx&&nx.d>0,'다음 신호');console.log('다음 신호',nx.sig.name,Math.round(nx.d)+'m',C.advise(nx.sig,nx.d,55,p[0],60));
// 7) 시간표·추천
const tt=C.timetable(trips,'out',10);assert(tt.length>=2);console.log(tt.map(r=>`${r.label} n${r.n} ${r.med.toFixed(0)}분/${r.p80.toFixed(0)}분 →${r.arr}`).join('\n'));
const rd=C.recommendDepart(trips,'out',7*60+30,5);assert(rd&&rd.dep+rd.p80+5<=450);console.log('07:30 도착 →',C.hm(rd.dep),'출발');
// 8) 간이 기록: 위치가 하나도 없어도 시각으로 남김 / 중간에 끊긴 경우
const c1={id:'c1',dir:'out',route:'A',startedAt:base,pts:[],status:'recording'};C.finalizeTrip(c1,base+38*60000,'stopurl');
assert(c1.sum.coarse&&Math.round(c1.sum.durSec/60)===38&&C.okTrip(c1)&&!C.fullTrip(c1));
const full=makeTrip('c2',base,'A','out',60,7);full.pts=full.pts.slice(0,200);C.finalizeTrip(full,base+30*60000,'stopurl');
assert(full.sum.coarse&&full.sum.tripEnd===base+30*60000&&full.sum.tripStart>base);
const tiny={id:'c3',dir:'out',route:'A',startedAt:base,pts:[],status:'recording'};C.finalizeTrip(tiny,base+60000,'stopurl');assert(!C.okTrip(tiny));
// 9) 예상 소요시간: 가까운 시간대·같은 요일 종류를 먼저 씀 (계산 과정을 손으로 따라갈 수 있는 작은 예)
const mk=(id,y,mo,d,h,mi,min,dir)=>{const st=new Date(y,mo,d,h,mi).getTime();return C.finalizeTrip({id,dir:dir||'out',route:'A',startedAt:st,pts:[],status:'recording'},st+min*60000,'stopurl')};
const T=[];
[7,8,9,10,11].forEach((d,i)=>T.push(mk('wd'+i,2026,11,d,6,30,[40,42,38,41,50][i])));   // 평일 새벽 06:30: 38 40 41 42 50 → 중앙 41, 80%선 42
[5,6,12].forEach((d,i)=>T.push(mk('we'+i,2026,11,d,6,30,[25,27,26][i])));               // 주말 새벽 06:30: 25 26 27 → 중앙 26, 80%선 27
[7,8,9].forEach((d,i)=>T.push(mk('nt'+i,2026,11,d,18,30,[60,62,64][i])));               // 평일 저녁 18:30: 60 62 64
let e=C.expectAt(T,'out',6*60+30,{weekend:false});assert.deepStrictEqual([e.n,e.med,e.p80,e.win,e.dayType],[5,41,42,30,true]);
e=C.expectAt(T,'out',6*60+30,{weekend:true});assert.deepStrictEqual([e.n,e.med,e.p80,e.dayType],[3,26,27,true]);
e=C.expectAt(T,'out',6*60+30);assert.deepStrictEqual([e.n,e.med,e.dayType],[8,39,false]);            // 요일을 모르면 섞어서: 25 26 27 38 40 41 42 50 → (38+40)/2
e=C.expectAt(T,'out',7*60+20,{weekend:false});assert.deepStrictEqual([e.n,e.med,e.win,e.near],[5,41,60,true]); // 50분 떨어진 시각 → ±60분으로 넓혀 새벽 기록만(저녁 기록은 안 섞임)
e=C.expectAt(T,'out',12*60,{weekend:false});assert.deepStrictEqual([e.n,e.near],[11,false]);         // 근처 기록이 없으면 전체로 대신하고 알림
// 10) 출발까지 남은 시간: 12/14(월) 05:00에 07:30 도착 목표, 여유 5분 → 06:40 출발(06:40+42+5=07:27), 100분 남음
let dp=C.departPlan(T,'out',7*60+30,5,new Date(2026,11,14,5,0).getTime());
assert.deepStrictEqual([C.hm(dp.dep),dp.leftMin,dp.weekend],['06:40',100,false]);
dp=C.departPlan(T,'out',7*60+30,5,new Date(2026,11,14,7,0).getTime());assert.strictEqual(dp.leftMin,-20,'출발 시각이 20분 지남');
dp=C.departPlan(T,'out',7*60+30,5,new Date(2026,11,11,22,0).getTime());                               // 금요일 밤 → 다음 07:30은 토요일
assert.deepStrictEqual([dp.weekend,C.hm(dp.dep)],[true,'06:55']);                                     // 06:55+27+5=07:27
// 11) 운행 중 남은 시간: 보통 40분·평소 12km. 6km 왔으면 20분 남음(지난 시간이 얼마든). 거리를 모르면 40분−지난 시간
assert.strictEqual(C.etaRemain(40,12000,25*60,6000),20*60);assert.strictEqual(C.etaRemain(40,null,25*60,0),15*60);assert.strictEqual(C.etaRemain(40,12000,99*60,13000),0);
// 12) 가져오기 검사
assert(C.validTrip(T[0])&&!C.validTrip({id:'x'})&&!C.validTrip(null)&&!C.validTrip({id:'x',startedAt:1,pts:[],status:'recording',dir:'out'}));
// 13) 캐시 이름: index.html과 sw.js가 같은 core.js 판 번호를 가리켜야 폰에 옛 계산 파일이 남지 않음
const fs=require('fs'),rd2=f=>fs.readFileSync(require('path').join(__dirname,'..',f),'utf8');
const vi=/core\.js\?v=(\d+)/.exec(rd2('index.html')),vs=/core\.js\?v=(\d+)/.exec(rd2('sw.js'));assert(vi&&vs&&vi[1]===vs[1],'core.js 판 번호가 index.html과 sw.js에서 다름');
// 14) 공개 저장소: 실제 좌표처럼 보이는 숫자(소수 4자리 이상 위·경도)가 앱 파일에 없어야 함
for(const f of ['index.html','core.js','sw.js','README.md','CLAUDE.md','docs/PLAN.md','docs/SHORTCUT.md'])assert(!/\b(3[3-8]|12[4-9]|13[01])\.\d{4,}\b/.test(rd2(f)),f+'에 좌표로 보이는 숫자');
// 15) 위치 기록 앱(GPX): 2m 넘게 움직일 때만 점이 남는 파일에서도 정차·소요시간이 원래 기록과 같아야 함
const toGpx=pts=>{let l=null;const k=pts.filter(p=>{if(l&&C.hav(l[1],l[2],p[1],p[2])<(p[4]<0.3?9:2))return false;l=p;return true});
  return '<?xml version="1.0"?><gpx><trk><trkseg>'+k.map(p=>`<trkpt lat="${p[1]}" lon="${p[2]}">\n<ele>10</ele><time>${new Date(p[0]).toISOString()}</time></trkpt>`).join('')+'</trkseg></trk></gpx>'};
const src=trips.find(t=>t.dir==='out'&&t.sum.stops.length>=2),segs=C.splitTrips(C.parseGpx(toGpx(src.pts)));assert.strictEqual(segs.length,1);
const gs=C.analyze(segs[0],false);console.log('GPX',Math.round(gs.durSec),gs.stops.map(x=>Math.round(x.dur)),'원래',Math.round(src.sum.durSec),src.sum.stops.map(x=>Math.round(x.dur)));
assert(Math.abs(gs.durSec-src.sum.durSec)<=15);assert.strictEqual(gs.stops.length,src.sum.stops.length);gs.stops.forEach((x,i)=>assert(Math.abs(x.dur-src.sum.stops[i].dur)<=8));
// 하루 종일 켜 둔 파일(출근+퇴근) → 운행 2개
assert.strictEqual(C.splitTrips(C.parseGpx(toGpx(trips[0].pts.concat(trips[1].pts)))).length,2);
// 중간 5분이 빈 사파리 기록: 신호 분석에서 빠졌다가, 파일로 채우면 다시 들어감
const cutT={...src,id:'cut',pts:src.pts.filter((p,i)=>i<150||i>450)};C.finalizeTrip(cutT,src.endedAt,'manual');
assert(C.holed(cutT)&&!C.fullTrip(cutT)&&C.endsTrip(cutT)&&Math.abs(cutT.sum.durSec-src.sum.durSec)<=2);
assert.strictEqual(C.overlapTrip([cutT],segs[0]),cutT);C.mergeTrack(cutT,segs[0]);assert(C.fullTrip(cutT)&&cutT.sum.stops.length===src.sum.stops.length);
// 시작 직후 끊긴 간이 기록도 온전해짐 / 엉뚱한 파일은 빈 결과
const co={id:'co',dir:'out',route:'A',startedAt:src.startedAt,pts:[],status:'recording'};C.finalizeTrip(co,src.endedAt,'stopurl');assert(co.sum.coarse);C.mergeTrack(co,segs[0]);assert(!co.sum.coarse&&C.fullTrip(co));
assert.deepStrictEqual(C.splitTrips(C.parseGpx('hello')),[]);
// 16) 화면을 끄고 운전: 출발 때 잠깐, 도착해서 화면을 켠 뒤 잠깐만 위치가 있음 → 소요시간은 그 사이 전체여야 함
const off=(from,to)=>{const p=src.pts,L=p[p.length-1],q=p.slice(0,from).concat(p.slice(to));for(let k=1;k<=40;k++)q.push([L[0]+k*1000,L[1],L[2],10,0]);
  const t={id:'off',dir:'out',route:'A',startedAt:src.startedAt,pts:q,status:'recording'};return C.finalizeTrip(t,L[0]+41000,'manual')};
const real=src.sum.durSec,endI=src.pts.length;
for(const [name,a] of [['달리다 끔',120],['출발 전에 끔',10]]){const t=off(a,endI);console.log('화면 끔 ·',name,Math.round(t.sum.durSec),'실제',Math.round(real));
  assert(Math.abs(t.sum.durSec-real)<=60,name+' '+t.sum.durSec);assert(!C.fullTrip(t))}
// 신호에 서 있다가 끄고, 한참 뒤 다른 신호에서 켬 → 그 사이를 통째로 '정차'로 세면 안 됨(20분 정차로 보고 자동 종료됨)
{const st=src.sum.stops,p=src.pts,A=p.findIndex(q=>q[0]>=st[0].t0+12000),B=p.findIndex(q=>q[0]>=st[1].t0+3000),B2=p.findIndex(q=>q[0]>=st[1].t0+12000);
 const lv=C.analyze(p.slice(0,A).concat(p.slice(B,B2)),true);assert(lv.active&&lv.active.dur<30,'정차 '+(lv.active&&lv.active.dur))}
console.log('모든 시험 통과');
