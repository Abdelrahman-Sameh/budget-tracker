// Opens the app without internet, and within about 3 seconds when the signal is weak.
// Online, the newest version wins. A new version is used only when all its files have arrived, so old and new files never mix.
const FILES=['./','app.js','theme.js','store.js','prices.js','manifest.json','icon.png','fonts/display.woff2','fonts/text.woff2'],WAIT=3000;
const put=async(name,set)=>{const c=await caches.open(name);await Promise.all(set.map(([f,r])=>c.put(f,r)))};
async function download(){
  return Promise.all(FILES.map(async f=>{const r=await fetch(f,{cache:'no-cache'});if(!r.ok)throw Error(f+' '+r.status);return[f,new Response(await r.blob(),{headers:{'Content-Type':r.headers.get('Content-Type')||''}})]}));
}
// A version that arrived too late last time was kept aside. "done" is written last, so half a version is never used.
async function takeWaiting(){
  const n=await caches.open('app-next');
  if(await n.match('done'))await put('app',await Promise.all(FILES.map(async f=>[f,await n.match(f)])));
  await caches.delete('app-next');
}
addEventListener('install',e=>{skipWaiting();e.waitUntil(download().then(set=>put('app',set)))});
addEventListener('activate',e=>e.waitUntil(clients.claim()));
async function openPage(request,keep){
  const app=await caches.open('app');await takeWaiting().catch(()=>{});
  const saved=await app.match('./');let late=false;
  const fresh=download().then(async set=>{if(late){await put('app-next',set);await put('app-next',[['done',new Response('')]])}else await put('app',set)});
  keep(fresh.catch(()=>{}));
  if(!saved)return fetch(request);
  await Promise.race([fresh.catch(()=>{}),new Promise(r=>setTimeout(()=>{late=true;r()},WAIT))]);
  return app.match('./');
}
addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  if(e.request.mode==='navigate'){let end;e.waitUntil(new Promise(r=>end=r));e.respondWith(openPage(e.request,p=>p.then(end)).catch(()=>{end();return fetch(e.request)}));return}
  e.respondWith(caches.open('app').then(c=>c.match(e.request,{ignoreSearch:true})).catch(()=>null).then(r=>r||fetch(e.request)));
});
