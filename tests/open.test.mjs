// How the app opens: offline, on a weak signal, and when a new version arrives.
// Run: node tests/open.test.mjs PRICES.json
import{readFileSync}from'node:fs';
import{lab,wait}from'./devices.mjs';
const FILES=readFileSync(new URL('../sw.js',import.meta.url),'utf8').match(/FILES=\[(.*?)\]/)[1].split(',').map(f=>f.slice(1,-1)); // every file the app needs
const[,,pricesFile]=process.argv;
await lab(pricesFile,null,async({device,gh,ok,until,errors})=>{
  const pc=await device('PC',1280,900,false);
  await pc.see('Connect your private storage');await pc.fill({'g-repo':'me/data','g-key':'test-key'});await pc.click('Continue');await pc.see('Choose a passcode');
  await pc.fill({'g-code':'blue river 42','g-again':'blue river 42'});await pc.click('Create my budget');await pc.see('Synced');
  await pc.js(`store.write('accounts',r=>{r.cash={name:'Cash','unit':'EGP',opening:12345,openDate:'2026-01-01',log:[]}})`);
  await until(()=>pc.js(`!!navigator.serviceWorker.controller&&caches.open('app').then(c=>Promise.all(${JSON.stringify(FILES)}.map(f=>c.match(f)))).then(r=>r.every(Boolean))`),'saved for offline');
  // A version is a mark in the page and one in app.js, so a mix of two versions can be seen.
  const version=n=>p=>p==='/'?{edit:b=>b.replace('<head>',`<head><meta name="v" content="${n}">`)}:p==='/app.js'?{edit:b=>b+`\nwindow.appV=${n};`}:null;
  const seen=()=>pc.js(`[document.querySelector('meta[name=v]')?.content||'0',String(window.appV||0),document.body.innerText.includes('12,345')].join()`);
  // Reloads, and measures how long it takes until the figures are on the screen.
  const open=async()=>{await pc.js('window.gone=1');const t=Date.now();await pc.reload();await until(()=>pc.js(`!window.gone&&document.body.innerText.includes('12,345')`),'figures',15000);return Date.now()-t};
  const also=(f,g)=>p=>({...f(p),...g(p)}),next=n=>until(()=>pc.js(`caches.open('app-next').then(c=>c.match('done')).then(Boolean)`),n,15000);
  let t=await open();ok('normal: opens at once',t<2500,t);
  gh.site=version(1);t=await open();ok('a new version shows after one reload',await seen()==='1,1,true',await seen());
  gh.site=()=>({down:true});gh.down=true;t=await open();ok('no internet: opens at once with the saved figures',t<2500&&await seen()==='1,1,true',[t,await seen()].join());gh.down=false;
  gh.site=also(version(2),()=>({wait:5500}));t=await open();ok('weak signal: opens in about 3 seconds',t>2500&&t<5000,t);ok('with the saved version, not a mix',await seen()==='1,1,true',await seen());
  await next('late version kept');ok('the page in use is not changed meanwhile',await seen()==='1,1,true');
  gh.site=()=>({down:true});await open();ok('the late version is used the next time, even offline',await seen()==='2,2,true',await seen());
  gh.site=also(version(3),p=>p==='/app.js'?{wait:5500}:{});t=await open();ok('one slow file: still no mix',await seen()==='2,2,true'&&t<5000,[t,await seen()].join());
  await next('late version kept again');gh.site=version(3);await open();ok('and complete the next time',await seen()==='3,3,true',await seen());
  gh.site=also(version(4),p=>p==='/store.js'?{status:500}:{});await open();ok('a broken file keeps the old version',await seen()==='3,3,true',await seen());
  gh.site=version(5);await open();ok('and the next good one is taken',await seen()==='5,5,true',await seen());
  ok('prices and data are never saved with the app',await pc.js(`caches.open('app').then(c=>c.keys()).then(k=>k.every(x=>!/prices\\.json|\\/gh\\/|\\/live\\//.test(x.url)))`));
  ok('nothing is left waiting',!await pc.js(`caches.has('app-next')`));
  ok('no page errors',!errors.filter(x=>!/Failed to load|ERR_/.test(x)).length,errors.join('\n'));
});
