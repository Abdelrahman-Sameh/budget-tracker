// Zakat al-mal, with made-up numbers: the calendar, the minimum, what is counted, saving a year, payments and the sources.
// Run: node tests/zakat.test.mjs PRICES.json [folder for screenshots]
import fs from'node:fs';import{lab,wait}from'./devices.mjs';
const[,,pricesFile,shots]=process.argv;
const pad=n=>String(n).padStart(2,'0'),ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()),D=new Date(),day=n=>ymd(new Date(D.getFullYear(),D.getMonth(),D.getDate()+n)),T=day(0);
const money=n=>Math.round(n).toLocaleString('en-US'),near=(a,b,by=1e-6)=>Math.abs(a-b)<=by;
await lab(pricesFile,shots,async({device,ok,until,errors})=>{
  const ph=await device('iPhone',390,844,true),pc=await device('PC',1280,900,false);
  await ph.see('Connect your private storage');await ph.fill({'g-repo':'me/data','g-key':'test-key'});await ph.click('Continue');await ph.see('Choose a passcode');
  await ph.fill({'g-code':'blue river 42','g-again':'blue river 42'});await ph.click('Create my budget');await ph.see('Synced');
  // the calendar, against dates published by Dar al-Ifta and Umm al-Qura, and there and back for 12 years
  const h=(d,on=ph)=>on.js(`(x=>[x.d,x.m,x.y].join())(hijri('${d}'))`);
  ok('28 Dec 2026 is 19 Rajab 1448, as on the website of Dar al-Ifta',await h('2026-12-28')==='19,7,1448',await h('2026-12-28'));
  ok('18 Nov 2026 is 8 Jumada II 1448, as on the website of Dar al-Ifta',await h('2026-11-18')==='8,6,1448',await h('2026-11-18'));
  ok('every date goes to Hijri and back',await ph.js(`(()=>{for(let i=-2200;i<2200;i+=7){const d=plusDays(today(),i),x=hijri(d);if(hijriDate(x.y,x.m,x.d)!==d)return d}return''})()`)==='');
  ok('a Hijri year has 354 or 355 days',await ph.js(`(()=>{for(let y=1444;y<1456;y++){const n=daysTo(hijriDate(y,9,1),hijriDate(y+1,9,1));if(n<353||n>355)return y+': '+n}return''})()`)==='');
  ok('day 30 of a short month is its last day',await ph.js(`(()=>{for(let y=1445;y<1455;y++)for(let m=1;m<13;m++){const d=hijriDate(y,m,30),n=hijri(plusDays(d,1));if(n.d!==1||n.m!==m%12+1)return y+' '+m}return''})()`)==='');
  // the price: the highest one announced, never the cautious one
  await until(()=>ph.js(`!!prices.top('G24')&&!!prices.top('EUR')`),'prices arrive');const F=JSON.parse(fs.readFileSync(pricesFile)).v;
  const pr=await ph.js(`({g:prices.top('G24').p,ga:prices.quote('G24').all.map(x=>x.p),e:prices.top('EUR').p,ea:prices.quote('EUR').all.map(x=>x.p),gl:price('G24',today()),el:price('EUR',today())})`),recent=q=>q&&Date.now()-new Date(q[1])<4*864e5?[q[0]]:[];
  ok('gold: the highest announced price',near(pr.g,Math.max(...pr.ga,...recent(F.edSell)))&&pr.g>=pr.gl,pr);ok('euro: the highest announced price, nothing taken off',near(pr.e,Math.max(...pr.ea,...recent(F.bankSellEur),...recent(F.edEur)))&&pr.e>pr.el,pr);
  // fixed prices from here on, so every figure can be worked out by hand: 24K 8,080, so 21K 7,070; minimum 85 x 7,070 = 600,950
  const fix=`(()=>{const p={G24:8080,EUR:57,USD:53};prices.top=u=>p[u]?{p:p[u],t:new Date().toISOString(),s:'Test'}:null;redraw()})()`;await ph.js(fix);
  const old=day(-80),acc=o=>ph.js(`store.write('accounts',r=>{for(const k in r)delete r[k];for(const[k,u,n]of ${JSON.stringify(o)})r[k]={name:k,unit:u,opening:n,openDate:'${old}',log:[]}})`),z=()=>ph.js('zakatOf()');
  await acc([['Cash','EGP',600949]]);let x=await z();ok('one pound below the minimum: nothing is due',x.min===600950&&x.due===0,x);
  await acc([['Cash','EGP',600950]]);x=await z();ok('exactly the minimum: a fortieth of all of it',x.due===15024,x);
  await acc([['Ring gold','G21',85]]);x=await z();ok('85 g of 21K gold is exactly the minimum',x.due===15024,x);
  await acc([['Bars','G24',74.375]]);x=await z();ok('so is the same pure gold as 24K',near(x.total,600950)&&x.due===15024,x);
  await acc([['Bars','G24',40],['Coins','G18',10],['Euros','EUR',2000],['Cash','EGP',120000]]);x=await z();const sum=40*8080+10*6060+2000*57+120000;ok('none reaches the minimum alone, together they do',near(x.total,sum)&&x.due===Math.ceil(sum/40),[x.total,sum,x.due]);
  await acc([['Cash','EGP',620001]]);x=await z();ok('rounded up to a whole pound',x.due===15501,x.due);
  // the page before a zakat day is chosen
  await acc([['Gold','G24',61],['Euros','EUR',4321],['Cash','EGP',212345],['Loan','EGP',-30000],['Shop float','EGP',5000]]);const all=61*8080+4321*57+212345+5000;
  await ph.go('plan/zakat');ok('it asks for the zakat day',await ph.see('Choose your zakat day'));ok('and says what it would be today',await ph.see('Zakat, if it were due today')&&await ph.see(money(Math.ceil(all/40))+' EGP'),money(Math.ceil(all/40)));
  ok('no reminder without a zakat day',await ph.js(`zakatDue()`)==='');
  const row=n=>`[...document.querySelectorAll('#v-plan .list>li')].find(l=>l.querySelector('.main')?.textContent.startsWith('${n}'))`,tap=async(n)=>{await ph.js(`${row(n)}.querySelector('button').click()`);await until(()=>ph.js('!busy'),'the change is saved');await wait(80)};
  ok('a debt is not taken off by itself',(await z()).total===all&&(await ph.js(`${row('Loan')}.innerText`)).includes('Not taken off'));
  await tap('Loan');x=await z();ok('until you say it is due now',near(x.total,all-30000)&&x.due===Math.ceil((all-30000)/40),[x.total,all-30000]);
  await tap('Shop float');x=await z();ok('an account can be left out',near(x.total,all-30000-5000),x.total);await tap('Shop float');ok('and counted again',near((await z()).total,all-30000));await tap('Loan');ok('and the debt put back',near((await z()).total,all));
  // the zakat day: from a normal date, then by hand
  await ph.js(`document.querySelector('[data-act=zakat]').click()`);await ph.click('Save');ok('an empty form is refused',await ph.see('Choose a date.'));await ph.fill({'i-kind':'hijri'});await ph.click('Save');ok('also without a Hijri day',await ph.see('Choose the Hijri day and month.'));
  await ph.fill({'i-kind':'first','i-from':'2025-03-14'});ok('a normal date is turned into the Hijri day',await ph.see('14 Ramadan 1446')&&await ph.js(`document.querySelector('[data-f=hday]').hidden`));if(shots)await ph.shot('zakat-dlg-day');await ph.save();
  let s=await ph.js(`(x=>x.hday+' '+x.hmonth)(byId('plan','zakat'))`);ok('and saved as a day of every year',s==='14 9',s);
  // savings that reached the minimum only lately: the first zakat is due a full Hijri year later, not at once
  const lately=await ph.js(`(x=>hijriDate(x.y+1,x.m,x.d))(hijri('${day(-30)}'))`);await ph.js(`document.querySelector('[data-act=zakat]').click()`);await ph.fill({'i-from':day(5)});await ph.click('Save');ok('a start in the future is refused',await ph.see('This day cannot be in the future.'));
  await ph.fill({'i-from':day(-30)});await ph.save();await wait(200);let q=await ph.js('zakatYears()');ok('nothing is due in the first year',q.list.length===0&&q.last.known===true&&q.next.date===lately&&!(await ph.js(`document.querySelector('#v-plan').innerText`)).includes('still owed'),JSON.stringify(q)+lately);
  ok('that year has 354 or 355 days',[354,355].includes(await ph.js(`daysTo('${day(-30)}','${lately}')`)));
  // paid early
  await ph.js(`document.querySelector('[data-act=zpay]').click()`);await until(()=>ph.js(`!!document.getElementById('i-amount')`),'the early payment form');await ph.fill({'i-amount':'1500'});await ph.save();ok('an early payment is kept for the coming year',await ph.see('You already paid 1,500 EGP for '+q.next.y)&&(await ph.js('zakatYears().next.paid'))===1500);
  await ph.js(`(async()=>{for(const c of Object.keys(txParts))await store.write(c,r=>{for(const k in r)delete r[k]})})()`);await wait(150);
  const set=async d=>{const[a,b]=(await h(d)).split(',');await ph.js(`document.querySelector('[data-act=zakat]').click()`);await ph.fill({'i-kind':'hijri','i-hday':a,'i-hmonth':b});await ph.save();await wait(200);return Number((await h(d)).split(',')[2])};
  // tomorrow: a reminder on Overview, and a word about the year before
  let y=await set(day(1));ok('tomorrow is announced',await ph.see('in 1 day'));ok('the last zakat day was before the entries, so it is mentioned, not claimed',await ph.see('it is still owed')&&await ph.js(`zakatYears().list.length===0`));
  await ph.go('overview');ok('Overview reminds you a week before',await ph.see('Zakat for '+y));await ph.go('plan/zakat');
  await set(day(20));await ph.go('overview');ok('but not three weeks before',!(await ph.js(`document.querySelector('#v-overview').innerText`)).includes('Zakat for'));await ph.go('plan/zakat');
  // ten days ago: due, worked out with the balances of that day, not of today
  const due=day(-10);await ph.js(`store.write('tx'+'${day(-3)}'.slice(0,4),r=>{r.in={type:'income',amount:80000,acct:'Cash',date:'${day(-3)}',cat:null,payee:'Bonus',note:'',to:null,toAmount:null,log:[]}})`);
  y=await set(due);ok('due since that day',await ph.see(`Zakat for ${y}, due since`));let k=await ph.js('zakatYears().list[0]');ok('money that came later waits for next year',k.due===Math.ceil(all/40)&&(await z()).total===all+80000,[k.due,Math.ceil(all/40)]);
  if(shots)await ph.shot('zakat-due');await ph.click('Save this amount');ok('the form shows how it comes together',await ph.see('Minimum: 600,950 EGP'));
  await ph.fill({'i-gram':'7100'});const all2=61*7100*24/21+4321*57+217345;ok('your own gold price changes the gold and the minimum',await ph.see('Minimum: 603,500 EGP')&&await ph.see(money(Math.ceil(all2/40))+' EGP'),money(all2));if(shots)await ph.shot('zakat-dlg-year');await ph.fill({'i-gram':'7070'});await ph.save();
  const kept=await ph.js(`byId('plan','zakat-${y}')`);ok('the year is saved with what it was worked out from',kept.due===Math.ceil(all/40)&&kept.date===due&&kept.gram===7070&&kept.min===600950&&kept.total===Math.round(all),JSON.stringify(kept));
  await ph.js(`(()=>{const p={G24:9999,EUR:99};prices.top=u=>p[u]?{p:p[u],t:new Date().toISOString(),s:'Test'}:null;redraw()})()`);ok('later prices do not change a saved year',(await ph.js('zakatYears().list[0].due'))===kept.due);await ph.js(fix);
  // payments
  await ph.click('Record a payment');await until(()=>ph.js(`!!document.getElementById('i-amount')`),'the payment form opens');ok('the payment form is filled in',await ph.js(`[document.getElementById('i-amount').value,document.getElementById('i-note').value,document.querySelector('[data-f=catE] [aria-pressed=true]')?.textContent].join()`)===kept.due+',Zakat '+y+',Zakat');
  await ph.fill({'i-amount':'4000','i-payee':'Neighbour'});await ph.save();k=await ph.js('zakatYears().list[0]');ok('a part is taken off what is left',k.paid===4000&&k.left===kept.due-4000&&await ph.see('Left to pay for '+y),JSON.stringify(k));
  await ph.go('overview');ok('Overview shows what is left',await ph.see(money(kept.due-4000)+' EGP'));if(shots)await ph.shot('zakat-overview');await ph.go('plan/zakat');
  const pay=(id,o)=>ph.js(`(async()=>{await store.write('cats',r=>{r.fitr={name:'Zakat al-Fitr',type:'expense',limits:{},log:[]};r.food={name:'Food',type:'expense',limits:{},log:[]}});await store.write('tx'+'${T}'.slice(0,4),r=>{r['${id}']={type:'expense',acct:'Cash',date:'${T}',payee:'x',note:'',to:null,toAmount:null,log:[],...${JSON.stringify(o)}}})})()`),left=async()=>{await wait(150);return ph.js('zakatYears().list[0].left')};
  await pay('p1',{amount:900,cat:'fitr'});ok('zakat al-fitr is not zakat al-mal',await left()===kept.due-4000);await pay('p2',{amount:900,cat:'food',note:'Zakat '+y});ok('other spending does not count',await left()===kept.due-4000);
  await pay('p3',{amount:700,cat:'c-zakat'});ok('without a note it goes to the last zakat day',await left()===kept.due-4700);await pay('p4',{amount:650,cat:'c-zakat',note:'Zakat '+(y+1)});ok('paid early for next year stays with next year',await left()===kept.due-4700&&await ph.js(`zakatPaid(${y+1})`)===650);
  ok('zakat does not raise the everyday spending forecast',await ph.js(`costs().filter(x=>x.cat==='c-zakat').every(x=>x.k==='bill')&&costs().find(x=>x.cat==='food').k==='ever'`));
  if(shots)await ph.shot('zakat-paying');await pay('p5',{amount:kept.due-4700,cat:'c-zakat'});ok('paid in full: nothing is left and the reminder goes',await left()===0&&await ph.js('zakatDue()')==='');ok('and it looks ahead again',await ph.see('Zakat, if it were due today'));
  // falling below the minimum during the year
  await ph.js(`store.write('prices',r=>{r.a={unit:'G24',price:8080,date:'${old}',at:'1',log:[]};r.b={unit:'EUR',price:57,date:'${old}',at:'1',log:[]}})`);await wait(150);const dip=()=>ph.js(`zakatDip('${old}','${T}')`);ok('the savings stayed above the minimum',await dip()===null,await dip());
  await ph.js(`(async()=>{const w=(id,d,n)=>store.write('tx'+d.slice(0,4),r=>{r[id]={type:'adjust',amount:n,acct:'Cash',date:d,cat:null,payee:'',note:'',to:null,toAmount:null,log:[]}});await w('d1','${day(-40)}',-600000);await w('d2','${day(-35)}',600000)})()`);await wait(150);ok('a drop below it is found, with its last day',await dip()===day(-36),await dip());ok('a drop in a year already settled is not brought up',!(await ph.js(`document.querySelector('#v-plan').innerText`)).includes('below the minimum on'));
  await ph.js(`(async()=>{const w=(id,d,n)=>store.write('tx'+d.slice(0,4),r=>{r[id]={type:'adjust',amount:n,acct:'Cash',date:d,cat:null,payee:'',note:'',to:null,toAmount:null,log:[]}});await w('d3','${day(-5)}',-600000);await w('d4','${day(-4)}',600000)})()`);ok('a drop since then is said on the page',await ph.see('your savings were below the minimum on'));
  // a second device, hiding, trace
  const code=await ph.js('store.code()');await pc.see('Connect your private storage');await pc.click('I have a setup code');await pc.fill({'g-text':code,'g-code':'blue river 42'});await pc.click('Connect');await pc.see('Synced');await pc.js(fix);await pc.go('plan/zakat');
  ok('the PC shows the same year',await until(()=>pc.js(`zakatYears()?.list[0]?.due===${kept.due}&&zakatYears().list[0].left===0`),'same on the PC'));await pc.js(`document.querySelector('details').open=true`);if(shots)await pc.shot('zakat-pc');
  ok('every rule names its source, and all are official pages',await pc.js(`(()=>{const l=[...document.querySelectorAll('details li')];return l.length>=12&&l.slice(0,-1).every(x=>x.querySelector('a'))&&[...document.querySelectorAll('details a')].every(a=>/^https:\\/\\/(www\\.dar-alifta\\.org|www\\.aliftaa\\.jo|www\\.islamweb\\.net|gate\\.ahram\\.org\\.eg|www\\.elwatannews\\.com)\\//.test(a.href)&&a.rel.includes('noreferrer'))})()`));
  const secret=[money(kept.due),money(all),'212,345','4,321','61 g'],grab=async()=>{let t='';for(const v of['overview','plan/zakat','trace']){await pc.go(v);t+=await pc.js(`document.querySelector('main').outerHTML`)}return t},open=await grab();ok('the check can find the figures when shown',secret.slice(0,2).every(n=>open.includes(n)),secret.filter(n=>!open.includes(n)));
  await pc.js(`document.getElementById('hide').click()`);const shut=await grab();ok('hidden: no zakat figure stays on the screen',!secret.some(n=>shut.includes(n)),secret.filter(n=>shut.includes(n)));await pc.js(`document.getElementById('hide').click()`);
  await pc.go('trace');ok('Trace names the changes',(await pc.js(`document.getElementById('trace').innerText`)).includes('zakat for '+y)&&(await pc.js(`document.getElementById('trace').innerText`)).includes('zakat settings'));
  ok('undo takes the saved year back',await pc.js(`(async()=>{const x=traces().find(t=>t.r._id==='zakat-${y}'&&t.e.a==='Created');await undo({col:x.col,id:x.r._id,e:x.e});return!zakatYears().list[0].x&&zakatYears().list[0].due>0})()`));
  for(const m of['light','dark']){await ph.js(`theme.set('${m}')`);await ph.go('plan/zakat');if(shots)await ph.shot('zakat-'+m)}
  for(const wd of[390,320]){await ph.raw('Emulation.setDeviceMetricsOverride',{width:wd,height:700,deviceScaleFactor:2,mobile:true});let wide=[];for(const v of['overview','plan/zakat','plan/bills']){await ph.go(v);await ph.js(`document.querySelectorAll('details').forEach(d=>d.open=true)`);if(await ph.js(`document.documentElement.scrollWidth>${wd}||[...document.querySelectorAll('.tabs')].some(t=>t.scrollWidth>t.clientWidth+1)`))wide.push(v)}ok('it fits a screen of '+wd,!wide.length,wide)}
  ok('no page errors',!errors.length,errors.join('\n'));
},true);
