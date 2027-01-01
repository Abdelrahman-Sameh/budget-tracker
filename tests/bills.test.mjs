// Bills of every kind, the global and the Egyptian market, what the app foresees, and the calendar. Invented figures only.
// Run: node tests/bills.test.mjs PRICES.json [folder for pictures]
import{lab,wait}from'./devices.mjs';
const[,,pricesFile,shots]=process.argv,D=new Date(),pad=n=>String(n).padStart(2,'0'),ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()),day=n=>ymd(new Date(D.getFullYear(),D.getMonth(),D.getDate()+n)),mon=(k,d)=>ymd(new Date(D.getFullYear(),D.getMonth()+k,d));
const n=x=>Math.round(x).toLocaleString('en-US'),days=(a,b)=>Math.round((new Date(b+'T12:00')-new Date(a+'T12:00'))/864e5);
await lab(pricesFile,shots,async({device,gh,ok,until,errors})=>{
  const a=await device('PC',1280,860,false),text=q=>a.js(`document.querySelector(${JSON.stringify(q)})?.innerText||''`),is=(e,l,ms)=>until(()=>a.js(e),l,ms).then(()=>true,()=>false);
  const all=()=>a.js(`['${day(0).slice(0,4)}','${day(-120).slice(0,4)}'].filter((y,i,l)=>l.indexOf(y)===i).flatMap(y=>{try{return store.list('tx'+y)}catch{return[]}}).filter(t=>!t.deleted)`),named=async p=>(await all()).filter(t=>t.payee===p),bill=p=>a.js(`store.list('recur').find(r=>r.name===${JSON.stringify(p)}&&!r.deleted)`);
  const pick=(f,id)=>a.js(`document.querySelector('[data-f=${f}] [data-id="${id}"]').click()`);
  await a.see('Connect your private storage');await a.fill({'g-repo':'me/data','g-key':'test-key'});await a.click('Continue');await a.see('Choose a passcode');await a.fill({'g-code':'blue river 42','g-again':'blue river 42'});await a.click('Create my budget');await a.see('Synced');
  const tx={};const put=(id,d,amount,payee,cat)=>(tx['tx'+d.slice(0,4)]||={})[id]={type:'expense',date:d,amount,acct:'bank',to:null,toAmount:null,cat,payee,note:''};
  for(let i=1;i<=28;i+=3)put('m'+i,day(-i),20,'Metro','go');for(const[i,v]of[[2,310],[9,280],[16,345]])put('k'+i,day(-i),v,'Market','food');
  for(const k of[-3,-2,-1]){put('g'+k,mon(k,12),350,'Gym','go');put('t'+k,mon(k,11),100+k,'Twice','go');put('u'+k,mon(k,13),100,'Twice','go')}
  await a.js(`(async()=>{const log=[{t:new Date().toISOString(),d:'Windows',a:'Created',c:{}}],L=o=>({...o,log});
   await store.write('accounts',r=>{const x=(name,unit,opening)=>L({name,unit,opening,openDate:'${day(-110)}',cost:null,note:''});r.bank=x('Bank','EGP',90000);r.eur=x('Euros','EUR',700);r.g21=x('Ring','G21',8)});
   await store.write('cats',r=>{r.food=L({name:'Food',type:'expense',limits:{}});r.go=L({name:'Transport',type:'expense',limits:{}});r.pay=L({name:'Pay',type:'income',limits:{}})});
   for(const[k,v]of Object.entries(${JSON.stringify(tx)}))await store.write(k,r=>{for(const[i,x]of Object.entries(v))r[i]=L(x)})})()`);
  await a.see('Market');

  // 1. a bill just paid: an entry at once, and no everyday spending
  const perDay=()=>a.js(`document.querySelector('#v-plan').innerText.match(/Everyday spending is about ([\\d.,]+) EGP a day/)?.[1]`);
  await a.go('plan/bills');const before=await perDay();
  await a.click('#add');await pick('type','bill');await a.fill({'i-payee':'Car repair','i-amount':'4000','i-ref':'INV-204'});if(shots)await a.shot('bills-dlg-paid');await a.save();
  const car=(await named('Car repair'))[0];ok('just paid: recorded today, marked as a bill, with its number',car?.amount===4000&&car.date===day(0)&&car.bill===true&&car.ref==='INV-204'&&car.type==='expense',car);
  ok('nothing is planned for it',!(await bill('Car repair')));await a.go('plan/bills');const after=await perDay();ok('it does not raise the everyday forecast',!!before&&before===after,[before,after]);
  await a.go('activity');await a.js(`(()=>{const e=document.getElementById('f-type');e.value='bill';e.dispatchEvent(new Event('change',{bubbles:true}));e.dispatchEvent(new Event('input',{bubbles:true}))})()`);await wait(200);ok('the filter Bills finds it, without the metro',/Car repair/.test(await text('#activity'))&&!/Metro/.test(await text('#activity')));
  await a.js(`document.querySelector('[data-act=edit-tx][data-id="${car._id}"]').click()`);ok('opened again, it is still a bill',await a.js(`document.getElementById('i-type').value==='bill'&&document.getElementById('i-ref').value==='INV-204'&&document.querySelector('[data-f=when]').hidden`));await a.fill({'i-amount':'4100'});await a.save();
  const c2=(await named('Car repair'))[0];ok('a correction keeps everything else',c2.amount===4100&&c2.bill===true&&c2.ref==='INV-204'&&(await named('Car repair')).length===1,c2);

  // 2. pay later: waits, is recorded once, and is then finished
  await a.click('#add');await pick('type','bill');await pick('when','later');await a.click('Save');ok('a bill needs an amount',await is(`/empty|amount/i.test(document.getElementById('err').textContent)`,'err'));
  await a.fill({'i-amount':'800'});await a.click('Save');ok('and a name',await is(`document.getElementById('i-payee').getAttribute('aria-invalid')==='true'`,'name'));await a.fill({'i-payee':'Doctor','i-date':day(9)});await a.save();
  const doc=await bill('Doctor');ok('pay later is planned for its day and not paid',doc.once===true&&doc.next===day(9)&&doc.end===day(9)&&!(await named('Doctor')).length,doc);
  await a.go('home');ok('Home shows it in To do',/Doctor[\s\S]*Due/.test(await text('#v-home')));
  await a.go('plan/bills');ok('it is not in the yearly sums',!/All planned bills/.test(await text('#v-plan'))&&/Bills that come once[\s\S]*800 EGP/.test(await text('#v-plan')));
  await a.go('bill/'+doc._id);ok('its page has the name as title and a way back',(await text('#title'))==='Doctor'&&/Does not repeat/.test(await text('#v-plan')));
  await a.click('I paid it');await a.see('Paid. Nothing is left to do.');ok('paid once, and finished',(await named('Doctor')).length===1&&(await named('Doctor'))[0].amount===800);await a.go('home');ok('and gone from To do',!/Doctor[^\n]*\n?[^\n]*\nDue/.test(await text('#v-home')));
  await a.go('plan/bills');ok('it is kept under Finished',/Finished \(1\)/.test(await text('#v-plan')));

  // 3. a number of payments
  await a.click('#add');await pick('type','bill');await pick('when','repeat');await a.fill({'i-payee':'Fridge','i-amount':'900','i-date':day(0),'i-every':'month'});await a.save();let f=await bill('Fridge');ok('a repeating bill from the + button',f.every==='month'&&f.next===day(0)&&!f.once&&!f.end,f);
  await a.go('bill/'+f._id);await a.js(`document.querySelector('#v-plan [data-act=edit-recur]').click()`);await a.click('More details');await a.fill({'i-ends':'count','i-of':'12','i-nr':'13'});await a.click('Save');ok('payment 13 of 12 is refused',await is(`/from 1 to 12/.test(document.getElementById('err').textContent)`,'nr'));
  await a.fill({'i-nr':'11','i-firm':'Home Store'});await a.save();await a.see('11 of 12');ok('two payments are left, worked out again here',(await text('#v-plan')).includes(n(2*900)+' EGP, until'),await text('#v-plan'));
  await a.click('I paid it');await a.see('12 of 12');await a.click('I paid it');await a.see('Finished. Nothing is left to pay.');ok('it stops after the last one',(await named('Fridge')).length===2);

  // 4. an amount that changes
  await a.js(`store.write('recur',r=>{r.el={name:'Power',type:'expense',amount:480,acct:'bank',cat:'food',every:'month',next:'${day(0)}',day:${D.getDate()},vary:true,log:[]}})`);await a.go('home');await a.js(`document.querySelector('[data-act=post][data-id=el]').click()`);
  ok('it asks for the amount',await is(`document.getElementById('dlg').open&&document.getElementById('i-amount').value==='480'`,'pay'));await a.fill({'i-amount':'530.5'});await a.save();
  const el=await bill('Power');ok('the real amount is recorded and is the next guess',(await named('Power'))[0].amount===530.5&&el.amount===530.5&&el.next>day(0),el);await a.click('Undo');ok('Undo takes back both',await is(`store.list('recur').find(r=>r._id==='el').amount===480&&store.list('recur').find(r=>r._id==='el').next==='${day(0)}'`,'undo'));await a.see('Synced');

  // 5. paying a planned bill through +
  await a.click('#add');await pick('type','bill');await a.fill({'i-payee':'power','i-amount':'500'});ok('the planned bill with this name is offered',await a.js(`!document.querySelector('[data-f=pays]').hidden&&document.getElementById('i-pays').value==='el'`));await a.save();
  ok('so it is not counted twice',(await named('Power')).length===1&&(await named('power')).length===0&&(await bill('Power')).next>day(0));

  // 6. both markets, for each thing and together
  const M=await a.js(`(()=>{const g=prices.both('G24'),e=prices.both('EUR');return{gw:g.world.p,ge:g.egypt.p,ew:e.world.p,ee:e.egypt.p}})()`),pounds=90000-(await all()).filter(t=>t.acct==='bank').reduce((s,t)=>s+t.amount,0),W=pounds+700*M.ew+8*M.gw*21/24,E=pounds+700*M.ee+8*M.ge*21/24;
  await a.go('home');let m=await text('.markets');ok('Home: global, Egypt and the difference',m.includes(n(W))&&m.includes(n(E))&&m.includes(n(Math.abs(E-W))),[m,W,E]);
  await a.go('account/g21');ok('a ring of 21K at both prices',(await text('#v-accounts')).includes(n(8*M.gw*21/24)+' EGP')&&(await text('#v-accounts')).includes(n(8*M.ge*21/24)+' EGP')&&/Egypt against global/.test(await text('#v-accounts')));
  await a.js(`store.write('accounts',r=>{r.gbp={name:'Sterling',unit:'GBP',opening:50,openDate:'${day(-5)}',cost:null,note:'',log:[]}})`);await a.go('home');ok('a currency without an Egyptian price no longer hides the comparison',await is(`/has no Egyptian price, so its global price is used/.test(document.querySelector('#v-home').innerText)&&!!document.querySelector('.markets')`,'gbp'));await a.js(`store.write('accounts',r=>{r.gbp.deleted=true})`);
  await a.js(`(()=>{const k=JSON.parse(localStorage.getItem('bt-prices'));const old=new Date(Date.now()-9*864e5).toISOString();for(const x of Object.values(k)){if(x.w)x.w.t=old;if(x.e)x.e.t=old}localStorage.setItem('bt-prices',JSON.stringify(k))})()`);
  gh.site=p=>/^\/live\/|^\/prices\.json/.test(p)?{down:true}:null;await a.reload();await a.see('Synced');await wait(600);
  const kept=await a.js(`(()=>{const x=prices.both('G24');return{w:x.world?.p,e:x.egypt?.p,old:x.world?.old}})()`);ok('without any source the last known prices stay, marked as old',kept.w>0&&kept.e>0&&kept.old===true,kept);ok('and never become the cautious price',await a.js(`!prices.quote('G24')`));
  ok('Home says since when',/may be out of date/.test(await text('#v-home')));gh.site=null;await a.reload();await a.see('Synced');await wait(600);

  // 7. what the app foresees
  await a.click('#add');const ch=await text('#usual');ok('usual entries are offered, an amount only when it is always the same',/Metro\s*20 EGP/.test(ch)&&/Market/.test(ch)&&!/Market\s*\d/.test(ch)&&!/Car repair|Gym/.test(ch),ch);
  const had=(await named('Metro')).length;await a.js(`[...document.querySelectorAll('#usual button')].find(b=>/Metro/.test(b.textContent)).click()`);ok('one tap fills the form and saves nothing',await a.js(`document.getElementById('i-amount').value==='20'&&document.getElementById('i-catE').value==='go'&&document.getElementById('dlg').open`)&&(await named('Metro')).length===had);await a.save();ok('Save records it',(await named('Metro')).length===had+1);
  await a.go('home');const hv=await text('#v-home');ok('three months in a row are noticed, twice a month is not',/Gym, paid three months in a row/.test(hv)&&!/Twice, paid/.test(hv));
  await a.js(`document.querySelector('[data-act=makebill][data-id=gym]').click()`);ok('Plan it fills in the next month',await a.js(`document.getElementById('i-name').value==='Gym'&&document.getElementById('i-amount').value==='350'&&document.getElementById('i-next').value==='${mon(0,12)}'`),await a.js(`document.getElementById('i-next').value`));await a.save();await a.go('home');ok('and the question is gone',!/three months in a row/.test(await text('#v-home')));
  // the salary came 10 days ago and comes again about 20 days from now
  const last=day(-10),d0=new Date(last+'T12:00'),next=ymd(new Date(d0.getFullYear(),d0.getMonth()+1,Math.min(d0.getDate(),new Date(d0.getFullYear(),d0.getMonth()+2,0).getDate())));
  await a.js(`store.write('recur',r=>{r.sal={name:'Salary',type:'income',amount:24000,acct:'bank',cat:'pay',every:'month',next:'${next}',day:${d0.getDate()},log:[]}})`);
  const spent=(await all()).filter(t=>t.type==='expense'&&t.date>=last&&t.date<=day(0)).reduce((s,t)=>s+t.amount,0),rs=(await a.js(`store.list('recur')`)).filter(r=>r.type==='expense'&&!r.deleted&&!(r.end&&r.next>r.end)&&r.next<next),to=rs.reduce((s,r)=>s+r.amount,0),left=24000-spent-to,dd=days(day(0),next);
  ok('until the salary: salary less what is spent and still to pay',await is(`document.querySelector('#v-home').innerText.includes('${n(left)}')&&document.querySelector('#v-home').innerText.includes('${n(Math.floor(left/dd))} EGP a day')`,'pay',3000),[left,dd,spent,to,(await text('#v-home')).slice(0,900)]);if(shots)await a.shot('bills-home');

  // 8. the calendar file
  await a.js(`store.write('recur',r=>{const b=(name,next,every,x={})=>({name,type:'expense',amount:77123,acct:'bank',cat:null,every,next,day:Number(next.slice(8)),log:[],...x});r.q1=b('Rent; flat, 2','${mon(1,1).slice(0,8)}01','month',{day:31});r.q2=b('قسط الجهاز الجديد من المعرض الكبير في وسط البلد','${day(3)}','year',{once:true,end:'${day(3)}'});r.q3=b('Bus','${day(0)}','day',{amount:77})})`);
  await a.go('plan/bills');const ics=await a.js(`new Promise(r=>{const o=URL.createObjectURL;URL.createObjectURL=b=>{b.text().then(r);URL.createObjectURL=o;return o.call(URL,b)};document.querySelector('[data-act=remindall]').click()})`),lines=ics.split('\r\n'),flat=ics.replace(/\r\n /g,'');
  ok('the calendar holds every bill but the daily ones, each with an alert',(ics.match(/BEGIN:VEVENT/g)||[]).length===(ics.match(/BEGIN:VALARM/g)||[]).length&&/SUMMARY:Pay Rent\\; flat\\, 2/.test(flat)&&!/Bus/.test(flat),ics);ok('no amount is in it',!/77123|24000|350|480|EGP/.test(flat.replace(/(DTSTAMP|DTSTART|UID)[^\r]*/g,'')));
  ok('no line is longer than 75 bytes',lines.every(l=>new TextEncoder().encode(l).length<=75));ok('the 31st is the last day of a shorter month',/BYMONTHDAY=28,29,30,31;BYSETPOS=-1/.test(flat));ok('a bill that comes once does not repeat there',!/RRULE/.test(flat.slice(flat.indexOf('قسط'),flat.indexOf('END:VEVENT',flat.indexOf('قسط')))));

  // 9. a small phone: nothing sticks out, the sheet fills it, Save stays in view
  const ph=await device('Phone',320,640,true);await ph.see('Connect your private storage');await ph.fill({'g-repo':'me/data','g-key':'test-key'});await ph.click('Continue');await until(()=>ph.js(`!!document.getElementById('g-code')`),'passcode');await ph.fill({'g-code':'blue river 42'});await ph.js(`document.querySelector('#gate .go').click()`);await ph.see('Synced');
  const wide=[];for(const h of['home','accounts','accounts/prices','account/g21','plan/bills','bill/el','bill/'+f._id]){await ph.go(h);if(await ph.js('document.documentElement.scrollWidth>320'))wide.push(h+': '+await ph.js(`[...document.querySelectorAll('main *')].filter(e=>e.getBoundingClientRect().right>320).slice(0,4).map(e=>e.tagName+'.'+e.className+' '+e.textContent.trim().slice(0,40)).join(' / ')`))}
  for(const w of['paid','later','repeat']){await ph.js(`document.getElementById('dlg').open||document.getElementById('add').click();document.querySelector('[data-f=type] [data-id=bill]').click();document.querySelector('[data-f=when] [data-id=${w}]').click()`);if(await ph.js(`(()=>{const d=document.getElementById('dlg');return d.scrollWidth>d.clientWidth})()`))wide.push('form '+w)}ok('everything fits a screen of 320',!wide.length,wide);
  await wait(500);ok('the form reaches the bottom, and Save stays in view after scrolling',await ph.js(`(()=>{const d=document.getElementById('dlg');d.scrollTop=9999;const r=d.getBoundingClientRect(),s=d.querySelector('.go').getBoundingClientRect();return Math.abs(r.bottom-innerHeight)<2&&s.top>=r.top&&s.bottom<200})()`));
  ok('no page errors',!errors.length,errors.join(' | '));
});
