// Bills, forecasts, the what-if page and the colours, with made-up numbers. Every figure is worked out again here, day by day.
// Run: node tests/plan.test.mjs PRICES.json [folder for screenshots]
import{lab,wait}from'./devices.mjs';
const[,,pricesFile,shots]=process.argv;
const pad=n=>String(n).padStart(2,'0'),ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()),day=(n,b=new Date())=>ymd(new Date(b.getFullYear(),b.getMonth(),b.getDate()+n)),T=day(0);
const num=s=>Number(s.replace(/−/g,'-').replace(/[^\d.-]/g,'')),near=(a,b,by=1.01)=>Math.abs(a-b)<=by;
await lab(pricesFile,shots,async({device,ok,until,errors})=>{
  const pc=await device('PC',1280,900,false),ph=await device('iPhone',390,844,true);
  await pc.raw('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});await ph.raw('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'dark'}]});
  await pc.see('Connect your private storage');await pc.fill({'g-repo':'me/data','g-key':'test-key'});await pc.click('Continue');await pc.see('Choose a passcode');
  await pc.fill({'g-code':'blue river 42','g-again':'blue river 42'});await pc.click('Create my budget');await pc.see('Synced');
  await pc.js(`store.write('accounts',r=>{const a=(n,u,o)=>({name:n,unit:u,opening:o,openDate:'2026-01-01',log:[]});r.cash=a('Cash','EGP',100000);r.eur=a('Euros','EUR',1000);r.gold=a('Gold','G24',10)})`);
  await pc.js(`store.write('cats',r=>{r.food={name:'Food',type:'expense',limits:{'2020-01':3000},log:[]}})`);
  const code=await pc.js('store.code()');await ph.see('Connect your private storage');await ph.click('I have a setup code');await ph.fill({'g-text':code,'g-code':'blue river 42'});await ph.click('Connect');await ph.see('Synced');
  await wait(800);const Q=await pc.js(`({g:prices.quote('G24').price,e:prices.quote('EUR').price,b:prices.top('G24').p})`);
  const table=(d,n)=>d.js(`[...document.querySelectorAll('.view:not([hidden]) table')][${n}].innerText.split('\\n').map(r=>r.split('\\t').map(c=>c.trim()))`);
  const cells=async(d,n,label)=>{const r=await d.js(`[...[...document.querySelectorAll('.view:not([hidden]) table')][${n}].rows].filter(r=>r.cells[0].textContent===${JSON.stringify(label)}).map(r=>[...r.cells].slice(1).map(c=>c.firstChild.textContent))[0]`);return r.map(num)};
  // bills of every kind
  await pc.go('plan/bills');ok('no bills yet is explained',await pc.see('Add a bill, and the app shows'));
  const add=async(every,name,amount,next)=>{await pc.click(`[data-act=recur][data-id=${every}]`);const e=await pc.js(`document.getElementById('i-every').value+document.getElementById('i-type').value`);await pc.fill({'i-name':name,'i-amount':String(amount),'i-next':next});await pc.js(`document.getElementById('i-acct').value='cash'`);await pc.save();return e};
  ok('Add under Daily bills is already set to daily',await add('day','Lunch',100,day(-3))==='dayexpense');
  await add('week','Cleaner',350,day(2));await add('month','Rent',3000,day(5));await add('year','Insurance',12000,day(40));
  ok('Add under Repeating income is already set to income',await add('income','Salary',20000,day(3))==='monthincome');
  await pc.see('20,000 EGP a month'); // the tables are drawn a moment after saving
  const Y=365.25,yb=100*Y+350*Y/7+36000+12000;
  for(const[l,n]of[['A day',Y],['A week',Y/7],['A month',12],['A year',1]]){const c=await cells(pc,0,l);ok('bills add up: '+l,near(c[0],yb/n)&&near(c[1],240000/n)&&near(c[2],(240000-yb)/n),JSON.stringify([c,yb/n]))}
  ok('and are grouped',await pc.see('100 EGP a day')&&await pc.see('350 EGP a week')&&await pc.see('3,000 EGP a month')&&await pc.see('12,000 EGP a year'));
  // a form opened in the same moment as another closes must still save
  await pc.js(`(()=>{const q=s=>document.querySelector(s);q('[data-act=recur][data-id=day]').click();q('[data-act=close]').click();q('[data-act=goals],[data-act=recur][data-id=week]').click()})()`);await wait(150);
  await pc.fill({'i-name':'Quick','i-amount':'1','i-next':day(3)});await pc.save();ok('a form opened right after another still saves',true);await pc.js(`store.write('recur',r=>{for(const k in r)if(r[k].name==='Quick')r[k].deleted=true})`);
  // planned ahead, before anything is recorded: 4 lunches are already due
  const clamp0=(b,k)=>{const x=new Date(b+'T12:00'),l=new Date(x.getFullYear(),x.getMonth()+k+1,0);return ymd(new Date(l.getFullYear(),l.getMonth(),Math.min(x.getDate(),l.getDate())))};
  const rents=new Set(Array.from({length:62},(_,k)=>clamp0(day(5),k))),pays=new Set(Array.from({length:62},(_,k)=>clamp0(day(3),k))),insures=new Set(Array.from({length:6},(_,k)=>clamp0(day(40),12*k)));
  const plan=(from,to,first)=>{let b=first?400:0,i=0;for(let n=1;day(n)<=to;n++){const d=day(n);if(d<=from)continue;b+=100+(n>=2&&(n-2)%7===0?350:0)+(rents.has(d)?3000:0)+(insures.has(d)?12000:0);if(pays.has(d))i+=20000}return{b,i}};
  const rows=()=>pc.js(`[...[...document.querySelectorAll('#v-plan .card')].find(c=>c.innerText.includes('Planned ahead')).querySelectorAll('tbody tr')].map(r=>[...r.cells].slice(1).map(c=>c.firstChild.textContent).concat(r.cells[3].querySelector('div').textContent))`).then(a=>a.map(r=>r.map(num)));
  const own=100000+1000*Q.e+10*Q.g;await pc.go('activity');await pc.go('plan/bills');
  for(const[tab,n,end]of[['Weekly',8,i=>day(7*(i+1))],['Monthly',12,i=>{const d=new Date();return ymd(new Date(d.getFullYear(),d.getMonth()+i+1,0))}],['Yearly',5,i=>(new Date().getFullYear()+i)+'-12-31']]){
    await pc.js(`[...document.querySelectorAll('[data-act=span]')].find(b=>b.textContent==='${tab}').click()`);await wait(150);const a=await rows();let from=T,sb=0,si=0,good=a.length===n+1,why='';
    for(let i=0;i<n;i++){const w=plan(from,end(i),!i);from=end(i);sb+=w.b;si+=w.i;if(!(near(a[i][0],w.b)&&near(a[i][1],w.i)&&near(a[i][2],own+si-sb,51)&&near(a[i][3],100000+si-sb,51))){good=false;why||=JSON.stringify([i,a[i],w,own+si-sb])}}
    ok('planned ahead, '+tab.toLowerCase()+': bills, income and total',good&&near(a[n][0],sb)&&near(a[n][1],si),why+JSON.stringify(a[n]))}
  ok('says what is due but not recorded',await pc.see('This includes 400 EGP of bills already due but not recorded yet'));ok('all planned bills are added up',await pc.see('All planned bills')&&await pc.see(Math.round(yb/12).toLocaleString('en-US')+' EGP a month'));
  await pc.go('plan');const o1=await cells(pc,1,'Next 7 days'),o2=await cells(pc,1,'Next year'),w7=plan(T,day(7),true),wy=plan(T,clamp0(T,12),true);ok('Plan shows planned bills and the total after them',near(o1[0],w7.b)&&near(o1[1],own+w7.i-w7.b,51)&&near(o2[0],wy.b)&&near(o2[1],own+wy.i-wy.b,51),JSON.stringify([o1,o2,w7,wy]));
  // missed days are recorded together
  await pc.go('overview');await pc.see('4 not recorded, since');await pc.click('Record all');await pc.see('Lunch recorded 4 times');
  const lunch=d=>d.js(`Array.from({length:3},(_,i)=>store.list('tx'+(new Date().getFullYear()-1+i))).flat().filter(t=>t.payee==='Lunch'&&!t.deleted).map(t=>t.date).sort()`);
  ok('one entry for each day',JSON.stringify(await lunch(pc))===JSON.stringify([-3,-2,-1,0].map(n=>day(n))),JSON.stringify(await lunch(pc)));
  ok('the next one is tomorrow',await pc.js(`store.list('recur').find(r=>r.name==='Lunch').next`)===day(1));
  ok('tomorrow is not shown as due today',!(await pc.js(`document.querySelector('#v-home').innerText`)).includes('Lunch\n'+'Due'));
  await pc.click('Undo');await pc.see('Undone');ok('undo takes all of them back',(await lunch(pc)).length===0&&await pc.js(`store.list('recur').find(r=>r.name==='Lunch').next`)===day(-3));
  await pc.go('activity');await pc.go('overview');await pc.click('Record all');await pc.see('Lunch recorded 4 times');
  // working days skip Friday and Saturday. Start at most 9 days back: 14 days of entries would already allow a prediction
  const thu=[...Array(7).keys()].map(i=>-3-i).find(n=>new Date(day(n)+'T12:00').getDay()===4);let work=0;for(let n=thu;n<=0;n++)if(new Date(day(n)+'T12:00').getDay()<5)work++;
  await pc.js(`store.write('recur',r=>{r.bus={name:'Bus',type:'expense',amount:20,acct:'cash',cat:null,every:'workday',next:'${day(thu)}',day:1,log:[]}})`);
  await pc.see(work+' not recorded');await pc.click('Record all');await pc.see('Bus recorded');
  ok('working days leave out Friday and Saturday',await pc.js(`store.list('tx'+new Date().getFullYear()).concat(store.list('tx'+(new Date().getFullYear()+1))).filter(t=>t.payee==='Bus').every(t=>new Date(t.date+'T12:00').getDay()<5)`));
  await pc.js(`store.write('recur',r=>{r.bus.deleted=true})`);
  // everyday spending needs two weeks of entries
  await pc.go('plan/bills');ok('says when it cannot predict yet',await pc.see('can be predicted after 14 days'));
  await pc.js(`store.write('tx'+new Date().getFullYear(),r=>{for(let i=0;i<20;i++){const d=new Date();d.setDate(d.getDate()-i);r['e'+i]={type:'expense',amount:210,acct:'cash',date:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),cat:'food',payee:'Shop',note:'',log:[]}}})`);
  await pc.see('Everyday spending is about 210 EGP a day');ok('everyday spending leaves out bills',true);
  const bus=20*work,spentAll=20*210+400+bus,cash0=100000-spentAll;
  await pc.go('activity/summary');const c7=await cells(pc,0,'Last 7 days');ok('last 7 days: bills and everyday are separate',near(c7[1],7*210)&&c7[0]>=400&&near(c7[2],c7[0]+c7[1]),JSON.stringify(c7));
  ok('today',JSON.stringify((await cells(pc,0,'Today')).slice(1,2))==='[210]');
  await pc.go('plan/bills');
  // this month and next month, day by day
  const D=new Date(),end1=ymd(new Date(D.getFullYear(),D.getMonth()+1,0)),end2=ymd(new Date(D.getFullYear(),D.getMonth()+2,0));
  const clamp=(b,k)=>{const x=new Date(b+'T12:00'),l=new Date(x.getFullYear(),x.getMonth()+k+1,0);return ymd(new Date(l.getFullYear(),l.getMonth(),Math.min(x.getDate(),l.getDate())))};
  const walk=(from,to)=>{let bills=0,inn=0,ev=0;const rent=Array.from({length:70},(_,k)=>clamp(day(5),k)),sal=Array.from({length:70},(_,k)=>clamp(day(3),k)),ins=Array.from({length:7},(_,k)=>clamp(day(40),12*k));
    for(let n=1;;n++){const d=day(n);if(d>to)break;if(d<=from)continue;bills+=100;ev+=210;if((n-2)%7===0&&n>=2)bills+=350;if(rent.includes(d))bills+=3000;if(ins.includes(d))bills+=12000;if(sal.includes(d))inn+=20000}return{bills,inn,ev}};
  const w1=walk(T,end1),w2=walk(end1,end2),B=await cells(pc,1,'Bills to come'),I=await cells(pc,1,'Income to come'),E=await cells(pc,1,'Everyday spending to come'),L=await cells(pc,1,'Pounds left at the end');
  ok('bills to come, this month and next',near(B[0],w1.bills)&&near(B[1],w2.bills),JSON.stringify([B,w1,w2]));ok('income to come',near(I[0],w1.inn)&&near(I[1],w2.inn),JSON.stringify(I));ok('everyday spending to come',near(E[0],w1.ev)&&near(E[1],w2.ev),JSON.stringify(E));
  const c1=cash0+w1.inn-w1.bills-w1.ev,c2=c1+w2.inn-w2.bills-w2.ev;ok('pounds left at the end',near(L[0],c1,51)&&near(L[1],c2,51),JSON.stringify([L,c1,c2]));
  if(shots)await pc.shot('plan-bills-light');
  await pc.go('activity/summary');const bars=()=>pc.js(`document.querySelectorAll('#a-summary .chart>div').length`);ok('it starts with months',await bars()===6);await pc.click('[data-act=per][data-id=day]');await wait(150);ok('spending by day',await bars()===14);await pc.click('[data-act=per][data-id=month]');await wait(150);ok('spending by month',await bars()===6);await pc.click('[data-act=per][data-id=week]');await wait(150);ok('spending by week',await bars()===8);
  // limits show where a category is heading
  await pc.go('plan/limits');const dim=Number(T.slice(8)),inMonth=Math.min(20,dim),head=210*inMonth+(dim>=7?210*inMonth/Math.min(dim,20)*(Number(end1.slice(8))-dim):0);
  if(dim>=7){const t=await pc.js(`document.querySelector('#v-plan').innerText`),g=num(t.match(/heading for ([\d,]+)/)?.[1]||'0');ok('a limit shows where it is heading',near(g,head,51),[g,head])}else ok('no early guess in the first week',!(await pc.js(`document.querySelector('#v-plan').innerText`)).includes('heading for'));
  // what if
  await pc.go('plan/whatif');await pc.see('if nothing changes');const Z=clamp(T,12),w=walk(T,Z),cashZ=cash0+w.inn-w.bills-w.ev,gz=10*Q.g,fz=1000*Q.e;
  let P=await cells(pc,0,'Egyptian pounds'),G=await cells(pc,0,'Gold'),F=await cells(pc,0,'Foreign currency'),A=await cells(pc,0,'Total');
  ok('in a year, if nothing changes',near(P[0],cash0)&&near(P[1],cashZ,51)&&near(G[1],gz,51)&&near(F[1],fz,51)&&near(A[1],cashZ+gz+fz,51),JSON.stringify([P,G,F,A,cashZ]));
  const put=(i,v)=>pc.js(`(()=>{const e=document.querySelectorAll('#s-list input')[${i}];e.focus();e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await pc.click('Spend less');await put(0,'1,000');A=await cells(pc,0,'Total');ok('spending 1,000 less a month is 12,000 more in a year',near(A[2]-(cashZ+gz+fz),12000,51),JSON.stringify(A));ok('and it says so',await pc.see('12,000 EGP more than if nothing changes'));
  ok('typing survives a price update',await pc.js(`(async()=>{dispatchEvent(new CustomEvent('prices'));await new Promise(r=>setTimeout(r,200));return document.activeElement.value})()`)==='1,000');
  await pc.click('Buy gold once');await put(1,'50000');A=await cells(pc,0,'Total');G=await cells(pc,0,'Gold');P=await cells(pc,0,'Egyptian pounds');
  ok('buying gold: bought at the shop price, valued at the cautious one',near(G[2],(10+50000/Q.b)*Q.g,51)&&near(P[2],cashZ+12000-50000,51),JSON.stringify([G,P]));
  await pc.click('Gold price changes');await put(2,'10');G=await cells(pc,0,'Gold');ok('gold 10% higher in a year',near(G[2],(10+50000/Q.b)*Q.g*1.1,51),JSON.stringify(G));
  await pc.js(`(()=>{const e=document.querySelector('[data-sim=down]');e.value='1';e.dispatchEvent(new Event('input',{bubbles:true}))})()`);G=await cells(pc,0,'Gold');ok('or 10% lower',near(G[2],(10+50000/Q.b)*Q.g*.9,51),JSON.stringify(G));
  await pc.click('Buy gold every month');await put(3,'2000');G=await cells(pc,0,'Gold');let grams=10+50000/Q.b;for(let k=1;k<=12;k++)grams+=2000/(Q.b*.9**(k/12));ok('buying gold every month',near(G[2],grams*Q.g*.9,51),JSON.stringify([G,grams]));
  await pc.click('Sell gold');await put(4,'5');P=await cells(pc,0,'Egyptian pounds');ok('selling gold gives pounds',near(P[2],cashZ+12000-50000-24000+5*Q.g,51),JSON.stringify(P));
  await put(4,'abc');ok('a wrong amount is explained',await pc.see('Type an amount above zero'));
  await put(4,'5');await pc.shot('plan-whatif-light');
  await pc.click('Buy something');await put(5,'9000000');ok('warns when pounds run out',await pc.see('Your pounds would run out around '+new Date().toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})));
  await pc.js(`document.querySelectorAll('[data-act=simdel]')[5].click()`);ok('a change can be removed',await pc.js(`document.querySelectorAll('#s-list .change').length`)===5);
  const before=await pc.js(`store.list('tx'+new Date().getFullYear()).length`);await pc.click('[data-act=simsave]');await pc.see('Changes saved');await ph.pull();await ph.go('plan/whatif');
  ok('saved changes open on the iPhone',await until(()=>ph.js(`document.querySelectorAll('#s-list .change').length===5&&document.querySelector('#s-list input').value==='1,000'`),'phone what-if'));ok('and no real entry was made',await pc.js(`store.list('tx'+new Date().getFullYear()).length`)===before);
  await pc.click('Living costs change');await put(5,'20');ok('the answer stays in sight while typing',await ph.js(`(()=>{const e=document.querySelector('#s-list .change:last-child');e.scrollIntoView({block:'end'});const a=document.getElementById('s-top').getBoundingClientRect();return a.top>=-1&&a.bottom<innerHeight})()`));P=await cells(pc,0,'Egyptian pounds');let c=cash0,q=T;for(let k=1;k<=12;k++){const z=clamp(T,k),x=walk(q,z);c+=x.inn-(x.bills+x.ev)*1.2**(k/12)+1000-2000;q=z}ok('living costs 20% higher',near(P[2],c-50000+5*Q.g,51),JSON.stringify([P,c-50000+5*Q.g]));
  await pc.click('Start again');ok('start again clears the list',await pc.js(`document.querySelectorAll('#s-list .change').length`)===0);
  // colours
  const bg=d=>d.js(`getComputedStyle(document.body.parentNode).backgroundColor`);ok('follows the device: light on the PC, dark on the iPhone',await bg(pc)==='rgb(243, 243, 242)'&&await bg(ph)==='rgb(17, 18, 19)',[await bg(pc),await bg(ph)]);
  await pc.go('settings');await pc.click('Dark');ok('the button switches to dark',await bg(pc)==='rgb(17, 18, 19)');await pc.reload();await pc.see('Synced');ok('and stays after reopening',await bg(pc)==='rgb(17, 18, 19)');
  await pc.go('settings');await pc.click('Same as device');ok('back to the device setting',await bg(pc)==='rgb(243, 243, 242)');
  for(const v of['overview','activity','invest','plan/bills','plan/whatif','plan/limits','plan/goals','accounts','trace']){await ph.go(v);const w=await ph.js('document.documentElement.scrollWidth');if(w>390)ok('no sideways scrolling on '+v,false,w)}ok('every screen fits the iPhone',true);
  if(shots){for(const v of['overview','plan/bills','plan/whatif','plan/limits','accounts']){await ph.go(v);await wait(250);await ph.shot('ph-dark-'+v.replace('/','-'))}await ph.raw('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'}]});await ph.go('overview');await wait(250);await ph.shot('ph-light-overview');
    await pc.go('overview');await wait(250);await pc.shot('pc-light-overview');await pc.go('settings');await pc.click('Dark');for(const v of['overview','plan/bills','plan/whatif']){await pc.go(v);await wait(250);await pc.shot('pc-dark-'+v.replace('/','-'))}}
  ok('no page errors',!errors.length,errors.join('\n'));
});
