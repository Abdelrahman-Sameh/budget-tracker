// Zakat on the same normal date every year, the last 12 salaries taken off, and a margin. Made-up numbers, worked out a second time here.
// Run: node tests/salary.test.mjs PRICES.json [folder for screenshots]
import{lab,wait}from'./devices.mjs';
const[,,pricesFile,shots]=process.argv;
const pad=n=>String(n).padStart(2,'0'),ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()),D=new Date(),day=n=>ymd(new Date(D.getFullYear(),D.getMonth(),D.getDate()+n)),T=day(0);
const money=n=>Math.round(n).toLocaleString('en-US'),near=(a,b,by=.02)=>Math.abs(a-b)<=by,up=n=>Math.ceil(Math.round(n*100)/100);
await lab(pricesFile,shots,async({device,ok,until,errors})=>{
  const ph=await device('iPhone',390,844,true);
  await ph.see('Connect your private storage');await ph.fill({'g-repo':'me/data','g-key':'test-key'});await ph.click('Continue');await ph.see('Choose a passcode');
  await ph.fill({'g-code':'blue river 42','g-again':'blue river 42'});await ph.click('Create my budget');await ph.see('Synced');
  // minimum: 85 x 7,070 = 600,950. The entries begin 25 days ago; the salary comes on the 21st.
  const G=40*8080,CASH=880050,PAY=31250,USED=18750,put=(c,o)=>ph.js(`store.write('${c}',r=>Object.assign(r,${JSON.stringify(o)}))`),acc=(name,unit,opening)=>({name,unit,opening,openDate:day(-25),log:[]});
  await ph.js(`(()=>{const p={G24:8080,EUR:57};prices.top=u=>p[u]?{p:p[u],t:new Date().toISOString(),s:'Test'}:null;redraw()})()`);await put('accounts',{cash:acc('Cash','EGP',CASH),gold:acc('Gold','G24',40)});
  const from21=(()=>{const d=new Date(D.getFullYear(),D.getMonth(),21);if(ymd(d)<=T)d.setMonth(d.getMonth()+1);return ymd(d)})();
  await put('recur',{sal:{name:'Salary',type:'income',amount:PAY,acct:'cash',cat:null,every:'month',next:from21,day:21,log:[]},cost:{name:'Costs',type:'expense',amount:USED,acct:'cash',cat:null,every:'month',next:from21,day:21,log:[]}});await wait(150);
  // zakat on 1 May every year
  const Y=T<D.getFullYear()+'-05-01'?D.getFullYear():D.getFullYear()+1,goal=Y+'-05-01',big=()=>ph.js(`document.querySelector('#z-out .worth').textContent`),text=()=>ph.js(`document.querySelector('#v-plan').innerText`);
  await ph.go('plan/zakat');await ph.js(`document.querySelector('[data-act=zakat]').click()`);ok('the same date every year is the first choice',await ph.js(`document.getElementById('i-kind').value`)==='solar');
  await ph.fill({'i-on':goal});ok('the form shows its Hijri day',await ph.see(await ph.js(`showH(hijri('${goal}'))`)));if(shots)await ph.shot('sal-dlg-day');await ph.save();await wait(200);
  let y=await ph.js('zakatYears()');ok('1 May of every year',y.next.date===goal&&y.next.y===Y&&y.last.date===(Y-1)+'-05-01'&&y.list.length===0,JSON.stringify(y));ok('and the page says so',await ph.see('Your zakat day is 1 May'));
  ok('years ahead and behind too',await ph.js(`[2024,2028,2031].map(zDay).join()`)==='2024-05-01,2028-05-01,2031-05-01');
  // the last one was paid before the entries begin
  ok('it asks about the last one',await ph.see('it is still owed'));await ph.click('I have paid it');await wait(250);ok('and stops when it was paid',!(await text()).includes('still owed')&&(await ph.js('zakatYears().last.known')));
  ok('nothing is due because of that',await ph.js(`zakatYears().list.length===0`)&&await ph.js('zakatDue()')===''||goal<=day(7));
  // 2.577% on everything, on 1 May
  let n=0;for(const d=new Date(D.getFullYear(),D.getMonth(),D.getDate()+1);ymd(d)<=goal;d.setDate(d.getDate()+1))if(d.getDate()===21)n++;
  const all=CASH+G+n*(PAY-USED);await ph.click('See the statement, month by month');let s=await ph.js(`zakatStatement('${goal}')`);
  ok('the statement ends on 1 May with every salary of the 21st',s.to===goal&&near(s.all,all)&&s.months.flatMap(m=>m.lines).filter(l=>l.name==='Salary'&&l.date.endsWith('-21')).length===n,[s.all,all,n]);
  const F=up(all*.02577);ok('2.577%, because this year is 11 days longer',s.due===F&&s.full===F&&await big()===money(F)+' EGP'&&await ph.see('2.577% of'),[s.due,F]);
  ok('it says that everything is counted',await ph.see('Everything is counted'));
  // the salary taken off, first without the spending
  await ph.click('Salary and margin');ok('the salary comes from the planned income',await ph.js(`document.getElementById('i-pay').value`)===String(PAY));ok('the choice starts with Dar al-Ifta',await ph.js(`document.getElementById('i-way').value`)==='all');
  await ph.fill({'i-way':'old','i-margin':'0'});const bare=all-12*PAY;ok('without the spending it warns',await ph.see('Your spending is empty')&&await ph.see(money(bare>=600950?up(bare*.02577):0)+' EGP'),bare);
  await ph.fill({'i-used':String(PAY+1)});await ph.click('Save');ok('spending above the salary is refused',await ph.see('cannot be more than the salary'));await ph.fill({'i-used':String(USED),'i-pay':''});await ph.click('Save');ok('and so is an empty salary',await ph.see('Enter your salary.'));
  await ph.fill({'i-pay':String(PAY),'i-margin':'101'});await ph.click('Save');ok('and a margin above 100%',await ph.see('between 0 and 100'));
  await ph.fill({'i-margin':'5'});const old=all-12*(PAY-USED),plain=up(old*.02577),due=up(plain*1.05);ok('the form shows the result at once',await ph.see(money(due)+' EGP'),due);if(shots)await ph.shot('sal-dlg');await ph.save();await wait(250);
  s=await ph.js(`zakatStatement('${goal}')`);ok('only what was kept of 12 salaries is taken off',near(s.total,old)&&s.plain===plain&&s.due===due&&s.full===F,[s.total,old,s.due,due]);ok('the page shows it',await big()===money(due)+' EGP'&&await ph.see('what is older than a year, plus a margin of 5%'));
  ok('beside the amount of Dar al-Ifta and Al-Azhar',await ph.see('If everything is counted: '+money(F)+' EGP'));const t=await text();
  ok('every step is a row',['Last 12 salaries','12 × '+money(PAY),'−'+money(12*PAY),'Already spent of them','+'+money(12*USED),'Older than a year',money(old),'600,950',money(plain),'Margin of 5%','+'+money(due-plain),'With the margin'].every(x=>t.includes(x)),t.slice(-900));if(shots)await ph.shot('sal-statement');
  ok('the Zakat page expects the same',await ph.js(`(()=>{location.hash='plan/zakat';route();return document.querySelector('#v-plan .all .amt').textContent})()`)===money(due)+' EGP');if(shots)await ph.shot('sal-zakat');
  const now=CASH+G,o=await ph.js('zakatOf()');ok('and works out today the same way',near(o.total,now-12*(PAY-USED))&&o.due===up(up(o.total*.02577)*1.05),[o.total,o.due]);
  ok('the net worth is untouched',near(await ph.js('zakatOf().all'),now));
  // Dar al-Ifta's way with a margin: the other amount stays in sight
  const set=async z=>{await ph.js(`save('plan','zakat',${JSON.stringify(z)})`);await wait(200)};await set({way:'all'});await ph.go('plan/statement');ok('everything counted, plus the margin',await big()===money(up(F*1.05))+' EGP'&&await ph.see('waits a year: '+money(plain)+' EGP'));
  // more salary than savings
  await set({way:'old',pay:99000,used:0});ok('savings that are all new: nothing is due yet',(await ph.js(`zakatStatement('${goal}').due`))===(all-1188000>=600950?1:0)&&await ph.see('nothing would be due yet')&&await ph.see('Your spending is empty'));await set({pay:PAY,used:USED});
  // paid early, named by the year
  await put('cats',{'c-zakat':{name:'Zakat',type:'expense',limits:{},log:[]}});await put('tx'+T.slice(0,4),{early:{type:'expense',amount:1500,acct:'cash',cat:'c-zakat',date:T,payee:'x',note:'Zakat '+Y,to:null,toAmount:null,log:[]}});await wait(200);
  const later=up(up((old-1500)*.02577)*1.05)-1500;ok('an early payment belongs to '+Y+' and is taken off',await ph.js(`zakatPaid(${Y})`)===1500&&await big()===money(later)+' EGP',[later,await big()]);
  // the day itself: three days ago
  await ph.js(`store.write('tx'+'${T}'.slice(0,4),r=>{delete r.early})`);const z3=day(-3);await set({solar:z3.slice(5),paidTo:null});await ph.go('plan/zakat');const yy=Number(z3.slice(0,4));
  ok('it is due since that date',await ph.see(`Zakat for ${yy}, due since`));const d3=up(up((now-12*(PAY-USED))*.02577)*1.05);await ph.click('Save this amount');ok('the form names what is left out',await ph.see('saved from the last 12 salaries')&&await ph.see(money(d3)+' EGP'),d3);await ph.save();await wait(200);
  const k=await ph.js(`byId('plan','zakat-${yy}')`);ok('the year is saved with what was left out',k.due===d3&&k.young===12*(PAY-USED)&&k.total===Math.round(now-12*(PAY-USED))&&k.date===z3,JSON.stringify(k));
  await ph.click('Record a payment');await until(()=>ph.js(`!!document.getElementById('i-amount')`),'the payment form');ok('the payment is named after the year',await ph.js(`document.getElementById('i-note').value+document.getElementById('i-amount').value`)==='Zakat '+yy+d3);await ph.save();await wait(200);ok('paid: nothing is left',(await ph.js('zakatYears().list[0].left'))===0);
  // changing the kind of day
  await ph.js(`document.querySelector('[data-act=zakat]').click()`);await ph.fill({'i-on':'2028-02-29'});await ph.save();await wait(150);ok('29 February becomes the 28th',(await ph.js(`zk().solar`))==='02-28');
  await ph.js(`document.querySelector('[data-act=zakat]').click()`);await ph.fill({'i-kind':'hijri','i-hday':'1','i-hmonth':'9'});await ph.save();await wait(200);const h=await ph.js('zakatOf()');ok('a Hijri day goes back to 2.5%',(await ph.js('zk().solar'))===null&&h.plain===up(h.total/40)&&(await text()).includes('one fortieth'),[h.plain,h.total/40]);
  await set({solar:'05-01',hday:null,hmonth:null});await ph.go('plan/statement');
  // hidden amounts and small screens
  s=await ph.js('zakatStatement(zakatGoal())');const fig=[money(s.all),money(s.total),money(s.due),money(s.full),money(12*PAY),money(PAY),money(s.due-s.plain)],html=()=>ph.js(`document.querySelector('main').innerText`),open=await html();ok('the figures are found when shown',fig.every(x=>open.includes(x)),fig.filter(x=>!open.includes(x)));
  await ph.js(`document.getElementById('hide').click()`);const shut=await html();ok('hidden: no figure stays',!fig.some(x=>shut.includes(x)),fig.filter(x=>shut.includes(x)));await ph.js(`document.getElementById('hide').click()`);
  for(const wd of[390,320])for(const v of['plan/statement','plan/zakat']){await ph.raw('Emulation.setDeviceMetricsOverride',{width:wd,height:700,deviceScaleFactor:2,mobile:true});await ph.go(v);ok(v+' fits a screen of '+wd,await ph.js(`document.documentElement.scrollWidth<=${wd}&&[...document.querySelectorAll('#v-plan table')].every(t=>t.getBoundingClientRect().right<=${wd})`))}
  ok('no page errors',!errors.length,errors.join('\n'));
},true);
