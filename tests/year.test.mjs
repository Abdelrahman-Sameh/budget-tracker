// New Year: midnight passes while the app is open, on two devices. Made-up numbers, worked out by hand in the comments.
// Run: node tests/year.test.mjs PRICES.json
import{lab,wait}from'./devices.mjs';
const Y=new Date().getFullYear(),N=Y+1,OLD='tx'+Y,NEW='tx'+N,clock=new Date(Y,11,31,23,50)-Date.now();
await lab(process.argv[2],null,async({device,gh,ok,until,errors})=>{
  const code='blue river 42',a=await device('PC',1280,900,false);await a.see('Connect your private storage');await a.fill({'g-repo':'me/data','g-key':'test-key'});await a.click('Continue');await a.see('Choose a passcode');await a.fill({'g-code':code,'g-again':code});await a.click('Create my budget');await a.see('Synced');
  ok('it is 31 December',await a.js('today()')===Y+'-12-31',await a.js('today()'));
  const put=(d,c,o)=>d.js(`store.write('${c}',r=>Object.assign(r,${JSON.stringify(o)}))`),bal=d=>d.js(`balance(byId('accounts','cash'))`),spent=(d,m)=>d.js(`Math.round(monthSum('${m}','expense').total)`);
  const bill=(name,amount,every,next)=>({name,type:name==='Salary'?'income':'expense',amount,acct:'cash',cat:null,every,next,day:Number(next.slice(8)),log:[]});
  await put(a,'accounts',{cash:{name:'Cash',unit:'EGP',opening:8000,openDate:Y+'-12-20',log:[]},gold:{name:'Gold',unit:'G24',opening:10,openDate:Y+'-12-20',log:[]}});
  await put(a,'cats',{food:{name:'Food',type:'expense',limits:{[Y+'-12']:400},log:[]}});
  await put(a,'recur',{lunch:bill('Lunch',110,'day',Y+'-12-30'),rent:bill('Rent',900,'month',Y+'-12-31'),pay:bill('Salary',990,'month',N+'-01-21')});
  await put(a,OLD,{old:{type:'expense',amount:700,acct:'cash',date:Y+'-12-30',cat:'food',payee:'Market',note:'',to:null,toAmount:null,log:[]}});
  const b=await device('iPhone',390,844,true);await b.see('Connect your private storage');await b.click('I have a setup code');await b.fill({'g-text':await a.js('store.code()'),'g-code':code});await b.click('Connect');await b.see('Synced');
  ok('the balance on 31 December',await bal(a)===7300&&await bal(b)===7300,await bal(a)); // 8000 - 700
  // midnight
  for(const d of[a,b])await d.js('window.CLOCK_MORE=20*60000;redraw()');await wait(200);
  ok('the open app is in the new year',await a.js('today()')===N+'-01-01');await a.go('overview');ok('January starts with no spending',await a.see('No spending recorded yet this month'));
  ok('the balance is carried over',await bal(a)===7300);ok('and so is the limit',await a.js(`limitFor(byId('cats','food'),'${N}-01')`)===400);
  // the first entry of the year, on both devices at the same moment: both want to make the new file
  let both=false;gh.beforePut=async()=>{both=true;await b.js(`save(txCol(),'phone',{type:'expense',amount:10,acct:'cash',date:today(),cat:null,payee:'Phone',note:'',to:null,toAmount:null}).then(()=>true)`)};
  await a.click('[data-act=tx]');await a.fill({'i-amount':'250','i-payee':'Bakery'});await a.save();await b.pull();
  ok('both devices made the new file at once',both&&!!gh.files[NEW+'.bin']);await until(async()=>await bal(a)===7040&&await bal(b)===7040,'both entries on both devices');ok('and no entry is lost',true); // 7300 - 250 - 10
  // bills not recorded: lunch on 30 and 31 December and 1 January, rent on 31 December
  await a.js(`A.postall('lunch')`);await until(()=>a.js(`byId('recur','lunch').next==='${N}-01-02'`),'lunch');await a.js(`A.post('rent')`);await until(()=>a.js(`byId('recur','rent').next!=='${Y}-12-31'`),'rent');
  ok('missed bills of both years',await bal(a)===5810,await bal(a));ok('rent of the 31st goes on to 31 January',await a.js(`byId('recur','rent').next`)===N+'-01-31'); // 7040 - 330 - 900
  ok('December keeps its own spending',await spent(a,Y+'-12')===1820,await spent(a,Y+'-12'));ok('January has only its own',await spent(a,N+'-01')===370,await spent(a,N+'-01')); // 700 + 220 + 900, and 250 + 10 + 110
  // changing an entry of the old year
  await b.pull();const n=gh.puts.length,edit=async o=>{await b.js(`openForm('tx',allTx().find(t=>t._id==='old'))`);await b.fill(o);await b.save()};
  await edit({'i-amount':'600'});await edit({'i-date':N+'-01-01'});ok('an old entry stays in its file, also with a new date',gh.puts.slice(n).length===2&&gh.puts.slice(n).every(x=>x[0]===OLD+'.bin'),JSON.stringify(gh.puts.slice(n)));
  ok('and is there once',await b.js(`allTx().filter(t=>t._id==='old').length`)===1);await a.pull();await until(async()=>await bal(a)===5910,'the change arrives');ok('both devices agree',await bal(b)===5910);
  await a.go('activity');await a.see('Bakery');ok('Activity shows both years',await a.see('Rent'));await a.fill({'f-month':Y+'-12'});await wait(200);ok('and can show only December',!(await a.js(`document.getElementById('activity').innerText`)).includes('Bakery'));
  for(const v of['overview','invest','plan/bills','plan/whatif','plan/limits','plan/goals','plan/zakat','plan/statement','accounts','trace']){await a.go(v);const t=await a.js(`document.querySelector('.view:not([hidden])').innerText`);ok('no broken figure in '+v,t.length>60&&!/NaN|undefined|Invalid Date|Infinity/.test(t),t.slice(0,200))}
  await a.reload();await a.see('Synced');await a.js('window.CLOCK_MORE=20*60000;redraw()');ok('nothing is lost after opening again',await bal(a)===5910,await bal(a));
  ok('no page errors',!errors.length,errors.join('|'));
},true,clock);
