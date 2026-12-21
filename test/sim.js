'use strict';
// 가짜 주행 만들기: 직선에 가까운 길 위에 고정 주기 신호를 두고 1초마다 GPS 점을 찍습니다.
const LA0=37.5,LO0=127.0,MLA=111320,MLO=111320*Math.cos(LA0*Math.PI/180);
// 경로: [동쪽m, 북쪽m] 꺾은선. A는 동쪽으로 곧장, B는 중간에 북쪽으로 돌아감.
const ROUTES={A:[[0,0],[12000,0]],B:[[0,0],[3000,0],[3000,1500],[9000,1500],[9000,0],[12000,0]]};
const SIGS={A:[{od:2000,C:120,G:50,off:10},{od:5000,C:150,G:60,off:70},{od:8000,C:120,G:45,off:30}],
            B:[{od:2000,C:120,G:50,off:10},{od:6000,C:160,G:70,off:20}]};
function at(route,od){let acc=0;for(let i=1;i<route.length;i++){const [x0,y0]=route[i-1],[x1,y1]=route[i],L=Math.hypot(x1-x0,y1-y0);
  if(od<=acc+L){const f=(od-acc)/L;return [x0+(x1-x0)*f,y0+(y1-y0)*f]}acc+=L}return route[route.length-1]}
const len=r=>r.slice(1).reduce((a,p,i)=>a+Math.hypot(p[0]-r[i][0],p[1]-r[i][1]),0);
function rnd(seed){let s=seed;return()=>{s=(s*1664525+1013904223)%4294967296;return s/4294967296}}
function makeTrip(id,startMs,routeKey,dir,cruise,seed){
  const R=rnd(seed),route=ROUTES[routeKey],total=len(route),sigs=SIGS[routeKey],pts=[];
  let t=startMs,od=0,v=0;
  const push=()=>{const o=dir==='out'?od:total-od,[x,y]=at(route,o);
    pts.push([t,+(LA0+(y+(R()-.5)*6)/MLA).toFixed(6),+(LO0+(x+(R()-.5)*6)/MLO).toFixed(6),8,+v.toFixed(2)])};
  for(let i=0;i<20;i++){push();t+=1000} // 출발 전 대기
  while(od<total){
    let target=cruise/3.6;
    for(const s of sigs){const d=s.od-od;if(d>0&&d<60){const ph=((t/1000-s.off)%s.C+s.C)%s.C;if(ph>=s.G)target=d<8?0:Math.min(target,d/4)}}
    v+=Math.max(-3,Math.min(2,target-v));if(v<0.2)v=0;od+=v;push();t+=1000;
  }
  v=0;for(let i=0;i<15;i++){push();t+=1000}
  return {id,dir,route:routeKey,startedAt:startMs,pts,vis:[],status:'recording'};
}
module.exports={makeTrip,SIGS,ROUTES};
