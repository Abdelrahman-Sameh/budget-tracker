// The zakat statement, with made-up numbers: month by month from the entries to the expected zakat, worked out a second time here.
// Run: node tests/statement.test.mjs PRICES.json [folder for screenshots]
import{lab,wait}from'./devices.mjs';
const[,,pricesFile,shots]=process.argv;
const pad=n=>String(n).padStart(2,'0'),ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()),D=new Date(),day=n=>ymd(new Date(D.getFullYear(),D.getMonth(),D.getDate()+n)),T=day(0);
const at=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)},money=n=>Math.round(n).toLocaleString('en-US'),near=(a,b,by=.02)=>Math.abs(a-b)<=by;
// every date from a to b that passes a test, one day at a time
const walk=(a,b,f)=>{const o=[];for(let d=at(a);ymd(d)<=b;d.setDate(d.getDate()+1))if(f(d))o.push(ymd(d));return o};
const lastDay=d=>new Date(d.getFullYear(),d.getMonth()+1,0).getDate(),monthly=n=>d=>d.getDate()===Math.min(n,lastDay(d));
await lab(pricesFile,shots,async({device,ok,until,errors})=>{
  const ph=await device('iPhone',390,844,true),pc=await device('PC',1280,900,false);
  await ph.see('Connect your private storage');await ph.fill({'g-repo':'me/data','g-key':'test-key'});await ph.click('Continue');await ph.see('Choose a passcode');
  await ph.fill({'g-code':'blue river 42','g-again':'blue river 42'});await ph.click('Create my budget');await ph.see('Synced');
  const G=8080,E=57,G21=G*21/24,MIN=85*G21,fix=`(()=>{const p={G24:${G},EUR:${E}};prices.top=u=>p[u]?{p:p[u],t:new Date().toISOString(),s:'Test'}:null;redraw()})()`;await ph.js(fix);
  const old=day(-50),put=(c,o)=>ph.js(`store.write('${c}',r=>Object.assign(r,${JSON.stringify(o)}))`),acc=(name,unit,opening)=>({name,unit,opening,openDate:old,log:[]}),tx=(date,o)=>put('tx'+date.slice(0,4),{['e'+date+o.type+o.amount]:{acct:'cash',cat:null,payee:'',note:'',to:null,toAmount:null,date,log:[],...o}});
  await put('accounts',{cash:acc('Cash','EGP',512345),gold:acc('Gold','G24',31),eur:acc('Euros','EUR',1234),loan:acc('Loan','EGP',-40404),kids:acc('Kids','EGP',9090)});
  await tx(day(-33),{type:'income',amount:23456,payee:'Salary'});await tx(day(-5),{type:'expense',amount:1357,payee:'Shop'});await tx(day(-9),{type:'transfer',amount:8200,to:'gold',toAmount:1});
  const now=512345+23456-1357-8200+32*G+1234*E+9090,line=n=>`[...document.querySelectorAll('.stmt tr')].find(r=>r.querySelector('th')?.innerText.startsWith('${n}'))`;
  // no zakat day and nothing planned: one Hijri year, no invented income
  await ph.go('plan/statement');ok('without a zakat day it runs one Hijri year',await ph.see('You have not chosen your zakat day yet')&&[354,355].includes(await ph.js(`daysTo(today(),document.getElementById('z-to').value)`)));
  let s=await ph.js('zakatStatement(zakatGoal())');ok('with nothing planned the balance stays what it is',near(s.end,now)&&near(s.end,(await ph.js('zakatOf()')).total)&&s.due===Math.ceil(now/40),[s.end,now]);
  ok('it starts with the balance of the first day',s.from===old&&near(s.start,512345+31*G+1234*E+9090),[s.from,s.start]);ok('it asks for the salary',await ph.see('Add your salary'));
  await ph.click('Add your salary');ok('and opens the form for a monthly income',await ph.js(`document.getElementById('i-type').value+document.getElementById('i-every').value`)==='incomemonth');await ph.click('Cancel');
  // plans of every kind; the salary of yesterday is not recorded yet
  const sd=at(day(-1)).getDate(),rd=at(day(6)).getDate(),rec=(name,type,amount,every,next,acct='cash')=>({name,type,amount,acct,cat:null,every,next,day:Number(next.slice(8)),log:[]});
  await put('recur',{sal:rec('Salary','income',23456,'month',day(-1)),rent:rec('Rent','expense',7890,'month',day(6)),gym:rec('Gym','expense',210,'week',day(3)),tea:rec('Tea','expense',37,'day',day(1)),ins:rec('Insurance','expense',3131,'year',day(40)),eur:rec('Euro rent','income',101,'month',day(12),'eur'),oth:rec('Loan payment','expense',999,'month',day(5),'loan')});
  const ed=at(day(12)).getDate(),plan=(a,b)=>({sal:walk(a,b,monthly(sd)),rent:walk(a,b,monthly(rd)),eur:walk(a,b,monthly(ed)),gym:walk(a,b,d=>Math.round((d-at(day(3)))/864e5)%7===0&&ymd(d)>=day(3)),tea:walk(a,b,()=>true),ins:walk(a,b,d=>d.getMonth()===at(day(40)).getMonth()&&d.getDate()===at(day(40)).getDate())});
  const inn=p=>p.sal.length*23456+p.eur.length*101*E,out=p=>p.rent.length*7890+p.gym.length*210+p.tea.length*37+p.ins.length*3131;
  for(const n of[1,2,17,100,200,354,500]){const to=day(n),p=plan(day(1),to);s=await ph.js(`zakatStatement('${to}')`);const want=now+23456+inn(p)-out(p);ok('to '+n+' days ahead: every salary and bill, once each',near(s.end,want)&&s.due===Math.ceil(Math.round(want/40*100)/100),[s.end,want,s.due]);
    if(!near(s.start+s.inn-s.out,s.end)||s.months.some((m,i)=>!near((i?s.months[i-1].end:s.start)+m.inn-m.out,m.end))||s.months.some(m=>m.lines.length&&!near(m.lines.at(-1).left,m.end)))ok('start + in - out = balance, in every month',false,JSON.stringify(s.months.map(m=>[m.m,m.inn,m.out,m.end])))}
  ok('start + in - out = balance, in every month',true);
  // a Hijri zakat day 124 days ahead
  const goal=day(124),h=await ph.js(`hijri('${goal}')`);await ph.go('plan/zakat');await ph.js(`document.querySelector('[data-act=zakat]').click()`);
  await ph.fill({'i-kind':'hijri','i-hday':String(h.d),'i-hmonth':String(h.m)});await ph.save();await wait(250);
  const z=await ph.js(`byId('plan','zakat')`);ok('the Hijri day gives the next zakat day',z.hday===h.d&&z.hmonth===h.m&&z.start===null&&(await ph.js('zakatYears().next.date'))===goal,JSON.stringify(z));
  const g=plan(day(1),goal),end=now+23456+inn(g)-out(g),due=money(Math.ceil(end/40));ok('the Zakat page says what to expect',await ph.see('Expected on')&&await ph.see(due+' EGP'),due);
  await ph.click('See the statement, month by month');ok('the statement ends on that day',await ph.see('Expected zakat on')&&(await ph.js(`document.getElementById('z-to').value`))===goal&&(await ph.js(`document.querySelector('#z-out .worth').textContent`))===due+' EGP');
  ok('the Zakat tab stays marked',(await ph.js(`document.querySelector('#v-plan .tabs [aria-current]').textContent`))==='Zakat');
  ok('1 May 2027 is 24 Dhu al-Qida 1448',await ph.js(`showH(hijri('2027-05-01'))`)==='24 Dhu al-Qida 1448');
  // reading a month like a bank statement
  const m=T.slice(0,7);await ph.js(`document.querySelector('[data-act=zmonth][data-id="${m}"]').click()`);const txt=await ph.js(`document.querySelector('.stmt .lines').innerText`);
  ok('a salary that is late is named',txt.includes('Salary')&&txt.includes('not recorded yet'),txt);ok('daily bills are one line a month',(txt.match(/Tea/g)||[]).length<=1);if(shots)await ph.shot('stmt-phone');
  await ph.js('redraw()');await wait(150);ok('an open month stays open when prices refresh',await ph.js(`!!document.querySelector('.stmt .lines')`));
  // another date, tried without saving
  const other=day(60),change=v=>ph.js(`(()=>{const e=document.getElementById('z-to');e.value='${v}';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);await change(other);const p2=plan(day(1),other),e2=now+23456+inn(p2)-out(p2);
  ok('another date gives another result',(await ph.js(`document.querySelector('#z-out .worth').textContent`))===money(Math.ceil(e2/40))+' EGP');ok('and the zakat day stays as it was',(await ph.js('zakatYears().next.date'))===goal);
  await change(day(-5));ok('a past date is refused in words',await ph.see('Choose a date from ')&&(await ph.js(`document.querySelector('#z-out .worth').textContent`))===money(Math.ceil(e2/40))+' EGP');await change(goal);
  // recording the late salary moves it from planned to recorded, and the result stays the same
  await ph.js(`record('sal',false)`);await wait(300);s=await ph.js(`zakatStatement('${goal}')`);ok('recording the salary changes nothing in the result',near(s.end,end),[s.end,end]);
  // an account left out, a debt due now, money for a need, paid early
  await ph.js(`flip('out','kids')`);await wait(300);s=await ph.js(`zakatStatement('${goal}')`);ok('an account left out is left out here too',near(s.end,end-9090),[s.end,end-9090]);
  await ph.js(`flip('debts','loan')`);await wait(300);s=await ph.js(`zakatStatement('${goal}')`);const lp=walk(day(1),goal,monthly(at(day(5)).getDate())).length;ok('a debt taken off is taken off, with its payments',near(s.end,end-9090-40404-lp*999),[s.end,end-9090-40404-lp*999]);await ph.js(`flip('debts','loan')`);await wait(300);
  await ph.js(`save('plan','zakat',{debt:1111,need:22222})`);await wait(200);s=await ph.js(`zakatStatement('${goal}')`);ok('debts due and money for a need come off at the end',near(s.total,end-9090-1111-22222)&&near(s.end,end-9090),[s.total]);await ph.js(`save('plan','zakat',{debt:0,need:0})`);await wait(200);
  const y=await ph.js('zakatYears().next.y');await put('cats',{'c-zakat':{name:'Zakat',type:'expense',limits:{},log:[]}});await tx(T,{type:'expense',amount:2500,cat:'c-zakat',note:'Zakat '+y});await wait(200);
  const e3=Math.ceil((end-9090-2500)/40)-2500;ok('what was paid early is taken off the expected zakat',(await ph.js(`document.querySelector('#z-out .worth').textContent`))===money(e3)+' EGP',money(e3));ok('the Zakat page shows the same',await ph.js(`(()=>{location.hash='plan/zakat';route();const r=document.querySelector('#v-plan .all .amt').textContent;location.hash='plan/statement';route();return r})()`)===money(e3)+' EGP');
  // a plan that eats the savings
  await put('recur',{big:rec('Building','expense',600000,'year',day(30))});await wait(200);ok('a fall below the minimum is announced',await ph.see('your savings fall below the minimum on')&&await ph.see('nothing would be due'));await put('recur',{big:{...rec('Building','expense',600000,'year',day(30)),deleted:true}});
  // the usual spending, once there are 14 days of entries
  ok('before 14 days of entries it says that everyday spending is missing',await ph.see('that needs 14 days of entries, and you have 6'));const spend={};for(let i=0;i<30;i++)spend['s'+i]={type:'expense',amount:300,acct:'cash',cat:null,payee:'Lunch',note:'',to:null,toAmount:null,date:day(-i),log:[]};
  const by={};for(const k in spend)(by['tx'+spend[k].date.slice(0,4)]||={})[k]=spend[k];for(const c in by)await put(c,by[c]);await wait(250);s=await ph.js(`zakatStatement('${goal}')`);const per=await ph.js('everyday().perDay');
  ok('everyday spending is taken off for every day',near(s.months.flatMap(k=>k.lines).filter(l=>l.name==='Everyday spending').reduce((n,l)=>n-l.v,0),per*124)&&per>300,[per]);ok('and explained',await ph.see('Everyday spending is about'));
  // the PC, dark and light, hidden, small screens
  const code=await ph.js('store.code()');await pc.see('Connect your private storage');await pc.click('I have a setup code');await pc.fill({'g-text':code,'g-code':'blue river 42'});await pc.click('Connect');await pc.see('Synced');await pc.js(fix);await pc.js(`theme.set('light')`);await pc.go('plan/statement');await pc.js(`document.querySelectorAll('[data-act=zmonth]')[2].click()`);await wait(100);if(shots)await pc.shot('stmt-pc');
  ok('the PC shows the same',(await pc.js(`zakatStatement('${goal}').due`))===s.due);
  const fig=[money(s.end),money(s.total),money(s.start),'23,456'],html=()=>pc.js(`document.querySelector('main').outerHTML`);ok('the check can find the figures when shown',fig.every(x=>x),fig);const open=await html();ok('shown',fig.slice(0,3).every(x=>open.includes(x)),fig.filter(x=>!open.includes(x)));
  await pc.js(`document.getElementById('hide').click()`);const shut=await html();ok('hidden: no figure stays',!fig.some(x=>shut.includes(x)),fig.filter(x=>shut.includes(x)));await pc.js(`document.getElementById('hide').click()`);
  await pc.go('plan/zakat');await pc.js(`document.querySelector('details').open=true;redraw()`);await wait(200);ok('the rules stay open when prices refresh',await pc.js(`document.querySelector('details').open`));
  if(shots){await ph.js(`theme.set('light')`);await ph.go('plan/statement');await ph.shot('stmt-phone-light');await ph.go('plan/zakat');await ph.shot('stmt-zakat')}
  for(const wd of[390,320]){await ph.raw('Emulation.setDeviceMetricsOverride',{width:wd,height:700,deviceScaleFactor:2,mobile:true});await ph.go('plan/statement');await ph.js(`document.querySelectorAll('[data-act=zmonth][aria-expanded=false]').forEach(b=>zOpen.add(b.dataset.id));redraw()`);await wait(150);ok('it fits a screen of '+wd,await ph.js(`document.documentElement.scrollWidth<=${wd}&&[...document.querySelectorAll('.stmt')].every(t=>t.getBoundingClientRect().right<=${wd})`))}
  ok('no page errors',!errors.length,errors.join('\n'));
},true);
