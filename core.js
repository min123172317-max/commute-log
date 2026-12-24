'use strict';
/* 출퇴근 기록기 v2 — 계산 전용(화면 없음). node 시험과 브라우저가 같이 씁니다.
   pts: [시각ms, 위도, 경도, 정확도m, 속도m/s|null] */
const DAYS=['일','월','화','수','목','금','토'];
const pad=n=>String(n).padStart(2,'0');
function median(a){if(!a.length)return null;const b=[...a].sort((x,y)=>x-y),m=b.length>>1;return b.length%2?b[m]:(b[m-1]+b[m])/2}
function pctile(a,p){if(!a.length)return null;const b=[...a].sort((x,y)=>x-y);return b[Math.min(b.length-1,Math.max(0,Math.ceil(p*b.length)-1))]}
function mean(a){return a.length?a.reduce((x,y)=>x+y,0)/a.length:null}
function hav(a,b,c,d){const R=6371000,r=Math.PI/180,dl=(c-a)*r,dg=(d-b)*r;const x=Math.sin(dl/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin(dg/2)**2;return 2*R*Math.asin(Math.sqrt(x))}
const accOk=p=>p[3]==null||p[3]<=50;

/* ===== 한 번의 운행 분석 ===== */
function analyze(pts,live){
  const n=pts.length;
  const r={ver:2,n,gaps:0,maxGap:0,holeM:0,holeSec:0,tripStart:null,tripEnd:null,durSec:0,distM:0,stops:[],stopSec:0,moveSec:0,avgKmh:0,curKmh:null,lastAcc:null,active:null,moved:false,a:null,b:null};
  if(!n)return r;
  const v=new Array(n).fill(null);let prevU=-1;
  for(let i=0;i<n;i++){
    const p=pts[i];
    if(i>0){const dt=(p[0]-pts[i-1][0])/1000;if(dt>5)r.gaps++;if(dt>r.maxGap)r.maxGap=dt}
    let s=null;
    if(p[4]!=null&&p[4]>=0)s=p[4]*3.6;
    else if(accOk(p)&&prevU>=0){const q=pts[prevU],dt=(p[0]-q[0])/1000;if(dt>0&&dt<=15)s=hav(q[1],q[2],p[1],p[2])/dt*3.6}
    if(accOk(p))prevU=i;
    v[i]=s;
  }
  r.curKmh=v[n-1];r.lastAcc=pts[n-1][3];
  // 위치가 빈 사이 차로 옮겨 감(화면을 끄고 운전): [빈 구간 직전 점, 직후 점]
  const holes=new Map();let hq=-1;
  for(let i=0;i<n;i++){if(!accOk(pts[i]))continue;
    if(hq>=0){const q=pts[hq],p=pts[i],dt=(p[0]-q[0])/1000;if(dt>30){const d=hav(q[1],q[2],p[1],p[2]);if(d>=1000||(d>=300&&d/dt*3.6>=7))holes.set(i,hq)}}
    hq=i}
  let s0=-1,e0=-1;
  for(let i=0;i<n;i++){if(v[i]!=null&&v[i]>=7&&(i===n-1||v[i+1]==null||v[i+1]>=5)){s0=i;break}}
  for(const h of holes.values())if(s0<0||h<s0)s0=h;
  if(s0<0)return r;
  for(let i=n-1;i>=0;i--){if(v[i]!=null&&v[i]>=7&&(i===0||v[i-1]==null||v[i-1]>=5)){e0=i;break}}
  for(const i of holes.keys())if(i>=e0){e0=i;r.endHole=true}
  if(e0<s0)e0=s0;
  const e=live?n-1:e0;
  r.moved=true;r.tripStart=pts[s0][0];r.tripEnd=pts[e][0];
  r.a=[pts[s0][1],pts[s0][2]];r.b=[pts[e][1],pts[e][2]];
  // 누적 거리(정차 중 GPS 떨림 제외)
  const od=new Array(n).fill(0);let lu=-1,acc=0;
  for(let i=s0;i<=e;i++){
    if(accOk(pts[i])){
      if(lu>=0){const q=pts[lu],p=pts[i],dt=(p[0]-q[0])/1000,d=hav(q[1],q[2],p[1],p[2]);if(dt>0&&d/dt*3.6>=3)acc+=d;if(dt>30&&d>=100){r.holeM+=d;r.holeSec+=dt}}
      lu=i;
    }
    od[i]=acc;
  }
  r.distM=acc;
  // 정차: 3km/h 미만 5초 이상 → 6km/h 이상이면 끝
  let cand=-1,act=null;
  for(let i=s0;i<=e;i++){
    if(holes.has(i)){ // 빈 구간을 건너 정차가 이어진 것으로 세지 않음
      if(act){const t1=pts[holes.get(i)][0];r.stops.push({t0:act.t0,t1,dur:(t1-act.t0)/1000,la:act.la,lo:act.lo,od:act.od});act=null}
      cand=-1}
    const sp=v[i];if(sp==null)continue;
    if(act){if(sp>=6){const t1=pts[i][0];r.stops.push({t0:act.t0,t1,dur:(t1-act.t0)/1000,la:act.la,lo:act.lo,od:act.od});act=null}}
    else if(sp<3){if(cand<0)cand=i;else if(pts[i][0]-pts[cand][0]>=5000){act={t0:pts[cand][0],la:pts[cand][1],lo:pts[cand][2],od:Math.round(od[cand])};cand=-1}}
    else cand=-1;
  }
  if(act){const t1=pts[n-1][0];r.active={t0:act.t0,dur:(t1-act.t0)/1000};r.stops.push({t0:act.t0,t1,dur:r.active.dur,la:act.la,lo:act.lo,od:act.od,ongoing:true})}
  r.durSec=(r.tripEnd-r.tripStart)/1000;
  r.stopSec=r.stops.reduce((a,s)=>a+s.dur,0);
  r.moveSec=Math.max(0,r.durSec-r.stopSec);
  r.avgKmh=r.moveSec>0?(r.distM/1000)/(r.moveSec/3600):0;
  return r;
}

/* 기록 끝맺기. GPS가 비어도(다른 앱을 보느라 사파리가 멈춤) 시작·종료 시각만으로 '간이 기록'을 남깁니다. */
function finalizeTrip(t,endT,by){
  t.endedAt=endT;t.status='done';t.endedBy=by;
  const s=analyze(t.pts,false),n=t.pts.length;
  const total=(endT-t.startedAt)/1000,lastT=n?t.pts[n-1][0]:t.startedAt,tail=(endT-lastT)/1000;
  if(by!=='recover'&&total>=300&&total<=4*3600&&(!s.moved||tail>90)){
    s.coarse=true;
    s.tripStart=(s.moved&&s.tripStart-t.startedAt<180000)?s.tripStart:t.startedAt;
    s.moved=true;s.tripEnd=endT;s.durSec=(s.tripEnd-s.tripStart)/1000;
    s.moveSec=Math.max(0,s.durSec-s.stopSec);
  }
  t.sum=s;return t;
}
const okTrip=t=>t.status==='done'&&t.sum&&t.sum.moved&&t.sum.durSec>=180;
const endsTrip=t=>okTrip(t)&&!t.sum.coarse&&t.sum.a&&t.sum.distM>=1000; // 출발·도착 위치를 믿을 수 있음
/* 중간에 1km 넘게 위치가 빈 기록은 그 구간의 신호를 '안 걸림'으로 잘못 세게 되므로 신호·경로 비교에서 뺌 */
const holed=t=>!!t.sum&&t.sum.holeM>=1000;
const fullTrip=t=>endsTrip(t)&&!holed(t);

/* ===== 집·직장 위치를 기록에서 스스로 배움(폰 안에만 저장) ===== */
function learnPlaces(trips){
  const H=[],W=[];
  trips.filter(endsTrip).forEach(t=>{const s=t.sum;if(t.dir==='out'){H.push(s.a);W.push(s.b)}else{W.push(s.a);H.push(s.b)}});
  const mid=a=>a.length?[median(a.map(x=>x[0])),median(a.map(x=>x[1]))]:null;
  return {home:mid(H),work:mid(W),n:H.length};
}
function guessDir(places,la,lo){
  if(!places||!places.home||!places.work)return null;
  const dh=hav(la,lo,places.home[0],places.home[1]),dw=hav(la,lo,places.work[0],places.work[1]);
  if(Math.min(dh,dw)>2500)return null;
  return dh<dw?'out':'in';
}

/* ===== 경로 A/B 자동 판별 ===== */
const _trk=new Map();
function sampleTrack(t,stepM){
  const key=t.id+':'+stepM+':'+t.pts.length;if(_trk.has(key))return _trk.get(key);
  const s=t.sum,out=[];let last=null;
  for(const p of t.pts){
    if(!accOk(p)||(s&&s.tripStart&&(p[0]<s.tripStart||p[0]>s.tripEnd)))continue;
    if(!last||hav(last[0],last[1],p[1],p[2])>=stepM){last=[p[1],p[2]];out.push(last)}
  }
  _trk.set(key,out);return out;
}
function matchFrac(a,ref,tol){
  if(!a.length||!ref.length)return 0;let hit=0;
  for(const p of a){for(const q of ref){if(Math.abs(p[0]-q[0])<0.003&&Math.abs(p[1]-q[1])<0.004&&hav(p[0],p[1],q[0],q[1])<=tol){hit++;break}}}
  return hit/a.length;
}
function classifyRoute(t,trips,def){
  if(!t.sum||!t.sum.moved||t.sum.coarse)return {route:def,why:'기본값'};
  const me=sampleTrack(t,100),sc={};
  for(const L of ['A','B']){
    const ref=trips.filter(x=>x.id!==t.id&&fullTrip(x)&&x.dir===t.dir&&x.route===L).sort((x,y)=>y.startedAt-x.startedAt)[0];
    if(ref)sc[L]=matchFrac(me,sampleTrack(ref,100),130);
  }
  const a=sc.A,b=sc.B;
  if(a==null&&b==null)return {route:def,why:'비교할 기록 없음'};
  if(a!=null&&b!=null)return {route:a>=b?'A':'B',why:`A ${Math.round(a*100)}% · B ${Math.round(b*100)}% 일치`};
  if(a!=null)return {route:a>=0.85?'A':'B',why:`A와 ${Math.round(a*100)}% 일치`};
  return {route:b>=0.85?'B':'A',why:`B와 ${Math.round(b*100)}% 일치`};
}

/* ===== 신호(정차 지점) 학습 =====
   같은 자리에서 2번 이상 멈춘 곳을 신호 후보로 묶고, 지나간 횟수 대비 걸린 비율·대기시간을 셉니다. */
function buildSignals(trips,dir,meta){
  const ts=trips.filter(t=>fullTrip(t)&&t.dir===dir),cl=[];
  for(const t of ts){const s=t.sum;
    for(const st of s.stops){
      if(st.ongoing||st.dur<8||st.od==null)continue;
      if(st.od<150||s.distM-st.od<150)continue; // 주차장 근처 제외
      let c=cl.find(c=>hav(c.la,c.lo,st.la,st.lo)<=45);
      if(!c){c={la:st.la,lo:st.lo,items:[]};cl.push(c)}
      c.items.push({id:t.id,route:t.route,t0:st.t0,t1:st.t1,dur:st.dur,od:st.od,la:st.la,lo:st.lo});
      c.la=mean(c.items.map(x=>x.la));c.lo=mean(c.items.map(x=>x.lo));
    }
  }
  const out=[];
  for(const c of cl){
    const ids=new Set(c.items.map(x=>x.id));if(ids.size<2)continue;
    let pass=0;const routes=new Set();
    for(const t of ts){const tr=sampleTrack(t,25);
      if(tr.some(p=>Math.abs(p[0]-c.la)<0.0006&&Math.abs(p[1]-c.lo)<0.0008&&hav(p[0],p[1],c.la,c.lo)<=45)){pass++;routes.add(t.route)}}
    const w=c.items.map(x=>x.dur);
    const m=(meta||[]).find(m=>m.dir===dir&&hav(m.la,m.lo,c.la,c.lo)<=60)||{};
    out.push({dir,la:c.la,lo:c.lo,od:median(c.items.map(x=>x.od)),pass:Math.max(pass,ids.size),stopN:ids.size,
      rate:ids.size/Math.max(pass,ids.size),waitMed:median(w),waitP90:pctile(w,.9),waitMax:Math.max(...w),
      onsets:c.items.map(x=>x.t1),routes:[...routes].sort(),name:m.name||'',cycle:m.cycle||0});
  }
  out.sort((a,b)=>a.od-b.od);
  out.forEach((s,i)=>{if(!s.name)s.name='신호 '+(i+1)});
  return out;
}
/* 신호 주기 맞추기: 초록이 켜진 시각(=정차 뒤 다시 출발한 시각)을 주기로 나눈 나머지가 한곳에 모이면 규칙적 */
function phaseFit(onsets,C,nowMs){
  if(!C||C<30)return null;
  const day=86400000,tod=x=>((x%day)+day)%day,now=tod(nowMs);
  const use=onsets.filter(t=>{let d=Math.abs(tod(t)-now);d=Math.min(d,day-d);return d<=90*60000&&nowMs-t<=60*day});
  if(use.length<4)return {n:use.length,R:0,phi:0,C};
  let sx=0,sy=0;for(const t of use){const th=2*Math.PI*((t/1000)%C)/C;sx+=Math.cos(th);sy+=Math.sin(th)}
  const R=Math.hypot(sx,sy)/use.length;let phi=Math.atan2(sy,sx)/(2*Math.PI)*C;if(phi<0)phi+=C;
  return {n:use.length,R,phi,C};
}
function autoCycle(onsets,nowMs){
  let best=null;
  for(let C=60;C<=240;C+=1){const f=phaseFit(onsets,C,nowMs);if(f&&f.n>=8&&(!best||f.R>best.R))best=f}
  return best&&best.R>=0.85?best:null;
}
function sigModel(sig,nowMs){
  const f=sig.cycle?phaseFit(sig.onsets,sig.cycle,nowMs):autoCycle(sig.onsets,nowMs);
  if(!f)return null;
  f.ok=f.n>=5&&f.R>=0.8;
  f.G=Math.max(15,f.C-(sig.waitP90||f.C*0.6)-5); // 초록 길이 추정 = 주기 − 긴 대기
  return f;
}
/* 다음 신호 찾기: 출발 후 달린 거리(odo)와 현재 위치로 앞에 있는 신호를 고름 */
function nextSignal(sigs,la,lo,odo){
  let best=null;
  for(const s of sigs){
    const ahead=s.od-odo;if(ahead<-80||ahead>3000)continue;
    const d=hav(la,lo,s.la,s.lo);
    if(d<25||Math.abs(d-ahead)>0.4*Math.max(ahead,0)+200)continue;
    if(!best||d<best.d)best={sig:s,d};
  }
  return best;
}
/* 속도 조언. 제한속도를 넘는 속도는 절대 권하지 않습니다. */
function advise(sig,d,kmh,nowMs,limit){
  const base=`${sig.name} ${Math.round(d/10)*10}m · 걸릴 확률 ${Math.round(sig.rate*100)}% · 보통 ${Math.round(sig.waitMed)}초 대기`;
  const m=sigModel(sig,nowMs);
  if(!m||!m.ok||kmh==null||kmh<10)return {base,tip:'',lv:''};
  const C=m.C,G=m.G,now=nowMs/1000,mod=x=>((x%C)+C)%C;
  const over=kmh>limit,use=over?limit:kmh; // 제한속도보다 빠르면 제한속도로 달린다고 보고 계산
  const v=use/3.6,eta=d/v,a=mod(now+eta-m.phi);
  if(a>=2&&a<G-3)return over?{base,tip:`${limit}km/h로 낮추면 초록에 통과`,lv:'warn'}:{base,tip:'이 속도 그대로 → 초록에 통과',lv:'ok'};
  const cur=mod(now-m.phi);
  if(cur<G-5){const need=d/(G-4-cur)*3.6;if(need>use&&need<=limit)return {base,tip:`${Math.min(limit,Math.ceil(need))}km/h면 이번 초록에 통과 (제한 ${limit})`,lv:'ok'}}
  const wait=C-a+3,slow=d/(eta+wait)*3.6;
  if(slow>=25)return {base,tip:`${Math.min(Math.floor(slow/5)*5,limit)}km/h로 낮추면 멈추지 않고 통과`,lv:'warn'};
  return {base,tip:'빨간불 예상 · 미리 발을 떼세요',lv:'bad'};
}

/* ===== 나만의 시간표 ===== */
const minOfDay=t=>{const d=new Date(t);return d.getHours()*60+d.getMinutes()};
const hm=m=>{m=((Math.round(m)%1440)+1440)%1440;return pad(Math.floor(m/60))+':'+pad(m%60)};
function timetable(trips,dir,step){
  const g={};
  trips.filter(t=>okTrip(t)&&t.dir===dir).forEach(t=>{const b=Math.floor(minOfDay(t.sum.tripStart)/step)*step;(g[b]=g[b]||[]).push(t)});
  return Object.keys(g).map(Number).sort((a,b)=>a-b).map(b=>{const d=g[b].map(t=>t.sum.durSec/60);
    return {b,label:hm(b)+'~'+hm(b+step),n:d.length,med:median(d),p80:pctile(d,.8),min:Math.min(...d),max:Math.max(...d),arr:hm(b+step/2+median(d))}});
}
/* 예상 소요시간에 쓸 기록 고르기.
   교대근무라 새벽·저녁 기록이 섞이면 틀리므로, 출발 시각이 가까운 기록부터 씁니다:
   ±30분 → ±60분 → ±120분 순으로 넓히고, 각 단계에서 같은 요일 종류(평일/주말)가 3회 이상이면 그것만 씁니다.
   어느 단계도 3회가 안 되면 전체 기록으로 대신하고 near=false로 알립니다. */
const isWeekend=t=>{const d=new Date(t).getDay();return d===0||d===6};
function durNear(trips,dir,m,opt){
  const all=trips.filter(t=>okTrip(t)&&t.dir===dir),wk=opt&&opt.weekend!=null?!!opt.weekend:null;
  const gap=t=>{const d=Math.abs(minOfDay(t.sum.tripStart)-m);return Math.min(d,1440-d)};
  const pack=(use,near,win,dayType)=>({n:use.length,near,win,dayType,d:use.map(t=>t.sum.durSec/60)});
  for(const win of [30,60,120]){
    const inWin=all.filter(t=>gap(t)<=win);
    if(wk!=null){const same=inWin.filter(t=>isWeekend(t.sum.tripStart)===wk);if(same.length>=3)return pack(same,true,win,true)}
    if(inWin.length>=3)return pack(inWin,true,win,false);
  }
  return pack(all,false,0,false);
}
function expectAt(trips,dir,m,opt){
  const x=durNear(trips,dir,m,opt);if(!x.n)return null;
  return {n:x.n,near:x.near,win:x.win,dayType:x.dayType,med:median(x.d),p80:pctile(x.d,.8)};
}
/* "몇 시까지 도착하려면 몇 시에 나가나": 막히는 날(80%선)+여유분을 넣고도 맞는 가장 늦은 출발 */
function recommendDepart(trips,dir,target,buf,opt){
  for(let k=0;k<=36;k++){
    const dep=target-5*k,e=expectAt(trips,dir,((dep%1440)+1440)%1440,opt);if(!e)return null;
    if(dep+e.p80+buf<=target)return {dep,med:e.med,p80:e.p80,n:e.n,near:e.near,win:e.win,dayType:e.dayType};
  }
  return null;
}
/* 홈 화면 '출발까지 남은 시간'. now(ms) 기준으로 다음에 오는 도착 목표 시각(target, 분)을 잡고,
   그날이 평일인지 주말인지에 맞는 기록으로 출발 시각을 냅니다. leftMin<0 이면 이미 출발 시각이 지난 것. */
function departPlan(trips,dir,target,buf,now){
  const d=new Date(now),m=d.getHours()*60+d.getMinutes(),untilT=((target-m)%1440+1440)%1440;
  const weekend=isWeekend(now+untilT*60000),r=recommendDepart(trips,dir,target,buf,{weekend});
  if(!r)return null;
  return Object.assign(r,{weekend,untilT,leftMin:untilT-(target-r.dep)});
}
/* 운행 중 남은 시간(초). 달린 거리의 비율만큼 보통 소요시간을 덜어 내므로, 초반에 막혔으면 도착 예상도 같이 늦어집니다.
   평소 거리를 모르거나 아직 300m도 안 갔으면 '보통 소요시간 − 지난 시간'으로 대신합니다. */
function etaRemain(medMin,typDistM,elapsedSec,distM){
  if(medMin==null)return null;
  if(typDistM&&distM>=300)return Math.max(0,1-distM/typDistM)*medMin*60;
  return Math.max(0,medMin*60-elapsedSec);
}
function typicalDist(trips,dir){return median(trips.filter(t=>fullTrip(t)&&t.dir===dir).map(t=>t.sum.distM))}
/* 가져오기 파일의 기록이 이 앱 형식인지 확인(깨진 기록 하나가 목록 전체를 못 쓰게 만들지 않도록) */
const validTrip=t=>!!t&&typeof t.id==='string'&&typeof t.startedAt==='number'&&Array.isArray(t.pts)&&t.status==='done'&&(t.dir==='out'||t.dir==='in');
/* ===== 위치 기록 앱(GPX) 가져오기 =====
   사파리는 뒤로 가면 위치를 못 받으므로, 뒤에서도 기록하는 앱의 파일로 빈 구간을 채웁니다. */
function parseGpx(text){
  const out=[],re=/<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g;let m;
  while((m=re.exec(text))){
    const la=/\blat\s*=\s*["']([^"']+)/.exec(m[1]),lo=/\blon\s*=\s*["']([^"']+)/.exec(m[1]),tm=/<time>\s*([^<]+?)\s*<\/time>/.exec(m[2]);
    if(!la||!lo||!tm)continue;
    const t=Date.parse(tm[1]);if(!isFinite(t)||!isFinite(+la[1])||!isFinite(+lo[1]))continue;
    out.push([t,+(+la[1]).toFixed(6),+(+lo[1]).toFixed(6),null,null]);
  }
  out.sort((a,b)=>a[0]-b[0]);
  return out.filter((p,i)=>!i||p[0]-out[i-1][0]>=400);
}
/* 기록 앱은 2m 넘게 움직일 때만 점을 남겨서 신호 대기가 '빈 시간'으로 보입니다.
   거의 안 움직인(3km/h 미만) 빈 시간은 서 있던 것으로 보고 정지 점을 넣습니다. 멀리 움직인 빈 시간은 그대로 둡니다. */
function fillStops(pts){
  const out=[];
  pts.forEach((p,i)=>{
    if(i){const q=pts[i-1],dt=(p[0]-q[0])/1000;
      if(dt>=3&&dt<=1200&&hav(q[1],q[2],p[1],p[2])/dt*3.6<3)for(let t=q[0]+1000;t<p[0]-500;t+=1000)out.push([t,q[1],q[2],null,0]);}
    out.push(p);
  });
  return out;
}
/* 하루 종일 켜 둔 파일도 되도록, 20분 넘게 차가 안 움직인 곳에서 운행을 나눔 */
function splitTrips(pts){
  const segs=[];let from=0,last=null;
  for(let i=1;i<pts.length;i++){
    const q=pts[i-1],p=pts[i],dt=(p[0]-q[0])/1000,d=hav(q[1],q[2],p[1],p[2]);
    if(d/dt*3.6<7)continue;
    if(last!=null&&q[0]-last>=20*60000&&dt<1200){segs.push(pts.slice(from,i-1));from=i-1}
    else if(dt>=1200){segs.push(pts.slice(from,i));from=i}
    last=p[0];
  }
  segs.push(pts.slice(from));
  return segs.map(fillStops).filter(s=>{const a=analyze(s,false);return a.moved&&a.durSec>=180&&a.distM>=1000});
}
/* 같은 때의 사파리 기록이 있으면 파일이 덮는 시간만 바꿔 끼우고, 파일 밖의 점은 살림 */
function mergeTrack(t,seg){
  const g0=seg[0][0],g1=seg[seg.length-1][0];
  t.pts=t.pts.filter(p=>p[0]<g0||p[0]>g1).concat(seg).sort((a,b)=>a[0]-b[0]);
  if(t.endedAt-t.pts[t.pts.length-1][0]>600000)finalizeTrip(t,t.endedAt,t.endedBy); // 파일이 중간까지만 있음 → 끝은 여전히 시각으로
  else t.sum=analyze(t.pts,false);
  t.gpx=true;return t;
}
const overlapTrip=(trips,seg)=>{const g0=seg[0][0],g1=seg[seg.length-1][0];
  return trips.filter(t=>t.status==='done'&&t.startedAt<g1&&(t.endedAt||0)>g0).map(t=>({t,o:Math.min(t.endedAt,g1)-Math.max(t.startedAt,g0)})).filter(x=>x.o>=120000).sort((a,b)=>b.o-a.o).map(x=>x.t)[0]||null};
if(typeof module!=='undefined')module.exports={parseGpx,fillStops,splitTrips,mergeTrack,overlapTrip,endsTrip,holed,analyze,finalizeTrip,okTrip,fullTrip,learnPlaces,guessDir,sampleTrack,classifyRoute,buildSignals,phaseFit,autoCycle,sigModel,nextSignal,advise,timetable,expectAt,recommendDepart,departPlan,etaRemain,typicalDist,validTrip,isWeekend,durNear,hav,median,pctile,mean,hm,minOfDay,DAYS,pad};
