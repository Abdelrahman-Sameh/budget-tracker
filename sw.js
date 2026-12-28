// Opens the app without internet. Online, the newest version always wins.
addEventListener('install',e=>{skipWaiting();e.waitUntil(caches.open('app').then(c=>c.addAll(['./','index.html','app.js','theme.js','store.js','prices.js','manifest.json','icon.png','fonts/display.woff2','fonts/text.woff2'])))});
addEventListener('activate',e=>e.waitUntil(clients.claim()));
addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open('app').then(k=>k.put(e.request,c)))}return r}).catch(async()=>await caches.match(e.request,{ignoreSearch:true})||Response.error()));
});
