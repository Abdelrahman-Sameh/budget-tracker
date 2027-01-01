// The forecast: only bills, as usual, and every limit used up. Each figure is worked out here a second time. Invented figures only.
// Run: node tests/forecast.test.mjs PRICES.json [folder for pictures]
import{lab,wait}from'./devices.mjs';
const[,,pricesFile,shots]=process.argv,D=new Date(),pad=n=>String(n).padStart(2,'0'),ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()),day=n=>ymd(new Date(D.getFullYear(),D.getMonth(),D.getDate()+n)),mon=(k,d)=>ymd(new Date(D.getFullYear(),D.getMonth()+k,d)),dim=k=>new Date(D.getFullYear(),D.getMonth()+k+1,0).getDate();
const num=s=>Number(String(s).replace(/[−-]/,'-').replace(/[^\d.-]/g,'')),near=(a,b)=>Math.abs(a-b)<=51;
await lab(pricesFile,shots,async({device,ok,until,errors})=>{
  const a=await device('PC',1280,860,false),text=q=>a.js(`document.querySelector(${JSON.stringify(q)})?.innerText||''`);
  const cells=(d=a)=>d.js(`[...document.querySelectorAll('#v-plan table.cases')].map(t=>({head:[...t.querySelectorAll('thead th')].map(x=>x.innerText),rows:[...t.querySelectorAll('tbody tr')].map(r=>[...r.children].map(c=>c.innerText))}))`);
  await a.see('Connect your private storage');await a.fill({'g-repo':'me/data','g-key':'test-key'});await a.click('Continue');await a.see('Choose a passcode');await a.fill({'g-code':'blue river 42','g-again':'blue river 42'});await a.click('Create my budget');await a.see('Synced');
  await a.js(`(async()=>{const log=[];await store.write('accounts',r=>{r.bank={name:'Bank',unit:'EGP',opening:1900000,openDate:'${day(-100)}',cost:null,note:'',log};r.gold={name:'Bars',unit:'G24',opening:10,openDate:'${day(-100)}',cost:null,note:'',log}});
   await store.write('cats',r=>{const c=(name,type='expense')=>({name,type,limits:{},log});r.food=c('Food');r.home=c('Home');r.fun=c('Leisure');r.etc=c('Other');r.pay=c('Pay','income')});
   await store.write('recur',r=>{const b=(name,amount,next,cat,x={})=>({name,type:'expense',amount,acct:'bank',cat,every:'month',next,day:Number(next.slice(8)),log,...x});
    r.sal=b('Salary',24000,'${mon(1,5)}','pay',{type:'income'});r.net=b('Internet',600,'${mon(1,10)}','home');r.rent=b('Rent',1700,'${mon(1,1)}','fun');r.lic=b('Licence',1500,'${mon(4,3)}',null,{every:'year'})})})()`);
  await a.go('plan/forecast');ok('without limits it asks for them, and shows only bills',/Set a monthly limit/.test(await text('#v-plan'))&&(await cells())[0].head.join()==='Only bills',JSON.stringify(await cells()));
  await a.go('home');ok('Home says nothing about limits then',!/every limit/.test(await text('#v-home')));

  // limits: food 3000, home 2000 with a bill of 600 in it, leisure 1000 with a bill of 1700 in it. Other has none.
  await a.js(`store.write('cats',r=>{r.food.limits={'2020-01':3000};r.home.limits={'2020-01':2000};r.fun.limits={'2020-01':1000}})`);
  const tx=[];const put=(d,amount,cat)=>tx.push({type:'expense',date:d,amount,acct:'bank',cat,payee:'Shop',note:'',to:null,toAmount:null});
  for(let i=0;i<20;i++)put(day(-i),110,'food');for(let i=0;i<20;i++)put(day(-i),40,'etc');const by={};tx.forEach((t,i)=>(by['tx'+t.date.slice(0,4)]||={})['s'+i]=t);
  for(const[k,v]of Object.entries(by))await a.js(`store.write('${k}',r=>{for(const[i,x]of Object.entries(${JSON.stringify(v)}))r[i]={...x,log:[]}})`);
  await a.go('plan');await a.go('plan/forecast');await wait(300);

  // the same again, by hand: month 0 is this one
  const gold=await a.js(`10*prices.quote('G24').price`),spentAll=tx.reduce((s,t)=>s+t.amount,0),start=1900000-spentAll+gold,T=day(0),m0=T.slice(0,7),inM=c=>tx.filter(t=>t.date.startsWith(m0)&&(!c||t.cat===c)).reduce((s,t)=>s+t.amount,0);
  const left=dim(0)-D.getDate(),month=(k,way)=>{const days=k?dim(k):left,bills=k?600+1700+(k===4?1500:0):0,inn=k?24000:0;
   const extra=way==='bills'?0:way==='usual'?150*days:(k?3000+1400+0:Math.max(0,3000-inM('food'))+2000+1000)+40*days;return{inn,left:inn-bills-extra-(k?0:inM()),move:inn-bills-extra}};
  const ways=['bills','usual','limits'],worth=(k,way)=>start+Array.from({length:k+1},(_,i)=>month(i,way).move).reduce((x,y)=>x+y,0);
  let c=await cells();ok('three cases side by side',c[0].head.join()==='Only bills,As usual,All limits',c[0].head);
  for(const k of[0,1])ok('left over, '+(k?'next':'this')+' month',ways.every((w,i)=>near(num(c[0].rows[k][i+1]),month(k,w).left)),[c[0].rows[k],ways.map(w=>month(k,w).left)]);
  [0,1,3,6,12].forEach((k,r)=>ok('net worth after '+k+' more months',ways.every((w,i)=>near(num(c[1].rows[r][i+1]),worth(k,w))),[c[1].rows[r],ways.map(w=>worth(k,w))]));
  const big=num(await text('#v-plan .answer'));ok('the big figure is next month with every limit used',Math.abs(big-month(1,'limits').left)<1,[big,month(1,'limits').left]);
  const v=await text('#v-plan');ok('a bill inside a limit is named, and a bigger bill counts in full',/600 EGP of it is bills/.test(v)&&/more than the limit, so the bills count/.test(v));
  if(shots)await a.shot('forecast-pc');

  // the other places say the same
  await a.go('home');ok('Home shows it for this month',near(num((await text('#v-home')).match(/every limit this month\s*([\d,]+)/)?.[1]),Math.abs(month(0,'limits').left)),await text('#v-home'));await a.go('plan');ok('Plan shows it for next month',near(num((await text('#v-plan')).match(/Every limit used: ([\d,]+)/)?.[1]),month(1,'limits').left));
  await a.go('plan/bills');const w=num((await text('#v-plan')).match(/Pounds left at the end\s+([\d,]+)/)?.[1]);ok('"as usual" agrees with What to expect',near(w+gold,worth(0,'usual')),[w+gold,worth(0,'usual')]);

  // a limit changed here changes the answer
  await a.go('plan/forecast');await a.js(`document.querySelector('#v-plan [data-act=edit-cats][data-id=food]').click()`);await a.fill({'i-limit':'5000'});await a.save();await wait(300);ok('a limit of 2,000 more leaves 2,000 less',Math.abs(num(await text('#v-plan .answer'))-(month(1,'limits').left-2000))<1);
  await a.js(`store.write('cats',r=>{r.food.limits={'2020-01':90000}})`);await wait(300);ok('more than the income is said, not hidden',/more than your income of that month/.test(await text('#v-plan')));
  await a.js(`store.write('accounts',r=>{r.bank.opening=100000})`);await wait(300);ok('and when the pounds would run out',/your pounds would run out in/.test(await text('#v-plan')));
  await a.js(`store.write('accounts',r=>{r.bank.opening=1900000})`);await a.js(`document.querySelector('[data-act=hide]').click()`);await wait(300);const h=(await text('#v-plan')).replace(/90 days|14 days|\b20\d\d\b/g,'');ok('the eye hides every figure',!/\d/.test(h),h);await a.js(`document.querySelector('[data-act=hide]').click()`);

  const ph=await device('Phone',320,640,true);await ph.see('Connect your private storage');await ph.fill({'g-repo':'me/data','g-key':'test-key'});await ph.click('Continue');await until(()=>ph.js(`!!document.getElementById('g-code')`),'passcode');await ph.fill({'g-code':'blue river 42'});await ph.js(`document.querySelector('#gate .go').click()`);await ph.see('Synced');
  const wide=[];for(const p of['home','plan','plan/forecast']){await ph.go(p);if(await ph.js('document.documentElement.scrollWidth>320'))wide.push(p)}ok('millions fit a screen of 320',!wide.length,wide);if(shots)await ph.shot('forecast-320');
  ok('no page errors',!errors.length,errors.join(' | '));
});
