'use strict';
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
console.log('모든 시험 통과');
