// Everyday use, with made-up numbers: the quick add form, entry rows, spending against last month, hiding amounts and the iPhone menu.
// Run: node tests/daily.test.mjs PRICES.json [folder for screenshots]
import{lab,wait}from'./devices.mjs';
const[,,pricesFile,shots]=process.argv;
const pad=n=>String(n).padStart(2,'0'),ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()),D=new Date(),day=n=>ymd(new Date(D.getFullYear(),D.getMonth(),D.getDate()+n)),T=day(0);
const num=s=>Number(s.replace(/−/g,'-').replace(/[^\d.-]/g,'')),near=(a,b,by=1.01)=>Math.abs(a-b)<=by;
await lab(pricesFile,shots,async({device,gh,ok,until,errors})=>{
  const ph=await device('iPhone',390,844,true),pc=await device('PC',1280,900,false);
  await ph.see('Connect your private storage');await ph.fill({'g-repo':'me/data','g-key':'test-key'});await ph.click('Continue');await ph.see('Choose a passcode');
  await ph.fill({'g-code':'blue river 42','g-again':'blue river 42'});await ph.click('Create my budget');await ph.see('Synced');
  await ph.js(`store.write('accounts',r=>{r.cash={name:'Cash',unit:'EGP',opening:71317,openDate:'${T}',log:[]}})`);ok('no empty charts before the first expense',await ph.see('Press Expense to add the first')&&await ph.js(`!document.querySelector('.pace')&&!document.body.innerText.includes('Spending by month')`));
  // 71,317 and the like are odd on purpose, so a figure that stays visible is easy to find
  const old=ymd(new Date(D.getFullYear(),D.getMonth()-3,1)),b=new Date(D.getFullYear(),D.getMonth()-1,1),len=new Date(D.getFullYear(),D.getMonth(),0).getDate(),last=n=>ymd(new Date(b.getFullYear(),b.getMonth(),n)),dim=D.getDate();
  const tx={};for(let i=1;i<=len;i++)tx['a'+i]={amount:101+i,date:last(i),cat:'gas',payee:'Fuel station'};for(let i=1;i<=dim;i++)tx['b'+i]={amount:203+i,date:T.slice(0,8)+pad(i),cat:'food',payee:'Bakery'};tx.c1={amount:77,date:T,cat:null,payee:'Kiosk'};
  await ph.js(`(async()=>{await store.write('accounts',r=>{const a=(n,u,o)=>({name:n,unit:u,opening:o,openDate:'${old}',log:[]});r.cash=a('Cash','EGP',71317);r.eur=a('Euros','EUR',1234.5);r.gold=a('Gold','G24',13.579);r.debt=a('Debt','EGP',-2468)});
   await store.write('cats',r=>{for(const[k,n,t]of[['food','Food','expense'],['gas','Gas','expense'],['ar','مواصلات','expense'],['odd','Zebra','expense'],['sal','Salary','income']])r[k]={name:n,type:t,limits:k==='food'?{'2020-01':3579}:{},log:[]}});
   await store.write('recur',r=>{r.rent={name:'Rent',type:'expense',amount:4321,acct:'cash',cat:null,every:'month',next:'${day(3)}',day:${Number(day(3).slice(8))},log:[]}});await store.write('goals',r=>{r.g={name:'Car',target:987654,acct:null,by:null,log:[]}});
   await store.write('moves',r=>{r.m={acct:'eur',to:'cash',amount:432.1,by:null,want:null,log:[]}});
   const by={},all=${JSON.stringify(tx)};for(const k in all)(by['tx'+all[k].date.slice(0,4)]||={})[k]={type:'expense',acct:'cash',note:'',to:null,toAmount:null,log:[{t:all[k].date+'T09:00:00.000Z',d:'iPhone',a:'Created',c:{amount:[null,all[k].amount]}}],...all[k]};for(const c in by)await store.write(c,r=>Object.assign(r,by[c]))})()`);
  await ph.see('Kiosk');await until(()=>ph.js(`!!document.querySelector('.pace .s-old')`),'both months are drawn');await wait(300);
  // spending against last month, worked out again here
  const mine=Object.values(tx),sum=(a,z)=>mine.filter(t=>t.date>=a&&t.date<=z).reduce((n,t)=>n+t.amount,0),now=sum(T.slice(0,8)+'01',T),was=sum(last(1),last(Math.min(dim,len))),card=await ph.js(`document.querySelector('.spent').parentNode.innerText`);
  ok('spent this month',near(num(await ph.js(`document.querySelector('.spent').textContent`)),now),card);
  ok('compared with the same day last month',card.includes(Math.abs(now-was).toLocaleString('en-US')+' EGP '+(now>was?'more':'less')+' than at this point last month'),[now,was,card]);
  await ph.js(`(()=>{const p=document.querySelector('.pace .plot'),b=p.getBoundingClientRect();p.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:b.left+1/Math.max(${len},${new Date(D.getFullYear(),D.getMonth()+1,0).getDate()})*b.width,clientY:b.top+5}))})()`);
  ok('touching the chart reads one day',(await ph.js(`document.querySelector('.pace .now').textContent`)).startsWith('1 ')&&(await ph.js(`document.querySelector('.pace .now').textContent`)).includes('102 EGP'),await ph.js(`document.querySelector('.pace .now').textContent`));
  await ph.js(`document.body.dispatchEvent(new PointerEvent('pointermove',{bubbles:true}))`);
  // the menu on the iPhone
  ok('five tabs and a plus button, nothing covered',await ph.js(`(()=>{const n=[...document.querySelectorAll('nav a')].filter(a=>a.offsetParent||a.getClientRects().length),a=document.getElementById('add').getBoundingClientRect(),l=n.at(-1).getBoundingClientRect(),v=document.querySelector('nav').getBoundingClientRect();return n.length===5&&l.right<=a.left+1&&a.top>=v.top&&a.right<=390&&a.width>=44})()`));
  await ph.go('activity');await ph.click('Trace');ok('Trace is inside Activity',await ph.see('Every change, newest first')&&await ph.js(`document.querySelector('nav [aria-current]').textContent`)==='Activity');
  // the add form: number, tile, save
  await ph.go('overview');await ph.js(`document.getElementById('add').click()`);await wait(150);
  ok('the amount is ready to type',await ph.js(`document.activeElement.id`)==='i-amount');
  ok('the category used most comes first',await ph.js(`document.querySelector('[data-f=catE] .tiles button').textContent`)===(len>dim?'Gas':'Food'));
  ok('pictures: known name, Arabic name, first letter',await ph.js(`(()=>{const f=n=>[...document.querySelectorAll('[data-f=catE] .tiles button')].find(b=>b.textContent.includes(n)).querySelector('.ic');return!!f('Gas').querySelector('svg')&&!!f('مواصلات').querySelector('svg')&&f('Zebra').textContent==='Z'})()`));
  await ph.fill({'i-amount':'185'});await ph.js(`[...document.querySelectorAll('[data-f=catE] .tiles button')].find(b=>b.textContent==='Food').click()`);
  ok('a tile is marked when chosen',await ph.js(`document.querySelectorAll('[data-f=catE] [aria-pressed=true]').length===1&&document.getElementById('i-catE').value==='food'`));
  ok('Save stays above the keyboard',await ph.js(`document.querySelector('#form .go').getBoundingClientRect().bottom<200`));if(shots)await ph.shot('daily-dlg-add');await ph.save();
  const saved=(d,q)=>d.js(`store.list('tx'+new Date().getFullYear()).find(t=>${q})`),e1=await saved(ph,'t.amount===185');ok('saved with the category and today',e1?.cat==='food'&&e1.date===T&&e1.type==='expense',JSON.stringify(e1));
  // a known name brings its category, but never over your own choice
  await ph.js(`document.getElementById('add').click()`);await ph.fill({'i-amount':'350','i-payee':'fuel STATION'});ok('a known name fills in the category',await ph.js(`document.getElementById('i-catE').value`)==='gas');
  await ph.fill({'i-payee':'Someone new'});ok('and takes it back when the name changes',await ph.js(`document.getElementById('i-catE').value`)==='');
  await ph.js(`document.querySelector('[data-f=catE] [data-id=odd]').click()`);await ph.fill({'i-payee':'Fuel station'});ok('your own choice is kept',await ph.js(`document.getElementById('i-catE').value`)==='odd');
  await ph.js(`document.querySelector('[data-f=catE] [data-id=odd]').click()`);ok('tapping it again clears it',await ph.js(`document.getElementById('i-catE').value`)==='');
  await ph.click('Transfer');ok('a transfer asks for the other account, not a category',await ph.js(`!document.querySelector('[data-f=to]').hidden&&document.querySelector('[data-f=catE]').hidden`));await ph.fill({'i-to':'eur'});ok('and for the amount received',await ph.js(`!document.querySelector('[data-f=toAmount]').hidden`));await ph.click('Cancel');
  // editing keeps what is there
  await ph.go('activity');await ph.js(`document.querySelector('#activity [data-id="${e1._id}"]').click()`);await wait(120);ok('tapping a row opens it with everything filled in',await ph.js(`document.getElementById('i-amount').value+document.querySelector('[data-f=catE] [aria-pressed=true]').textContent+document.querySelector('[data-f=type] [aria-pressed=true]').textContent`)==='185FoodSpending');
  await ph.fill({'i-note':'with tea'});await ph.save();const e2=await saved(ph,'t.amount===185');ok('and only the change is saved',e2.note==='with tea'&&e2.cat==='food'&&Object.keys(e2.log.at(-1).c).join()==='note',JSON.stringify(e2.log.at(-1)));
  ok('each day shows what it cost',(await ph.js(`document.querySelector('#activity .day').innerText`)).includes((203+dim+77+185).toLocaleString('en-US')+' EGP spent'),await ph.js(`document.querySelector('#activity .day').innerText`));
  // from a category to its entries
  await ph.go('overview');await ph.js(`document.querySelector('[data-act=cat][data-id=food]').click()`);ok('a category opens its entries of this month',await ph.see(dim+1+' entries, '+(sum(T.slice(0,8)+'01',T)-77+185).toLocaleString('en-US')+' EGP spent'));
  await ph.go('overview');await ph.js(`document.querySelector('[data-act=cat][data-id=""],[data-act=cat]:not([data-id])').click()`);ok('also for entries without a category',await ph.see('1 entry, 77 EGP spent'));
  await ph.js(`for(const i of['f-cat','f-month']){const e=document.getElementById(i);e.value='';e.dispatchEvent(new Event('input'))}`);
  // hiding amounts: no figure of yours may stay anywhere, also not in labels that are read aloud
  const views=['overview','activity','invest','plan/bills','plan/whatif','plan/limits','plan/goals','accounts','trace'],grab=async d=>{let h='';for(const v of views){await d.go(v);h+=await d.js(`document.querySelector('main').outerHTML`)}return h};
  const code=await ph.js('store.code()');await pc.see('Connect your private storage');await pc.click('I have a setup code');await pc.fill({'g-text':code,'g-code':'blue river 42'});await pc.click('Connect');await pc.see('Synced');await pc.see('Net worth');await wait(600);
  const w=await pc.js(`[...document.querySelectorAll('.cell .big')].map(e=>e.textContent)`),secret=[...w,await pc.js(`document.querySelector('.worth').textContent.replace(' EGP','')`),await pc.js(`document.querySelector('.egypt b').textContent.replace(' EGP','')`),'1,234.5','13.579','2,468','4,321','3,579','987,654','432.1','185 EGP'],never=['71,317','71317'];
  const open=await grab(pc);ok('the check can find your figures when shown',secret.every(x=>open.includes(x)),secret.filter(x=>!open.includes(x)));
  await pc.go('overview');await pc.click('#hide');const shut=await grab(pc);ok('hidden: none of them is left on any screen',![...secret,...never].some(x=>shut.includes(x)),[...secret,...never].filter(x=>shut.includes(x)));
  await pc.go('plan/bills');ok('hidden: tables and charts show no numbers',await pc.js(`![...document.querySelectorAll('.view:not([hidden]) td,.view:not([hidden]) .chart b')].some(e=>/\\d/.test(e.textContent))`));
  await pc.go('accounts');ok('market prices stay visible',/US dollar[\s\S]*?\d\d\.\d+ EGP/.test(await pc.js(`document.querySelector('#v-accounts').innerText`)));
  await pc.go('overview');await pc.reload();await pc.see('Net worth');ok('still hidden after opening the app again',(await pc.js(`document.querySelector('.worth').textContent`))==='•••• EGP');if(shots)await pc.shot('daily-hidden');
  await pc.click('Expense');await pc.fill({'i-amount':'64'});await pc.save();ok('entries can be added while hidden',(await saved(pc,'t.amount===64'))?.amount===64);
  await pc.click('#hide');ok('and one press shows them again',/\d/.test(await pc.js(`document.querySelector('.worth').textContent`)));
  ok('the iPhone keeps its own setting',await ph.js(`document.getElementById('hide').getAttribute('aria-pressed')`)==='false');
  // colours: every category can be read in both modes, red is only for problems
  const read=await pc.js(`(()=>{const x=Object.assign(document.createElement('canvas'),{width:1,height:1}).getContext('2d',{willReadFrequently:true}),lum=c=>{x.fillStyle='#000';x.fillStyle=c;x.fillRect(0,0,1,1);const[r,g,b]=[...x.getImageData(0,0,1,1).data].map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b},con=(a,b)=>{a=lum(a);b=lum(b);return(Math.max(a,b)+.05)/(Math.min(a,b)+.05)},out={},was=theme.mode;
   for(const m of['light','dark']){theme.set(m);const v=k=>getComputedStyle(document.documentElement).getPropertyValue(k).trim(),h=Array.from({length:36},(_,i)=>i*10),min=f=>Math.min(...h.map(f));
    out[m]={picture:min(i=>con('oklch('+v('--pic')+' '+i+')','oklch('+v('--disc')+' '+i+')')),bar:min(i=>con('oklch('+v('--mid')+' '+i+')',v('--panel'))),soft:con(v('--soft'),v('--bg')),softRaise:con(v('--soft'),v('--raise')),edge:con(v('--edge'),v('--panel')),bad:con(v('--badtext'),v('--panel')),good:con(v('--good'),v('--panel')),ever:con(v('--ever'),v('--panel')),pair:con(v('--ever'),v('--bill')),gold:con('#15181a',v('--goldbox')),fx:con('#15181a',v('--fxbox')),cash:con('#15181a',v('--cashbox')),line:Math.min(...['--gold','--fx','--cash'].map(k=>con(v(k),v('--panel'))))}}theme.set(was);return out})()`);
  if(shots)console.log(JSON.stringify(read,(k,v)=>typeof v==='number'?Math.round(v*10)/10:v));
  for(const m in read){const r=read[m],low=Object.entries({picture:4.5,bar:3,soft:4.5,softRaise:4.5,edge:3,bad:4.5,good:4.5,ever:3,pair:3,gold:4.5,fx:4.5,cash:4.5,line:3}).filter(([k,n])=>r[k]<n).map(([k])=>k+' '+r[k].toFixed(2));ok('colours can be read, '+m,!low.length,low)}
  await pc.go('activity');ok('each category has its own colour, also a name the app does not know',await pc.js(`(()=>{document.getElementById('add').click();const h=[...document.querySelectorAll('[data-f=catE] .ic')].map(e=>e.style.getPropertyValue('--h'));document.querySelector('[data-act=close]').click();return h.length===4&&h.every(Boolean)&&new Set(h).size===4})()`));
  await pc.go('accounts');ok('accounts wear the colour of their money',await pc.js(`['gold','fx','cash'].every(k=>{const p=document.createElement('i');p.style.background='var(--'+k+'box)';document.body.append(p);const c=getComputedStyle(p).backgroundColor;p.remove();return getComputedStyle(document.querySelector('.ic.box-'+k)).backgroundColor===c})`));
  await pc.go('overview');ok('spending more than last month is not shown as an error',!(await pc.js(`!!document.querySelector('.spent+p .bad')`)));
  // the menu on a PC stays in view, also when it needs two rows; a phone keeps its bar at the bottom, and held sideways it keeps its whole screen
  const size=(d,width,height,mobile)=>d.raw('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile}),
    scrolled=async(d,v)=>{await d.go(v);await d.js(`(()=>{const t=document.getElementById('s-top')?.getBoundingClientRect().top;scrollTo(0,t?t+(innerWidth>760?-40:40):400)})()`);await wait(150);return d.js(`(()=>{const h=document.querySelector('header'),b=h.getBoundingClientRect(),a=document.querySelector('nav a[href="#accounts"]'),r=a.getBoundingClientRect(),t=document.getElementById('s-top')?.getBoundingClientRect();return{y:scrollY,top:b.top,bottom:b.bottom,seen:a===document.elementFromPoint(r.left+5,r.top+r.height/2)?.closest('a'),answer:t?.top}})()`)};
  for(const w of[1280,800]){await size(pc,w,600,false);const a=await scrolled(pc,'overview');ok('PC, '+w+' wide: the menu stays in view',a.y>300&&Math.abs(a.top)<1&&a.seen,JSON.stringify(a));
    const b=await scrolled(pc,'plan/whatif');ok('PC, '+w+' wide: the answer of What if stops below the menu',b.y>50&&Math.abs(b.answer-b.bottom)<1.5,JSON.stringify(b))}
  await scrolled(pc,'overview');await pc.js(`document.querySelector('nav a[href="#accounts"]').click()`);await wait(250);ok('a tab opens at its start',await pc.js(`scrollY===0&&!document.getElementById('v-accounts').hidden`));
  if(shots){await size(pc,1280,700,false);for(const m of['light','dark']){await pc.js(`theme.set('${m}')`);for(const v of['overview','plan/whatif']){await scrolled(pc,v);const r=await pc.raw('Page.captureScreenshot',{format:'png'});(await import('node:fs')).writeFileSync(shots+'/menu-'+m+'-'+v.replace('/','-')+'.png',Buffer.from(r.data,'base64'))}}}
  await size(ph,844,390,true);const side=await scrolled(ph,'overview');ok('iPhone sideways: the menu scrolls away',side.y>300&&side.bottom<0,JSON.stringify(side));
  await size(ph,390,844,true);const up=await scrolled(ph,'plan/whatif');ok('iPhone: the bar stays at the bottom, the answer at the top',up.y>50&&up.bottom<0&&up.seen&&Math.abs(up.answer)<1.5,JSON.stringify(up));
  // late Egyptian prices: silent for the usual gaps of GitHub, a warning after that
  for(const h of[11,13]){const at=new Date(Date.now()-h*36e5).toISOString();await pc.go('overview');await pc.js(`(()=>{const f=window.realFetch||=fetch;window.fetch=async(u,o)=>{const r=await f(u,o);return String(u).endsWith('prices.json')?new Response(JSON.stringify({...await r.json(),at:'${at}'})):r};return prices.refresh()})()`);await until(()=>pc.js(`prices.status().published==='${at}'`),'older prices');await wait(200);
    ok('prices from '+h+' hours ago: '+(h>12?'a warning':'no warning'),(await pc.js(`document.querySelector('#v-overview').innerText`)).includes('GitHub is late')===h>12)}
  // the reader of Egyptian prices: newer prices win, older ones don't, and without it the file of GitHub is used
  await pc.go('accounts');const at=ms=>new Date(Date.now()-ms).toISOString().replace(/\.\d+/,''),shop=()=>pc.js(`prices.egypt('G24')?.p`),bank=()=>pc.js(`prices.egypt('EUR')?.p`),fresh=async()=>{await pc.js('prices.refresh()');await wait(150)};
  const fileGold=await shop(),fileEur=await bank();gh.egypt={at:at(0),failed:[],v:{edBuy:[4321,at(6e4),'eDahab'],edSell:[4344,at(6e4),'eDahab'],bankEur:[43.21,at(0),'middle of 9 Egyptian banks']}};await fresh();
  ok('fresh Egyptian prices replace the older file',await shop()===4321&&await bank()===43.21,[await shop(),await bank()]);ok('what is missing still comes from the file',await pc.js(`prices.egypt('USD')?.p>0`));
  ok('the app shows their time and no warning',await pc.js(`prices.status().published==='${gh.egypt.at}'&&document.querySelector('#v-accounts').innerText.includes('read about every 10 minutes')`));
  const asked=gh.egyptAsked;await fresh();ok('it is asked again only after 10 minutes',gh.egyptAsked===asked,[asked,gh.egyptAsked]);
  gh.egypt={at:at(0),failed:['ed: answered 403'],v:{edBuy:[1111,at(90*864e5),'eDahab']}};await pc.reload();await pc.see('Synced');await until(()=>pc.js(`!!prices.egypt('G24')`),'prices');await wait(400);ok('a very old price never wins',await shop()===fileGold,await shop());
  gh.egypt=null;await pc.reload();await pc.see('Synced');await until(()=>pc.js(`!!prices.egypt('EUR')`),'prices');ok('without the reader the file is used',await shop()===fileGold&&await bank()===fileEur,[await shop(),fileGold]);
  // fits every screen, on a small iPhone too
  for(const wd of[390,320]){await ph.raw('Emulation.setDeviceMetricsOverride',{width:wd,height:700,deviceScaleFactor:2,mobile:true});let wide=[];for(const v of views){await ph.go(v);if(await ph.js(`document.documentElement.scrollWidth>${wd}`))wide.push(v)}await ph.js(`document.getElementById('add').click()`);await wait(120);if(await ph.js(`document.getElementById('dlg').scrollWidth>document.getElementById('dlg').clientWidth`))wide.push('form');await ph.click('Cancel');ok('everything fits a screen of '+wd,!wide.length,wide)}
  ok('no page errors',!errors.length,errors.join('\n'));
});
