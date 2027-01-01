// Finding your way and never losing work: sections, Egyptian values, filters, unfinished forms, slow saving, offline. Invented figures only.
// Run: node tests/reliable.test.mjs PRICES.json [folder for pictures]
import fs from'node:fs';import{lab,wait}from'./devices.mjs';
const[,,pricesFile,shots]=process.argv,D=new Date(),pad=n=>String(n).padStart(2,'0'),day=n=>{const d=new Date(D.getFullYear(),D.getMonth(),D.getDate()+n);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
await lab(pricesFile,shots,async({device,gh,ok,until,errors})=>{
  const a=await device('PC',1280,860,false),text=q=>a.js(`document.querySelector(${JSON.stringify(q)})?.innerText||''`),is=(e,n,ms)=>until(()=>a.js(e),n,ms).then(()=>true,()=>false);
  const count=(col,test)=>a.js(`store.list('${col}').filter(t=>!t.deleted&&(${test})).length`),open=()=>a.js(`document.getElementById('dlg').open`),key=k=>a.js(`document.getElementById('dlg').dispatchEvent(new Event('cancel',{cancelable:true}))`);
  const slow=ms=>{gh.beforePut=()=>wait(ms)};
  await a.see('Connect your private storage');await a.fill({'g-repo':'me/data','g-key':'test-key'});await a.click('Continue');await a.see('Choose a passcode');await a.fill({'g-code':'blue river 42','g-again':'blue river 42'});await a.click('Create my budget');await a.see('Synced');
  await a.js(`(async()=>{const log=[{t:new Date().toISOString(),d:'Windows',a:'Created',c:{}}];
   await store.write('accounts',r=>{const x=(name,unit,opening)=>({name,unit,opening,openDate:'${day(-60)}',cost:null,note:'',log});r.bank=x('Bank','EGP',90000);r.eur=x('Euros','EUR',700);r.g24=x('Bars','G24',10);r.g21=x('Ring','G21',8)});
   await store.write('cats',r=>{r.food={name:'Food',type:'expense',limits:{},log};r.gas={name:'Gas',type:'expense',limits:{},log};r.pay={name:'Pay',type:'income',limits:{},log}});
   await store.write('recur',r=>{const b=(name,amount,next)=>({name,type:'expense',amount,acct:'bank',cat:'food',every:'month',next,day:Number(next.slice(8)),log});r.one=b('Water',310,'${day(0)}');r.two=b('Power',420,'${day(0)}');r.three=b('Phone',530,'${day(3)}')});
   await store.write('tx${day(0).slice(0,4)}',r=>{r.t1={type:'expense',date:'${day(0)}',amount:75,acct:'bank',to:null,toAmount:null,cat:'food',payee:'Bakery',note:'',log};r.t2={type:'expense',date:'${day(0)}',amount:640,acct:'bank',to:null,toAmount:null,cat:'gas',payee:'Station',note:'',log}})})()`);
  await a.see('Bakery');

  // where am I, and how do I get back
  for(const[h,t,up]of[['home','Home',0],['activity','Activity',0],['accounts','Accounts',0],['plan','Plan',0],['settings','Settings',1],['accounts/prices','Prices',1],['account/eur','Euros',1],['plan/bills','Bills and salary',1],['plan/zakat','Zakat',1]]){
    await a.go(h);ok('#'+h+' says '+t+(up?' and has a way back':''),(await text('#title'))===t&&(await a.js(`document.getElementById('back').offsetParent!==null`))===!!up,await text('#title'))}
  await a.go('account/nothing');ok('an account that is gone explains itself',(await text('#v-accounts')).includes('not here'));

  // the Egyptian value of each account, worked out here a second time
  await a.go('accounts');const E=await a.js(`(async()=>{const g=prices.egypt('G24'),e=prices.egypt('EUR');return{g:g.p,e:e.p}})()`),n=x=>Math.round(x).toLocaleString('en-US'),list=await text('#v-accounts');
  const raw=fs.readFileSync(pricesFile,'utf8');ok('the Egyptian prices are the ones in the price file',raw.includes(String(E.g))&&raw.includes(String(E.e)),E);
  ok('euros show what Egyptian banks pay',list.includes('In Egypt '+n(700*E.e)+' EGP'),list);
  ok('24K gold shows what Egyptian shops pay',list.includes('In Egypt '+n(10*E.g)+' EGP'));ok('21K gold counts 21 of 24 parts',list.includes('In Egypt '+n(8*E.g*21/24)+' EGP'));
  const bank=90000-75-640;ok('the Egyptian total is all of them together',list.includes(n(bank+700*E.e+10*E.g+8*E.g*21/24)),n(bank+700*E.e+10*E.g+8*E.g*21/24));
  await a.go('account/g21');ok('the account page explains both prices',/Cautious price[\s\S]*In Egypt[\s\S]*gold shops pay/.test(await text('#v-accounts')));
  await a.js(`store.write('accounts',r=>{r.gbp={name:'Sterling',unit:'GBP',opening:50,openDate:'${day(-5)}',cost:null,note:'',log:[]}})`);await a.go('accounts');
  const gl=await text('#v-accounts');ok('a currency without an Egyptian price says so, at the account and at the total',gl.split('No Egyptian price').length===2&&gl.includes('has no Egyptian price, so its global price is used'),gl);
  await a.go('home');ok('and Home still compares, and says what it used',/has no Egyptian price, so its global price is used/.test(await text('#v-home'))&&await a.js(`!!document.querySelector('.egypt b')`));
  await a.js(`store.write('accounts',r=>{r.gbp.deleted=true})`);

  // filters can be seen and taken away
  await a.go('home');await a.js(`document.querySelector('[data-act=cat][data-id=gas]').click()`);await a.see('Clear all');
  ok('a tap on a category shows only its entries',/Station/.test(await text('#activity'))&&!/Bakery/.test(await text('#activity')));
  await a.click('Clear all');ok('Clear all shows everything again',/Station[\s\S]*Bakery|Bakery[\s\S]*Station/.test(await text('#activity')));
  await a.fill({'f-q':'zzz'});ok('nothing found offers to clear the filters',/No entries match/.test(await text('#activity')));await a.click('Clear filters');ok('and that works',/Bakery/.test(await text('#activity')));
  await a.go('home');await a.js(`document.querySelector('[data-act=cat][data-id=gas]').click()`);await a.see('Clear all');await a.go('home');await a.go('activity');ok('opening Activity later starts without old filters',/Bakery/.test(await text('#activity')));

  // mistakes are shown at the field
  await a.click('#add');await a.fill({'i-payee':'Kiosk'});await a.click('Save');
  ok('a missing amount is explained at the amount',await is(`document.getElementById('i-amount').getAttribute('aria-invalid')==='true'&&document.activeElement.id==='i-amount'&&/empty/.test(document.getElementById('err').textContent)`,'error'),await text('#err'));
  ok('the message stands right under it',await a.js(`document.getElementById('i-amount').closest('[data-f]').nextElementSibling.id==='err'`));
  await a.fill({'i-amount':'88'});ok('typing removes the message',await a.js(`!document.getElementById('err').textContent&&!document.querySelector('#form [aria-invalid]')`));

  // what was typed is never lost
  await key();ok('Escape closes the form and offers to continue',!(await open())&&/Not saved/.test(await text('#toast')));
  await a.click('Continue');ok('Continue brings everything back',await a.js(`document.getElementById('i-amount').value==='88'&&document.getElementById('i-payee').value==='Kiosk'`));
  await a.fill({'i-note':'secret words'});await wait(700);
  const kept=await a.js(`new Promise((r,no)=>{const q=indexedDB.databases().then(async l=>{let out='';for(const x of l){const db=await new Promise(y=>{const o=indexedDB.open(x.name);o.onsuccess=()=>y(o.result)});for(const s of db.objectStoreNames){const st=db.transaction(s).objectStore(s),ks=await new Promise(y=>{const g=st.getAllKeys();g.onsuccess=()=>y(g.result)}),vs=await new Promise(y=>{const g=st.getAll();g.onsuccess=()=>y(g.result)});ks.forEach((k,i)=>out+=k+':'+(vs[i] instanceof Uint8Array||vs[i] instanceof ArrayBuffer?new TextDecoder().decode(vs[i]):JSON.stringify(vs[i]))+';')}db.close()}r(out)})})`);
  ok('the unfinished entry is on the device, encrypted',kept.includes('draft:')&&!kept.includes('secret words')&&!kept.includes('Kiosk'));
  await a.reload();await a.see('You did not finish an entry');await a.click('Continue');ok('it is still there after a reload',await a.js(`document.getElementById('i-note').value==='secret words'&&document.getElementById('i-amount').value==='88'`));
  await a.save();ok('and saves once',(await count('tx'+day(0).slice(0,4),"t.payee==='Kiosk'"))===1);
  await a.reload();await a.see('Synced');await wait(500);ok('nothing is offered after saving',!/did not finish/.test(await text('#toast')));

  // the Back button closes an open form, not the screen behind it
  await a.go('accounts');await a.go('plan');await a.click('#add');await a.fill({'i-amount':'12'});await a.js('history.back()');
  ok('Back closes the form',await is(`!document.getElementById('dlg').open`,'closed'));await wait(300);ok('and stays on the same screen',(await text('#title'))==='Plan'&&await a.js(`location.hash==='#plan'`),await a.js('location.hash'));
  await a.js('history.back()');ok('the next Back goes back',await is(`document.getElementById('title').textContent==='Accounts'`,'back'));

  // a new category inside the form
  await a.click('#add');await a.fill({'i-amount':'45','i-payee':'Vet'});await a.click('[data-act=newcat]');await a.click('Save');ok('a new category needs a name',await is(`document.getElementById('i-newE').getAttribute('aria-invalid')==='true'`,'name'));
  await a.fill({'i-newE':'Pets'});await a.save();ok('it is created with the entry',(await count('cats',"t.name==='Pets'"))===1&&(await a.js(`(()=>{const t=store.list('tx${day(0).slice(0,4)}').find(t=>t.payee==='Vet');return store.list('cats').find(c=>c._id===t.cat).name})()`))==='Pets');
  await a.click('Undo');ok('one Undo takes back both',await is(`!store.list('cats').some(c=>c.name==='Pets'&&!c.deleted)&&!store.list('tx${day(0).slice(0,4)}').some(t=>t.payee==='Vet'&&!t.deleted)`,'undo'));await a.see('Synced');
  await a.click('#add');await a.fill({'i-amount':'46','i-payee':'Bread'});await a.click('[data-act=newcat]');await a.fill({'i-newE':'food'});await a.save();ok('a name that exists is used, not doubled',(await count('cats',"t.name.toLowerCase()==='food'"))===1);

  // slow saving: shown, and pressed twice it counts once
  await a.go('home');slow(900);const post=id=>`document.querySelector('[data-act=post][data-id=${id}]').click()`;
  await a.js(post('one'));await a.js(post('one'));ok('the top says it is saving',(await text('#sync'))==='Saving…',await text('#sync'));await a.js(post('two'));
  ok('both bills are recorded',await is(`store.list('tx${day(0).slice(0,4)}').filter(t=>t.payee==='Water'||t.payee==='Power').length>=2&&document.getElementById('sync').textContent==='Synced'`,'both',9000));
  ok('each of them once',(await count('tx'+day(0).slice(0,4),"t.payee==='Water'"))===1&&(await count('tx'+day(0).slice(0,4),"t.payee==='Power'"))===1);
  await a.click('#add');await a.fill({'i-amount':'99','i-payee':'Slow shop'});slow(900);await a.click('Save');await key();ok('a form that is saving stays open and says so',(await open())&&(await text('#form .go'))==='Saving…');
  await a.js(`document.querySelector('#form .go').click()`);await is(`!document.getElementById('dlg').open`,'closes');ok('pressing Save twice saves once',(await count('tx'+day(0).slice(0,4),"t.payee==='Slow shop'"))===1);

  // no connection
  gh.down=true;await a.click('#add');await a.fill({'i-amount':'31','i-payee':'Tunnel'});await a.click('Save');
  ok('without a connection the form stays, with a reason',await is(`document.getElementById('err').textContent.length>5&&document.getElementById('dlg').open&&document.getElementById('i-payee').value==='Tunnel'`,'offline',9000),await text('#err'));
  await key();ok('a message says so on the page',await is(`!document.getElementById('alert').hidden&&/Offline/.test(document.getElementById('alert').textContent)`,'alert'));if(shots)await a.shot('reliable-offline');
  gh.down=false;await a.js(`document.querySelector('#alert [data-act=retry]').click()`);ok('Try again brings it back',await is(`document.getElementById('alert').hidden&&document.getElementById('sync').textContent==='Synced'`,'online'));
  await a.click('Continue');await a.save();ok('and the entry can still be saved',(await count('tx'+day(0).slice(0,4),"t.payee==='Tunnel'"))===1);

  // typing survives a price update, and so does the place of the keyboard
  await a.go('accounts');await a.js(`document.querySelector('a[href="#account/eur"]').focus()`);await a.js(`dispatchEvent(new CustomEvent('store-change',{detail:['prices']}))`);ok('the keyboard stays where it was after an update',await a.js(`document.activeElement.getAttribute('href')==='#account/eur'`));
  // every text can be read (WCAG AA: 4.5 to 1, large text 3 to 1) and every button has a name and is big enough to tap
  const look=()=>a.js(`(()=>{const c=document.createElement('canvas').getContext('2d',{willReadFrequently:true}),rgb=s=>{c.clearRect(0,0,1,1);c.fillStyle=s;c.fillRect(0,0,1,1);const d=c.getImageData(0,0,1,1).data;return[d[0],d[1],d[2],d[3]/255]},mix=(f,b)=>[0,1,2].map(i=>f[i]*f[3]+b[i]*(1-f[3])),lum=x=>{const v=x.map(n=>(n/=255)<=.04045?n/12.92:((n+.055)/1.055)**2.4);return.2126*v[0]+.7152*v[1]+.0722*v[2]};
   const under=e=>{const l=[];for(;e;e=e.parentElement){const b=rgb(getComputedStyle(e).backgroundColor);if(b[3])l.push(b);if(b[3]===1)break}let r=[255,255,255];for(const b of l.reverse())r=mix(b,r);return r},bad=new Set,root=document.getElementById('dlg').open?document.getElementById('dlg'):document.body,w=document.createTreeWalker(root,4);
   for(let n;n=w.nextNode();){const e=n.parentElement;if(!n.data.trim()||!e.checkVisibility({checkVisibilityCSS:true})||!e.getClientRects().length||e.closest('.skip,script,style,option,[aria-hidden=true]'))continue;const s=getComputedStyle(e),b=under(e),f=mix(rgb(s.color),b),x=lum(f),y=lum(b),r=(Math.max(x,y)+.05)/(Math.min(x,y)+.05),big=parseFloat(s.fontSize)>=24||parseFloat(s.fontSize)>=18.66&&s.fontWeight>=700;if(r<(big?3:4.5))bad.add(n.data.trim().slice(0,30)+' '+r.toFixed(2))}
   for(const e of root.querySelectorAll('button,a,input,select')){if(!e.checkVisibility()||e.closest('.skip'))continue;const r=e.getBoundingClientRect();if(e.matches('button')&&r.height<43.5)bad.add('small: '+e.textContent.trim().slice(0,30)+' '+Math.round(r.height));if(!(e.innerText||e.textContent).trim()&&!e.ariaLabel&&!e.labels?.length&&!e.title)bad.add('no name: '+e.outerHTML.slice(0,80))}return[...bad]})()`);
  for(const mode of['light','dark']){await a.raw('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:mode},{name:'prefers-reduced-motion',value:'reduce'}]});await wait(150);const bad=[];
    for(const h of['home','activity','activity/summary','activity/history','accounts','account/g24','account/bank','bill/three','accounts/prices','plan','plan/bills','plan/limits','plan/forecast','plan/goals','plan/whatif','plan/zakat','settings']){await a.go(h);bad.push(...(await look()).map(x=>h+': '+x))}
    await a.click('#add');await a.click('Save');await wait(150);bad.push(...(await look()).map(x=>'form: '+x));await a.click('Cancel');
    ok('every screen can be read and used in '+mode+' mode',!bad.length,bad.slice(0,25).join('\n     '))}
  ok('no page errors',!errors.length,errors.join(' | '));
});
