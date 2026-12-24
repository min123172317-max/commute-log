// 지하 주차장처럼 인터넷이 안 되는 곳에서도 열리게: 새 파일을 먼저 받고, 안 되면 저장해 둔 것으로.
const C='commute-v5';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./','core.js?v=5'])).catch(()=>{}))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  e.respondWith((async()=>{
    const cache=await caches.open(C);
    try{
      const net=await Promise.race([fetch(r),new Promise((_,rej)=>setTimeout(()=>rej(new Error('slow')),3500))]);
      if(net&&net.ok)cache.put(r,net.clone());return net;
    }catch(err){
      const hit=await cache.match(r,{ignoreSearch:r.mode==='navigate'});if(hit)return hit;throw err;
    }
  })());
});
