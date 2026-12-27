{
/* ---------- helpers ---------- */
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>ymd(new Date());
const parseD=s=>{const[y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d||1)};
const monthEnd=m=>{const[y,k]=m.split('-').map(Number);return ymd(new Date(y,k,0))};
const addMonth=(m,n)=>{const[y,k]=m.split('-').map(Number);return ymd(new Date(y,k-1+n,1)).slice(0,7)};
const showD=s=>/^\d{4}-\d\d-\d\d$/.test(s||'')?parseD(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):String(s??'');
const showM=m=>parseD(m).toLocaleDateString('en-GB',{month:'short'});
const round=(n,p=6)=>{const f=10**p;return Math.round((n+Number.EPSILON)*f)/f};
const nf=(n,d=2)=>Number(n||0).toLocaleString('en-US',{maximumFractionDigits:d});
const egp=n=>nf(Math.round(n),0)+' EGP';
const compact=n=>Number(n).toLocaleString('en-US',{notation:'compact',maximumFractionDigits:2});
// Accepts 1,500 and 1500.50 and 12,5 and Arabic digits. NaN if unclear.
function num(s){
  s=String(s??'').trim().replace(/[٠-٩]/g,c=>c.charCodeAt(0)-1632).replace(/٫/g,'.').replace(/[٬\s]/g,'');
  if(/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s))s=s.replace(/,/g,'');else if(/^[+-]?\d+,\d+$/.test(s))s=s.replace(',','.');
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)?Number(s):NaN;
}
const uid=()=>Date.now().toString(36)+'-'+Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>b.toString(36)).join('');

const UNITS={EGP:'Egyptian pound (EGP)',EUR:'Euro (EUR)',USD:'US dollar (USD)',GBP:'British pound (GBP)',SAR:'Saudi riyal (SAR)',AED:'UAE dirham (AED)',G24:'Gold 24K (grams)',G21:'Gold 21K (grams)',G18:'Gold 18K (grams)'};
const PRICED=['EUR','USD','GBP','SAR','AED','G24'];
const isGold=u=>u[0]==='G'&&u!=='GBP';
const group=u=>u==='EGP'?'cash':isGold(u)?'gold':'fx';
const uname=u=>isGold(u)?'g '+u.slice(1)+'K':u;
const qty=(n,u)=>nf(n,isGold(u)?3:2)+' '+uname(u);

/* ---------- state ---------- */
const LISTS=['accounts','prices','cats','recur','goals','rates','moves','plan'];
const S={};LISTS.forEach(k=>S[k]=[]);
const txParts={};
let ready=false,view='overview',moreA=100,moreT=100;
const live=a=>a.filter(x=>!x.deleted);
const allTx=()=>Object.values(txParts).flat();
const txs=()=>live(allTx());
const byId=(k,id)=>S[k].find(x=>x._id===id);
const aname=id=>byId('accounts',id)?.name||'Unknown account';
const cname=id=>id?byId('cats',id)?.name||'Unknown category':'Uncategorised';
const device=/iPhone/.test(navigator.userAgent)?'iPhone':/iPad/.test(navigator.userAgent)?'iPad':/Windows/.test(navigator.userAgent)?'Windows':/Android/.test(navigator.userAgent)?'Android':/Mac/.test(navigator.userAgent)?'Mac':'Other device';

/* ---------- money logic ---------- */
// Orders prices entered on the same day. Always later than the newest one, even if this device's clock is behind.
function stampFor(unit,date){const n=new Date().toISOString(),m=live(S.prices).filter(p=>p.unit===unit&&p.date===date).map(p=>p.at).sort().pop()||'';return n>m?n:m+'~'}
const rule=u=>{const x=byId('rates',u);return x&&!x.deleted?x:{mode:'live'}};
// Today's cautious price, or null when your own price is used, nothing answered, or the sources disagree too much.
function liveQuote(u){
  const x=rule(u);if(x.mode==='manual')return null;
  const q=prices.quote(u,x);return!q||q.price<=0||q.wide&&priceRec(u,today())?null:q;
}
// What one unit costs to buy: above the price used for valuing.
const buyPrice=u=>{if(u==='EGP')return 1;const g=isGold(u),b=prices.buy(g?'G24':u);return b?g?b*Number(u.slice(1))/24:b+prices.deduct(u):price(u,today())};
// Price of one unit in EGP on a date: the latest price on or before it, else the earliest known.
function priceRec(unit,date){
  const u=isGold(unit)?'G24':unit;
  const a=live(S.prices).filter(p=>p.unit===u).sort((x,y)=>(x.date+x.at).localeCompare(y.date+y.at));
  return a.filter(p=>p.date<=date).pop()||a[0]||null;
}
function price(unit,date){
  if(unit==='EGP')return 1;
  const q=date>=today()&&liveQuote(isGold(unit)?'G24':unit);
  if(q)return q.price*(isGold(unit)?Number(unit.slice(1))/24:1);
  const p=priceRec(unit,date);
  return p?p.price*(isGold(unit)?Number(unit.slice(1))/24:1):null;
}
function effect(t,id){
  let n=0;
  if(t.acct===id)n+=t.type==='income'||t.type==='adjust'?t.amount:-t.amount;
  if(t.type==='transfer'&&t.to===id)n+=t.toAmount;
  return n;
}
function balance(a,date=today()){
  let n=a.openDate<=date?a.opening:0;
  for(const t of txs())if(t.date<=date)n+=effect(t,a._id);
  return round(n);
}
function worth(date=today()){
  const g={gold:0,fx:0,cash:0};let missing=[];
  for(const a of live(S.accounts)){
    const b=balance(a,date),p=price(a.unit,date);
    if(p===null){if(b)missing.push(a.unit);continue}
    g[group(a.unit)]+=b*p;
  }
  return{...g,total:g.gold+g.fx+g.cash,missing:[...new Set(missing)]};
}
// What everything would bring at today's Egyptian prices, with nothing taken off. Null until every price is known.
function egyptWorth(){
  let total=0,time=null;
  for(const a of live(S.accounts)){
    const b=balance(a);if(!b)continue;if(a.unit==='EGP'){total+=b;continue}
    const g=isGold(a.unit),x=prices.egypt(g?'G24':a.unit);if(!x)return null;
    total+=b*x.p*(g?Number(a.unit.slice(1))/24:1);if(!time||x.t<time)time=x.t;
  }
  return time&&{total,time};
}
const inEgp=t=>t.amount*(price(byId('accounts',t.acct)?.unit||'EGP',t.date)??0);
function monthSum(m,type){
  const by={};let total=0;
  for(const t of txs())if(t.type===type&&t.date.startsWith(m)){const v=inEgp(t);by[t.cat||'']=(by[t.cat||'']||0)+v;total+=v}
  return{by,total};
}
// A limit applies from the month it was set until a later one replaces it.
const limitFor=(c,m)=>{const k=Object.keys(c.limits||{}).filter(x=>x<=m).sort().pop();return k?c.limits[k]:0};
function nextDue(r){
  const d=parseD(r.next);
  if(r.every==='week')return ymd(new Date(d.getFullYear(),d.getMonth(),d.getDate()+7));
  const n=r.every==='year'?12:1,last=new Date(d.getFullYear(),d.getMonth()+n+1,0);
  return ymd(new Date(last.getFullYear(),last.getMonth(),Math.min(r.day,last.getDate())));
}

/* ---------- storage: each record carries its own change log, written in the same save ---------- */
const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
async function save(col,id,patch,act,why){
  if(!ready)throw Error('Still syncing. Try again in a moment.');
  // Only what you changed in the form is saved, so an edit made meanwhile on another device survives.
  const seen=form?.id===id?form.rec:null;let e=null;
  await store.write(col,recs=>{
    const cur=recs[id],c={};e=null;
    for(const k in patch)if(!same(cur?.[k],patch[k])&&!(cur&&seen&&same(seen[k],patch[k])))c[k]=[cur?.[k]??null,patch[k]??null];
    if(!Object.keys(c).length)return false;
    e={t:new Date().toISOString(),d:device,a:act||(cur?'Edited':'Created'),c};if(why)e.w=why;
    recs[id]={...(cur?{...cur,...Object.fromEntries(Object.keys(c).map(k=>[k,patch[k]]))}:patch),log:[...(cur?.log||[]),e]};
  });
  return e&&{col,id,e};
}
const txCol=()=>'tx'+new Date().getFullYear();
const findCol=(kind,id)=>kind!=='tx'?kind:Object.keys(txParts).find(k=>txParts[k].some(t=>t._id===id))||txCol();
async function undo({col,id,e}){
  const created=e.a==='Created'||e.a==='Imported';
  const p=created?{deleted:true}:Object.fromEntries(Object.entries(e.c).map(([k,v])=>[k,v[0]]));
  await save(col,id,p,'Undone','Reverses the change from '+new Date(e.t).toLocaleString('en-GB'));
}
let toastT;
function toast(msg,done){
  clearTimeout(toastT);const t=$('toast');t.textContent='';
  const s=document.createElement('span');s.textContent=msg;t.append(s);
  if(done?.length){const b=document.createElement('button');b.textContent='Undo';b.onclick=()=>run(async()=>{for(const x of [...done].reverse())await undo(x);toast('Undone. Trace keeps both steps.')});t.append(b)}
  t.hidden=false;toastT=setTimeout(()=>t.hidden=true,8000);
}
const problem=e=>e?.message||'That did not save. Try again.';
let busy=false;
async function run(f){if(busy)return;busy=true;try{await f()}catch(e){if($('dlg').open&&$('err'))$('err').textContent=problem(e);else toast(problem(e))}finally{busy=false}}

/* ---------- forms ---------- */
const opts=(a,blank)=>(blank!==undefined?[['',blank]]:[]).concat(a);
const acctOpts=()=>live(S.accounts).map(a=>[a._id,a.name+' ('+uname(a.unit)+')']);
const catOpts=t=>live(S.cats).filter(c=>c.type===t).map(c=>[c._id,c.name]);
const unitOf=id=>byId('accounts',id)?.unit;
const need=(ok,msg)=>{if(!ok)throw Error(msg)};
const pos=(s,l)=>{const n=num(s);need(n>0,l+' must be a number above zero.');return n};
const costOf=s=>s?.trim()?pos(s,'What you paid'):null;
const dateOk=s=>need(/^\d{4}-\d\d-\d\d$/.test(s),'Choose a date.');
const F={
 tx:{title:v=>v._edit?'Edit entry':'Add entry',del:1,
  init:r=>r?{...r,catE:r.type==='expense'?r.cat:'',catI:r.type==='income'?r.cat:'',date:r.date}:{type:'expense',date:today(),acct:byId('accounts',recall('acct'))?._id||live(S.accounts).find(a=>a.unit==='EGP')?._id||live(S.accounts)[0]?._id},
  fields:()=>[
   {n:'type',l:'Type',o:[['expense','Spending'],['income','Income'],['transfer','Transfer or exchange'],['adjust','Correction (+ or −)']]},
   {n:'amount',l:'Amount',num:1,hint:v=>unitOf(v.acct)?uname(unitOf(v.acct)):''},
   {n:'acct',l:v=>v.type==='transfer'?'From account':'Account',o:acctOpts()},
   {n:'to',l:'To account',o:opts(acctOpts(),'Choose'),when:v=>v.type==='transfer'},
   {n:'toAmount',l:'Amount received',num:1,hint:v=>unitOf(v.to)?uname(unitOf(v.to)):'',when:v=>v.type==='transfer'&&v.to&&unitOf(v.to)!==unitOf(v.acct)},
   {n:'catE',l:'Category',o:opts(catOpts('expense'),'Uncategorised'),when:v=>v.type==='expense'},
   {n:'catI',l:'Category',o:opts(catOpts('income'),'Uncategorised'),when:v=>v.type==='income'},
   {n:'cost',l:'What you paid for each, in EGP (optional)',num:1,when:v=>v.type==='adjust'&&unitOf(v.acct)&&unitOf(v.acct)!=='EGP'},{n:'date',l:'Date',t:'date'},{n:'payee',l:'Paid to or received from'},{n:'note',l:'Note'}],
  save:async(v,id)=>{
   const amount=v.type==='adjust'?num(v.amount):pos(v.amount,'Amount');need(amount,'Enter an amount other than zero.');dateOk(v.date);need(byId('accounts',v.acct),'Choose an account.');
   const p={type:v.type,amount,acct:v.acct,date:v.date,cat:(v.type==='expense'?v.catE:v.type==='income'?v.catI:'')||null,payee:v.payee.trim(),note:v.note.trim(),to:null,toAmount:null,cost:v.type==='adjust'?costOf(v.cost):null};
   if(v.type==='transfer'){need(byId('accounts',v.to),'Choose the account that receives it.');need(v.to!==v.acct,'Choose two different accounts.');p.to=v.to;p.toAmount=unitOf(v.to)===unitOf(v.acct)?amount:pos(v.toAmount,'Amount received')}
   remember('acct',v.acct);return[await save(findCol('tx',id),id,p)]}},
 accounts:{title:v=>v._edit?'Edit account':'Add account',del:1,init:r=>r||{unit:'EGP',openDate:today(),opening:'0'},
  fields:v=>[{n:'name',l:'Name'},{n:'unit',l:'Held in',o:Object.entries(UNITS),off:v._edit},{n:'opening',l:'Opening balance (negative for a debt)',num:1},{n:'openDate',l:'Opening date',t:'date'},{n:'cost',l:'What you paid for each, in EGP (optional, shows your gain)',num:1,when:x=>x.unit!=='EGP'},{n:'note',l:'Note'}],
  save:async(v,id)=>{need(v.name.trim(),'Give the account a name.');const o=num(v.opening);need(!isNaN(o),'Opening balance must be a number.');dateOk(v.openDate);
   return[await save('accounts',id,{name:v.name.trim(),unit:v.unit,opening:o,openDate:v.openDate,cost:costOf(v.cost),note:v.note.trim()})]}},
 count:{title:v=>'Match '+v.name+' to its real balance',init:r=>({...r,acct:r._id,actual:'',note:''}),
  fields:v=>[{n:'actual',l:'Balance you counted or see at the bank',num:1,hint:()=>'App says '+qty(balance(byId('accounts',v.acct)),v.unit)},{n:'note',l:'Reason'}],
  save:async(v,id,init)=>{const n=num(v.actual);need(!isNaN(n),'Enter the real balance.');const diff=round(n-balance(byId('accounts',init.acct)));need(diff,'It already matches. Nothing to record.');
   return[await save(txCol(),id,{type:'adjust',amount:diff,acct:init.acct,date:today(),cat:null,payee:'Balance check',note:v.note.trim(),to:null,toAmount:null})]}},
 prices:{title:v=>v._edit?'Edit price':'Update price',del:1,init:r=>r?._edit===undefined&&r?.price?r:{unit:r?.unit||'EUR',date:today(),price:'',source:''},
  fields:v=>[{n:'unit',l:'Currency or metal',o:PRICED.map(u=>[u,UNITS[u]]),off:v._edit},{n:'price',l:'EGP for one unit (one gram for gold)',num:1},{n:'date',l:'Price date',t:'date'},{n:'source',l:'Where this price came from'}],
  save:async(v,id,init)=>{const n=pos(v.price,'Price');dateOk(v.date);const unit=v.unit||init.unit,out=[];
   // A price typed for today would be replaced by the next live one, so it switches that unit to your own price.
   if(!init._edit&&v.date===today())out.push(await save('rates',unit,{unit,mode:'manual',deleted:false}));
   out.push(await save('prices',id,{unit,price:n,date:v.date,source:v.source.trim(),at:byId('prices',id)?.at||stampFor(unit,v.date)}));return out}},
 cats:{title:v=>v._edit?'Edit category':'Add category',del:1,init:r=>r?{...r,limit:limitFor(r,today().slice(0,7))||''}:{type:'expense'},
  fields:v=>[{n:'name',l:'Name'},{n:'type',l:'Type',o:[['expense','Spending'],['income','Income']],off:v._edit},{n:'limit',l:'Monthly limit in EGP, from this month on',num:1,when:v=>v.type==='expense'}],
  save:async(v,id)=>{need(v.name.trim(),'Give the category a name.');const n=v.type==='expense'&&v.limit.trim()?num(v.limit):0;need(n>=0,'The limit must be a number.');
   const r=byId('cats',id),limits={...(r?.limits||{})},m=today().slice(0,7);if(n!==(r?limitFor(r,m):0))limits[m]=n;
   return[await save('cats',id,{name:v.name.trim(),type:v.type,limits})]}},
 recur:{title:v=>v._edit?'Edit repeating entry':'Add repeating entry',del:1,init:r=>r?{...r,catE:r.type==='expense'?r.cat:'',catI:r.type==='income'?r.cat:''}:{type:'expense',every:'month',next:today(),acct:live(S.accounts)[0]?._id},
  fields:()=>[{n:'name',l:'Name'},{n:'type',l:'Type',o:[['expense','Bill or spending'],['income','Income']]},{n:'amount',l:'Amount',num:1,hint:v=>unitOf(v.acct)?uname(unitOf(v.acct)):''},{n:'acct',l:'Account',o:acctOpts()},
   {n:'catE',l:'Category',o:opts(catOpts('expense'),'Uncategorised'),when:v=>v.type==='expense'},{n:'catI',l:'Category',o:opts(catOpts('income'),'Uncategorised'),when:v=>v.type==='income'},
   {n:'every',l:'Repeats',o:[['week','Every week'],['month','Every month'],['year','Every year']]},{n:'next',l:'Next due',t:'date'}],
  save:async(v,id)=>{need(v.name.trim(),'Give it a name.');const amount=pos(v.amount,'Amount');dateOk(v.next);need(byId('accounts',v.acct),'Choose an account.');const old=byId('recur',id);
   return[await save('recur',id,{name:v.name.trim(),type:v.type,amount,acct:v.acct,cat:(v.type==='expense'?v.catE:v.catI)||null,every:v.every,next:v.next,day:old?.next===v.next?old.day:Number(v.next.slice(8))})]}},
 rates:{title:v=>UNITS[v.unit]+' price',init:x=>({...x,deduct:String(x.deduct??prices.deduct(x.unit)),own:''}),
  fields:v=>[{n:'mode',l:'Use',o:[['live','The lowest price (cautious)'],...(v.unit==='G24'?[['edahab','What gold shops pay (eDahab)']]:['EUR','USD'].includes(v.unit)?[['bank','What Egyptian banks pay']]:[]),['manual','My own price']]},
   {n:'deduct',l:'Take off, in EGP',num:1,when:v=>v.mode!=='manual',hint:v=>{const n=num(v.deduct),q=isNaN(n)?null:prices.quote(v.unit,{mode:v.mode,deduct:n});return q?'gives '+nf(q.price)+' EGP':''}},
   {n:'own',l:'EGP for one unit (one gram for gold)',num:1,when:v=>v.mode==='manual'}],
  save:async(v,id,init)=>{const u=init.unit,own=v.mode==='manual'?pos(v.own,'Price'):0,deduct=num(v.deduct);need(deduct>=0,'The amount to take off must be zero or more.');
   if(v.mode!=='manual')need((prices.quote(u,{mode:v.mode,deduct})?.price??1)>0,'That takes off more than the price itself.');
   const out=[await save('rates',id,{unit:u,mode:v.mode,deduct,deleted:false})];
   if(own)out.push(await save('prices',uid(),{unit:u,price:own,date:today(),source:'My own price',at:stampFor(u,today())}));
   return out}},
 trade:{title:v=>v.sell?'Sell':'Buy',init:x=>x,
  fields:v=>[{n:'acct',l:v.sell?'What you sell':'Pay from',o:acctOpts()},{n:'to',l:v.sell?'Money goes to':'What you buy',o:acctOpts()},
   {n:'amount',l:v.sell?'How much you sell':'How much you pay',num:1,hint:v=>uname(unitOf(v.acct)||'EGP')+', you have '+nf(balance(byId('accounts',v.acct)),3)},
   {n:'toAmount',l:'What you really received (from the receipt)',num:1,hint:v=>uname(unitOf(v.to)||'EGP')},
   {n:'date',l:'Date',t:'date'},{n:'note',l:'Shop or note (optional)'}],
  preview:v=>{
   const a=byId('accounts',v.acct),b=byId('accounts',v.to),n=num(v.amount),got=num(v.toAmount);if(!a||!b)return'';
   if(a===b)return'Choose two different accounts.';if(!(n>0))return'Type an amount to see what you would get today. Nothing is saved until you press Save.';
   const out=[],est=estimate(a.unit,b.unit,n),left=balance(a)-n;
   if(est)out.push(`Today that is about <b>${esc(qty(est,b.unit))}</b> before shop charges.`);
   out.push(left<0?`<span class="bad">That is ${esc(qty(-left,a.unit))} more than you have.</span>`:`You would have ${esc(qty(left,a.unit))} left.`);
   if(got>0){const p=n*(price(a.unit,v.date||today())??0)/got;
    if(b.unit!=='EGP'){const now=price(b.unit,today());out.push(`You paid <b>${nf(p)} EGP</b> for each ${isGold(b.unit)?'gram':b.unit}. You start to gain when the price here passes that${now?`; it is ${nf(now)} now`:''}.`)}
    else out.push(`You got <b>${nf(got/n)} EGP</b> for each ${isGold(a.unit)?'gram':a.unit}.`);
    if(est&&(got>est*1.5||got<est/1.5))out.push('<span class="bad">This is far from today’s price. Check both numbers.</span>')}
   return out.join('<br>')},
  save:async(v,id,init)=>{dateOk(v.date);const a=byId('accounts',v.acct),b=byId('accounts',v.to);need(a&&b&&a!==b,'Choose two different accounts.');
   const amount=pos(v.amount,'The amount'),toAmount=pos(v.toAmount,'What you received');
   const out=[await save(findCol('tx',id),id,{type:'transfer',amount,acct:a._id,date:v.date,cat:null,payee:(a.unit==='EGP'?'Bought ':'Sold ')+(a.unit==='EGP'?b:a).name,note:v.note.trim(),to:b._id,toAmount,cost:null})];
   if(init.move)out.push(await save('moves',init.move,{done:v.date},'Made'));return out}},
 moves:{title:v=>v._edit?'Edit planned move':'Plan a move',del:1,init:x=>x||{},
  fields:v=>[{n:'acct',l:'From',o:opts(acctOpts(),'Choose')},{n:'to',l:'To',o:opts(acctOpts(),'Choose')},{n:'amount',l:'Amount to move',num:1,hint:v=>unitOf(v.acct)?uname(unitOf(v.acct)):''},{n:'by',l:'By date (optional)',t:'date'},
   {n:'want',l:v=>(unitOf(v.acct)==='EGP'?'Buy when one costs this or less':'Sell when one is worth this or more')+', EGP (optional)',num:1}],
  save:async(v,id)=>{need(byId('accounts',v.acct)&&byId('accounts',v.to),'Choose both accounts.');need(v.acct!==v.to,'Choose two different accounts.');
   return[await save('moves',id,{acct:v.acct,to:v.to,amount:pos(v.amount,'Amount'),by:v.by||null,want:v.want.trim()?pos(v.want,'Price'):null})]}},
 plan:{title:()=>'How you want your money divided',init:x=>x||{},
  fields:()=>[{n:'gold',l:'Gold, %',num:1},{n:'fx',l:'Foreign currency, %',num:1},{n:'cash',l:'Egyptian pounds, %',num:1},{n:'months',l:'Months of spending to keep in cash (optional)',num:1}],
  save:async(v,id)=>{const n=k=>v[k].trim()?num(v[k]):null,g=['gold','fx','cash'].map(n),m=n('months');need(m===null||m>=0,'Months must be a number.');
   if(g.some(x=>x!==null))need(g.every(x=>x===null||x>=0)&&round(g.reduce((s,x)=>s+(x||0),0),2)===100,'The three shares must add up to 100.');
   return[await save('plan','main',{gold:g[0],fx:g[1],cash:g[2],months:m})]}},
 newkey:{title:()=>'Paste a new GitHub key',init:()=>({}),fields:()=>[{n:'key',l:'GitHub key',t:'password'}],save:async v=>{await store.newToken(v.key);toast('New key saved on this device');return[]}},
 goals:{title:v=>v._edit?'Edit goal':'Add goal',del:1,init:r=>r||{acct:''},
  fields:()=>[{n:'name',l:'Name'},{n:'target',l:'Target in EGP',num:1},{n:'acct',l:'Measured by',o:opts(acctOpts(),'Total net worth')},{n:'by',l:'Target date (optional)',t:'date'}],
  save:async(v,id)=>{need(v.name.trim(),'Give the goal a name.');return[await save('goals',id,{name:v.name.trim(),target:pos(v.target,'Target'),acct:v.acct||null,by:v.by||null})]}}
};
let form=null; // {kind,id,edit,init,rec}
const recall=k=>{try{return localStorage.getItem('bt-'+k)}catch{return null}};
const remember=(k,v)=>{try{localStorage.setItem('bt-'+k,v)}catch{}};
const label=(f,v)=>typeof f.l==='function'?f.l(v):f.l;
function openForm(kind,rec){
  const d=F[kind],edit=!!rec&&!['count','trade'].includes(kind)&&!(kind==='prices'&&!rec.price);
  const init=JSON.parse(JSON.stringify(d.init(rec)||{}));if(edit)init._edit=true;
  form={kind,id:edit?rec._id:uid(),edit,init,rec:edit?structuredClone(rec):null};
  $('form').innerHTML=`<h2 id="dlg-t">${esc(d.title(init))}</h2>`+d.fields(init).map(f=>{const x=init[f.n]??'',a=`id="i-${f.n}" name="${f.n}" ${f.off?'disabled':''}`;
    return`<label data-f="${f.n}"><span class="lab"></span>${f.o?`<select ${a}>${f.o.map(([k,l])=>`<option value="${esc(k)}" ${k===x?'selected':''}>${esc(l)}</option>`).join('')}</select>`:`<input ${a} type="${f.t||'text'}" ${f.num?'inputmode="decimal" autocomplete="off"':''} value="${esc(x)}">`}</label>${d.preview&&f.n==='toAmount'?'<p id="pre" class="pre" role="status"></p>':''}`}).join('')
    +`<p id="err" role="alert"></p><div class="row"><button class="go" type="submit">Save</button><button type="button" data-act="close">Cancel</button>${edit&&d.del?'<button type="button" class="link bad" data-act="del">Delete</button>':''}</div>`;
  sync();if(!$('dlg').open)$('dlg').showModal();
}
const vals=()=>{const v={};for(const e of $('form').elements)if(e.name)v[e.name]=e.value;return v};
function sync(){const d=F[form.kind],v={...form.init,...vals()};for(const f of d.fields(v)){const l=$('form').querySelector(`[data-f=${f.n}]`);l.hidden=!!f.when&&!f.when(v);const h=f.hint?.(v);l.querySelector('.lab').textContent=label(f,v)+(h?' ('+h+')':'')}if(d.preview)$('pre').innerHTML=d.preview(v)}
$('form').addEventListener('input',()=>{if(form)sync()});
$('form').addEventListener('submit',e=>{e.preventDefault();if(!form)return;
  run(async()=>{$('err').textContent='';const f=form,r=(await F[f.kind].save(vals(),f.id,f.init)).filter(Boolean);close();if(r.length)toast(f.edit?'Saved':'Added',r)})});
function close(){form=null;$('dlg').close()}
$('dlg').addEventListener('close',()=>{form=null});

/* ---------- restoring a backup ---------- */
async function loadFile(f){
  need(ready,'Still syncing. Try again in a moment.');need(f.size<2e7,'That file is too large.');
  let j;try{j=JSON.parse(await f.text())}catch{throw Error('That file is not a Budget Tracker backup.')}
  need(j?.app==='budget-tracer'&&j.records&&typeof j.records==='object','That file is not a Budget Tracker backup.');
  let n=0;toast('Importing…');
  for(const[c,rs]of Object.entries(j.records)){
    if(!LISTS.includes(c)&&!/^tx20\d\d$/.test(c)||!Array.isArray(rs)||!rs.length)continue;
    let k=0;
    await store.write(c,recs=>{k=0;for(const x of rs){const{_id,...body}=x||{};if(!/^[\w-]{1,80}$/.test(_id)||Object.hasOwn(recs,_id))continue;recs[_id]={...body,log:Array.isArray(body.log)?body.log:[]};k++}return k>0});
    n+=k;
  }
  toast(n?n+' records imported':'Everything in that file is already here');
}

/* ---------- gains ---------- */
// Average cost of what each account holds. Parts whose cost was never typed stay "unknown" instead of being guessed.
function gains(){
  const g={},of=id=>g[id]||={q:0,known:0,cost:0,sold:0};
  const add=(id,n,cost)=>{const x=of(id);x.q+=n;if(cost!=null){x.known+=n;x.cost+=cost}};
  const take=(id,n)=>{const x=of(id),f=x.q>0?Math.min(1,n/x.q):0,k=x.known*f,c=x.cost*f;x.q-=n;x.known-=k;x.cost-=c;return{k,c}};
  for(const a of live(S.accounts))if(a.unit!=='EGP')add(a._id,a.opening,a.cost!=null?a.cost*a.opening:null);
  for(const t of oldest(txs())){
    const u=unitOf(t.acct),v=unitOf(t.to);if(!u||t.type==='transfer'&&!v)continue;
    if(t.type==='transfer'){
      const out=u!=='EGP'?take(t.acct,t.amount):null,worth=v==='EGP'?t.toAmount:t.amount*(price(u,t.date)??0);
      if(u===v){if(u!=='EGP'){const x=of(t.to);x.q+=t.toAmount;x.known+=out.k;x.cost+=out.c}continue}
      if(out)of(t.acct).sold+=worth*out.k/t.amount-out.c;
      if(v!=='EGP')add(t.to,t.toAmount,worth||null);
    }else if(u!=='EGP'){
      const n=t.type==='expense'?-t.amount:t.amount;
      if(n<0)take(t.acct,-n);else add(t.acct,n,t.cost!=null?t.cost*n:t.type==='income'?n*(price(u,t.date)??0)||null:null);
    }
  }
  return g;
}
const oldest=a=>[...a].sort((x,y)=>(x.date+(x.log?.[0]?.t||'')).localeCompare(y.date+(y.log?.[0]?.t||'')));
const estimate=(u,v,n)=>{const p=price(u,today()),b=buyPrice(v);return p&&b?n*p/b:null};
const signed=n=>(n>0?'+':n<0?'−':'')+egp(Math.abs(n));
const pct=(n,d)=>d>0?' ('+(n<0?'−':'+')+nf(Math.abs(n/d*100),1)+'%)':'';

/* ---------- views ---------- */
const btn=(act,txt,id,cls='')=>`<button class="${cls}" data-act="${act}" ${id?`data-id="${esc(id)}"`:''}>${txt}</button>`;
const filePick=t=>`<label class="file">${t}<input type="file" class="pick" accept=".json,application/json"></label>`;
function chart(cols){ // cols: [label, [[class,value]...], total]
  const max=Math.max(1,...cols.map(c=>c[2]));
  return`<div class="chart ${cols.length>6?'many':''}">${cols.map(([l,p,t])=>`<div><b>${compact(t)}</b>${p.map(([k,v])=>`<i class="${k}" style="height:${Math.max(0,v)/max*78}%"></i>`).join('')}<span class="soft">${l}</span></div>`).join('')}</div>`}
function txRow(t){
  const u=unitOf(t.acct)||'EGP',sign=t.type==='expense'?-1:1;
  const name=t.payee||(t.type==='transfer'?'Transfer':t.type==='adjust'?'Correction':cname(t.cat));
  let sub=showD(t.date)+' · '+aname(t.acct)+(t.type==='transfer'?' to '+aname(t.to):t.type==='adjust'?'':' · '+cname(t.cat))+(t.note?' · '+t.note:'');
  let amt=t.type==='transfer'?qty(t.amount,u)+(unitOf(t.to)!==u?' → '+qty(t.toAmount,unitOf(t.to)||'EGP'):''):(sign*t.amount>0?'+':'')+qty(sign*t.amount,u);
  return`<li><div class="main">${esc(name)}<div class="small">${esc(sub)}</div></div><div class="amt">${esc(amt)}</div>${btn('edit-tx','Edit',t._id,'link')}</li>`}
const newest=a=>[...a].sort((x,y)=>(y.date+(y.log?.[0]?.t||'')).localeCompare(x.date+(x.log?.[0]?.t||'')));
function dueList(){const h=ymd(new Date(Date.now()+7*864e5));return live(S.recur).filter(r=>r.next<=h).sort((a,b)=>a.next.localeCompare(b.next))}
const dueRow=r=>`<li class="wrapm"><div class="main">${esc(r.name)}<div class="small ${r.next<today()?'bad':''}">${r.next<today()?'Overdue since ':'Due '}${showD(r.next)}</div></div><div class="amt">${esc(qty(r.amount,unitOf(r.acct)||'EGP'))}</div><div class="row">${btn('post','Record',r._id)}${btn('skip','Skip',r._id,'link')}</div></li>`;
const tm=x=>x?new Date(x).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'never';
function livePanel(){
  const held=live(S.accounts).filter(a=>a.unit!=='EGP').map(a=>isGold(a.unit)?'G24':a.unit),s=prices.status();
  return`<div class="head"><h2>Prices now</h2>${btn('refresh','Refresh')}</div><p class="soft">World gold, euro and dollar prices are read each minute while the app is open. Egyptian bank and gold shop prices were last collected ${s.published?tm(s.published):'never'}.${prices.jobPage?` <a href="${esc(prices.jobPage)}" target="_blank" rel="noopener">Collect them now</a>: press Run workflow there, and they arrive in about 5 minutes.`:''}</p><ul class="list" style="margin-top:12px">${[...new Set(['G24','EUR','USD',...held])].map(u=>{const x=rule(u),q=prices.quote(u,x),p=price(u,today());
   return`<li class="wrapm"><div class="main">${esc(UNITS[u])}<div class="small">${x.mode==='manual'?'Your own price.':q?(q.wide?'':esc(q.source)+(q.cut?', minus '+nf(q.cut)+' EGP':'')+'. Price from '+tm(q.time)+'.'):'No source answered, so the last saved price is used.'}${q?' '+q.all.map(z=>({edahab:'Gold shops pay ',bank:'Banks pay ',world:'World '})[z.k]+nf(z.p)).join(', ')+'.':''}</div>${q?.wide?'<div class="small bad">The sources differ by more than 5%, so check this price.</div>':''}</div><div class="amt">${p===null?'No price':nf(p)+' EGP'}</div><div class="row">${btn('rate','Change',u)}</div></li>`}).join('')}</ul>`}
let trendRows=[];
// One line per chart: each price has its own scale, so they are never drawn on top of each other.
function trendCharts(){
  const t=prices.trend();trendRows=t?.rows||[];if(trendRows.length<2)return'';
  return`<div class="head"><h2>World prices, last 12 months</h2></div><div class="cols3">${[['Gold 24K, a gram',1,'gold',0],['Euro',2,'fx',2],['US dollar',3,'cash',2]].map(([l,i,c,d])=>{
    const a=trendRows.map(r=>r[i]),lo=Math.min(...a),hi=Math.max(...a),span=hi-lo||1,y=v=>95-(v-lo)/span*90;
    return`<figure class="line" data-i="${i}" data-d="${d}" tabindex="0" role="img" aria-label="${l}: from ${nf(a[0],d)} to ${nf(a.at(-1),d)} EGP, lowest ${nf(lo,d)}, highest ${nf(hi,d)}"><figcaption>${l}<b class="now">${nf(a.at(-1),d)} EGP</b></figcaption><div class="plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline class="s-${c}" points="${a.map((v,k)=>(k/(a.length-1)*100).toFixed(2)+','+y(v).toFixed(2)).join(' ')}"/></svg><i class="hair" hidden></i></div><div class="ends"><span>${showD(trendRows[0][0])}</span><span>low ${nf(lo,d)}, high ${nf(hi,d)}</span><span>${showM(trendRows.at(-1)[0].slice(0,7))}</span></div></figure>`}).join('')}</div>`}
function hover(fig,f){
  const n=trendRows.length-1,k=Math.max(0,Math.min(n,Math.round(f*n))),r=trendRows[k];if(!r)return;fig.dataset.k=k;
  const h=fig.querySelector('.hair');h.hidden=false;h.style.left=k/n*100+'%';
  fig.querySelector('.now').textContent=nf(r[fig.dataset.i],+fig.dataset.d)+' EGP on '+showD(r[0]);
}
const unhover=fig=>{fig.querySelector('.hair').hidden=true;delete fig.dataset.k;fig.querySelector('.now').textContent=nf(trendRows.at(-1)[fig.dataset.i],+fig.dataset.d)+' EGP'};
document.addEventListener('pointermove',e=>{const p=e.target.closest?.('.plot');document.querySelectorAll('.line[data-k]').forEach(f=>f!==p?.parentNode&&f!==document.activeElement&&unhover(f));if(p){const b=p.getBoundingClientRect();hover(p.parentNode,(e.clientX-b.left)/b.width)}});
document.addEventListener('keydown',e=>{const f=e.target.closest?.('.line'),s={ArrowLeft:-1,ArrowRight:1}[e.key];if(f&&s){e.preventDefault();const n=trendRows.length-1;hover(f,(+(f.dataset.k??n)+s)/n)}});
document.addEventListener('focusout',e=>{const f=e.target.closest?.('.line');if(f?.dataset.k)unhover(f)});
function devicePanel(){
  const i=store.info(),soon=i.expires&&(parseD(i.expires)-parseD(today()))/864e5<21;
  return`<div class="head"><h2>Your devices</h2></div><p>Saved, encrypted, in <b>${esc(i.repo)}</b> on GitHub.${i.expires?` <span class="${soon?'bad':''}">The key on this device ends on ${showD(i.expires)}.</span>`:''}</p>
  <p class="soft" style="margin-top:6px">To add your iPhone, copy the setup code, send it to yourself, and paste it in the app there. It only opens with your passcode.</p>
  <div class="row" style="margin-top:12px">${btn('setup','Copy setup code')}${btn('newkey','Replace GitHub key')}${btn('lock','Lock now')}${btn('forget','Remove from this device','','link bad')}</div>`}
const V={
 start(){return`<div class="intro"><h2>Add what you own</h2><p class="soft">Import the file made from your Excel sheet, or add accounts one by one: cash, a bank account, euros, gold.</p><div class="row" style="margin-top:22px">${filePick('Import a file')}${btn('accounts','Add an account by hand')}</div></div>`},
 overview(){
  const w=worth(),eg=egyptWorth(),m=today().slice(0,7),sp=monthSum(m,'expense'),inc=monthSum(m,'income');
  const parts=[['gold','Gold'],['fx','Foreign currency'],['cash','Egyptian pounds']].filter(([k])=>w[k]>0),gross=parts.reduce((s,[k])=>s+w[k],0);
  const caps=live(S.cats).filter(c=>c.type==='expense'&&limitFor(c,m)>0),cap=caps.reduce((s,c)=>s+limitFor(c,m),0),used=caps.reduce((s,c)=>s+(sp.by[c._id]||0),0);
  const days=Number(monthEnd(m).slice(8))-Number(today().slice(8))+1;
  const notes=[];
  w.missing.forEach(u=>notes.push([`${UNITS[u]} has no price, so it is left out of these totals.`,'price','Add price',isGold(u)?'G24':u]));
  [...new Set(live(S.accounts).filter(a=>a.unit!=='EGP').map(a=>isGold(a.unit)?'G24':a.unit))].forEach(u=>{const p=priceRec(u,today());if(p&&!liveQuote(u)&&(parseD(today())-parseD(p.date))/864e5>7)notes.push([`${UNITS[u]} price is from ${showD(p.date)}.`,'price','Update',u])});
  caps.filter(c=>(sp.by[c._id]||0)>limitFor(c,m)).forEach(c=>notes.push([`${c.name} is ${egp(sp.by[c._id]-limitFor(c,m))} over its limit.`]));
  const s=prices.status();if(s.published&&Date.now()-new Date(s.published)>36e5*6)notes.push([`Egyptian bank and gold shop prices were last collected ${tm(s.published)}. The price job on GitHub may have stopped.`]);
  live(S.moves).filter(x=>!x.done).forEach(x=>{const k=moveState(x);if(k.ready&&(x.want||x.by))notes.push([k.name+': '+k.text,'domove','Do it',x._id])});
  const first=live(S.accounts).map(a=>a.openDate).sort()[0]?.slice(0,7)||m,ms=[];for(let i=11;i>=0;i--){const k=addMonth(m,-i);if(k>=first)ms.push(k)}
  const due=dueList(),cats=Object.entries(sp.by).sort((a,b)=>b[1]-a[1]);
  return`<p class="soft">Net worth</p><p class="big worth">${egp(w.total)}</p>${eg?`<p class="soft egypt">Cautious on purpose. At what Egyptian gold shops and banks pay: <b>${egp(eg.total)}</b>, with prices from ${tm(eg.time)}.</p>`:''}
  <div class="quick">${btn('tx','Expense','expense')}${btn('tx','Income','income')}${btn('buy','Buy')}${btn('sell','Sell')}</div>
  <div class="field">${parts.map(([k,l])=>`<div class="cell ${k}" style="flex:${w[k]/gross} 1 0"><span>${l}</span><div><div class="big">${nf(w[k],0)}</div>${nf(w[k]/gross*100,1)}%</div></div>`).join('')}</div>
  ${notes.map(([t,a,b,id])=>`<div class="note"><span>${esc(t)}</span>${a?btn(a,b,id):''}</div>`).join('')}
  <div class="three"><div><p class="soft">Without gold</p><p class="big">${egp(w.fx+w.cash)}</p></div><div><p class="soft">Kept this month</p><p class="big">${signed(inc.total-sp.total)}</p></div><div><p class="soft">Left within limits, per day</p><p class="big">${cap?egp(Math.max(0,cap-used)/days):'No limits set'}</p></div></div>
  <div class="cols"><div><div class="head"><h2>Spent this month: ${egp(sp.total)}</h2></div><p class="soft">Income ${egp(inc.total)}, so ${inc.total>=sp.total?egp(inc.total-sp.total)+' kept':egp(sp.total-inc.total)+' more out than in'}.</p>
  ${cats.length?`<ul class="list" style="margin-top:12px">${cats.map(([id,v])=>`<li><div class="main">${esc(cname(id))}<div class="bar"><i style="width:${v/cats[0][1]*100}%"></i></div></div><div class="amt">${egp(v)}</div></li>`).join('')}</ul>`:'<p style="margin-top:12px">No spending recorded yet this month.</p>'}</div>
  <div><div class="head"><h2>Due in the next 7 days</h2></div>${due.length?`<ul class="list">${due.map(dueRow).join('')}</ul>`:'<p>Nothing due.</p>'}
  <div class="head"><h2>Latest entries</h2></div><ul class="list">${newest(txs()).slice(0,5).map(txRow).join('')||'<li>No entries yet.</li>'}</ul></div>
  <div><div class="head"><h2>Net worth by month</h2></div>${chart(ms.map(k=>{const e=k===m?today():monthEnd(k),x=worth(e);return[showM(k),[['gold',x.gold],['fx',x.fx],['cash',x.cash]],x.total]}))}</div>
  <div><div class="head"><h2>Spending by month</h2></div>${chart([5,4,3,2,1,0].map(i=>{const k=addMonth(m,-i),t=monthSum(k,'expense').total;return[showM(k),[['fx',t]],t]}))}</div></div>`},
 invest(){
  const g=gains(),as=live(S.accounts).filter(a=>a.unit!=='EGP'),tr=newest(txs()).filter(t=>t.type==='transfer'&&unitOf(t.acct)!==unitOf(t.to)),buys=tr.filter(t=>unitOf(t.to)!=='EGP'),sells=tr.filter(t=>unitOf(t.to)==='EGP');
  return`<div class="head"><h2>Invest</h2><div class="row"><button class="go" data-act="buy">Buy</button>${btn('sell','Sell')}</div></div><p class="soft">Press Buy to see what your money gets today. It is recorded only when you press Save.</p>
  <div class="head"><h2>What you hold</h2></div><ul class="list">${as.map(a=>{const x=g[a._id]||{},p=price(a.unit,today())??0,avg=x.known>1e-6?x.cost/x.known:null,gain=avg===null?null:x.known*p-x.cost,part=avg!==null&&x.known<x.q-1e-6;
   return`<li><div class="main">${esc(a.name)}<div class="small">${esc(qty(balance(a),a.unit))}, now ${nf(p)} EGP each. ${avg===null?'What you paid is not recorded, so no gain is shown.':'You paid '+nf(avg)+' on average'+(part?' for '+esc(qty(x.known,a.unit))+' of it':'')+'.'}${Math.abs(x.sold||0)>=1?' Sales so far: '+signed(x.sold)+'.':''}</div></div><div class="amt">${egp(balance(a)*p)}${gain===null?'':`<div class="small ${gain<0?'bad':'up'}">${signed(gain)}${pct(gain,x.cost)}</div>`}</div>${btn('edit-accounts','Edit',a._id,'link')}</li>`}).join('')||'<li>Add a gold or currency account first.</li>'}</ul>
  <div class="head"><h2>Purchases</h2></div><ul class="list">${buys.map(t=>{const u=unitOf(t.to),paid=t.amount*(price(unitOf(t.acct),t.date)??0),now=t.toAmount*(price(u,today())??0),d=now-paid;
   return`<li><div class="main">${esc(qty(t.toAmount,u))} for ${esc(qty(t.amount,unitOf(t.acct)))}<div class="small">${showD(t.date)}. Paid ${nf(paid/t.toAmount)} EGP each, now ${nf(now/t.toAmount)}.${t.note?' '+esc(t.note):''}</div></div><div class="amt">${egp(now)}<div class="small ${d<0?'bad':'up'}">${signed(d)}${pct(d,paid)}</div></div>${btn('edit-tx','Edit',t._id,'link')}</li>`}).join('')||'<li>No purchases yet.</li>'}</ul>
  ${buys.length?'<p class="soft" style="margin-top:8px">A new purchase usually starts with a small loss: you pay the shop’s higher price and charges, while the app uses the cautious lower one.</p>':''}
  ${sells.length?`<div class="head"><h2>Sales</h2></div><ul class="list">${sells.map(t=>`<li><div class="main">${esc(qty(t.amount,unitOf(t.acct)))}<div class="small">${showD(t.date)}. Sold at ${nf(t.toAmount/t.amount)} EGP each.${t.note?' '+esc(t.note):''}</div></div><div class="amt">${egp(t.toAmount)}</div>${btn('edit-tx','Edit',t._id,'link')}</li>`).join('')}</ul>`:''}
  ${trendCharts()}`},
 plan(){
  const m=today().slice(0,7),sp=monthSum(m,'expense'),cs=live(S.cats).sort((a,b)=>a.type.localeCompare(b.type)||a.name.localeCompare(b.name));
  return`<div class="head"><h2>Monthly limits</h2><div class="row">${cs.length?'':btn('starter','Add common categories')}${btn('cats','Add category')}</div></div>
  <ul class="list">${cs.map(c=>{const l=limitFor(c,m),u=sp.by[c._id]||0;return`<li><div class="main">${esc(c.name)}${c.type==='income'?' <span class="small">Income</span>':l?`<div class="bar"><i class="${u>l?'over':''}" style="width:${Math.min(100,u/l*100)}%"></i></div><div class="small ${u>l?'bad':''}">${egp(u)} of ${egp(l)}${u>l?', over by '+egp(u-l):', '+egp(l-u)+' left'}</div>`:`<div class="small">${egp(u)} spent, no limit</div>`}</div>${btn('edit-cats','Edit',c._id,'link')}</li>`}).join('')||'<li>No categories yet.</li>'}</ul>
  <div class="cols"><div><div class="head"><h2>Bills and repeating income</h2>${btn('recur','Add')}</div><ul class="list">${live(S.recur).sort((a,b)=>a.next.localeCompare(b.next)).map(r=>`<li><div class="main">${esc(r.name)}<div class="small">Every ${esc(r.every)}, next ${showD(r.next)}</div></div><div class="amt">${esc(qty(r.amount,unitOf(r.acct)||'EGP'))}</div>${btn('edit-recur','Edit',r._id,'link')}</li>`).join('')||'<li>Nothing repeating yet.</li>'}</ul></div>
  <div><div class="head"><h2>Goals</h2>${btn('goals','Add')}</div><ul class="list">${live(S.goals).map(g=>{const a=g.acct&&byId('accounts',g.acct),h=a?balance(a)*(price(a.unit,today())??0):worth().total,left=g.target-h;let s=egp(h)+' of '+egp(g.target);if(left<=0)s+=', reached';else if(g.by){const n=(parseD(g.by)-parseD(today()))/2629800000;s+=n>0?', '+egp(left/Math.max(1,n))+' a month until '+showD(g.by):', target date passed'}
   return`<li><div class="main">${esc(g.name)}<div class="bar"><i style="width:${Math.max(0,Math.min(100,h/g.target*100))}%"></i></div><div class="small">${esc(s)}</div></div>${btn('edit-goals','Edit',g._id,'link')}</li>`}).join('')||'<li>No goals yet.</li>'}</ul></div>
  <div><div class="head"><h2>Planned moves</h2>${btn('moves','Add')}</div><ul class="list">${live(S.moves).sort((a,b)=>(a.done?1:0)-(b.done?1:0)).map(x=>{const k=moveState(x);return`<li class="wrapm"><div class="main">${esc(k.name)}<div class="small ${k.bad?'bad':''}">${esc(k.text)}</div></div><div class="row">${x.done?'':btn('domove','Do it',x._id)}${btn('edit-moves','Edit',x._id,'link')}</div></li>`}).join('')||'<li>Nothing planned. For example: sell euros for cash when the price is right.</li>'}</ul></div>
  <div><div class="head"><h2>How your money is divided</h2>${btn('shares',shares()?'Change':'Set')}</div>${shareList()}</div></div>`},
 accounts(){
  return`<div class="head"><h2>Accounts</h2>${btn('accounts','Add account')}</div><ul class="list">${live(S.accounts).map(a=>{const b=balance(a),p=price(a.unit,today());return`<li class="wrapm"><div class="main">${esc(a.name)}<div class="small">${esc(qty(b,a.unit))}${a.unit!=='EGP'&&p!==null?' at '+nf(p,3)+' EGP':''}${a.note?' · '+esc(a.note):''}</div></div><div class="amt">${p===null?'No price':egp(b*p)}</div><div class="row">${btn('count','Match balance',a._id)}${btn('edit-accounts','Edit',a._id,'link')}</div></li>`}).join('')||'<li>No accounts yet.</li>'}</ul>
  ${livePanel()}<div class="head"><h2>Price history</h2>${btn('price','Add a price')}</div><p class="soft">Past months keep the price that applied then.</p><ul class="list" style="margin-top:12px">${live(S.prices).sort((a,b)=>(b.date+b.at).localeCompare(a.date+a.at)).slice(0,12).map(p=>`<li><div class="main">${esc(UNITS[p.unit]||p.unit)}<div class="small">${showD(p.date)}${p.source?', '+esc(p.source):''}</div></div><div class="amt">${nf(p.price)} EGP</div>${p.auto?'':btn('edit-prices','Edit',p._id,'link')}</li>`).join('')||'<li>No prices saved yet.</li>'}</ul>
  ${devicePanel()}<div class="head"><h2>Backup</h2><div class="row"><button data-act="backup">Download backup</button>${filePick('Import a file')}</div></div><p class="soft">A backup is not encrypted, so keep it somewhere private. Importing adds missing records and never overwrites newer ones.</p>`}
};
const shares=()=>live(S.plan).find(x=>x._id==='main');
function moveState(x){
  const a=byId('accounts',x.acct),b=byId('accounts',x.to);if(!a||!b)return{name:'Planned move',text:'An account is missing.',bad:true};
  const name=qty(x.amount,a.unit)+' from '+a.name+' to '+b.name;if(x.done)return{name,text:'Done on '+showD(x.done)};
  if(balance(a)<x.amount)return{name,text:'You have only '+qty(balance(a),a.unit)+'.',bad:true};
  const est=estimate(a.unit,b.unit,x.amount),buy=a.unit==='EGP',p=buy?buyPrice(b.unit):price(a.unit,today()),wait=x.want&&!(buy?p<=x.want:p>=x.want);
  let text=est?'You would get about '+qty(est,b.unit)+' now.':'';
  if(x.want)text+=wait?` Waiting for ${nf(x.want)} EGP; it is ${nf(p)}.`:` Your price of ${nf(x.want)} EGP is reached.`;
  const lateBy=x.by&&x.by<today();if(x.by)text+=(lateBy?' It was due ':' Due ')+showD(x.by)+'.';
  return{name,text:text.trim(),ready:x.want?!wait:x.by&&x.by<=today(),bad:lateBy};
}
function shareList(){
  const s=shares(),w=worth();if(!s)return'<p>Choose the share you want in gold, foreign currency and pounds. The app then shows what is above or below it.</p>';
  const rows=[['gold','Gold'],['fx','Foreign currency'],['cash','Egyptian pounds']].filter(()=>s.gold!==null||s.fx!==null||s.cash!==null).map(([k,l])=>({k,l,have:w.total>0?w[k]/w.total*100:0,want:s[k]||0}));
  const low=[...rows].sort((a,b)=>a.have-a.want-(b.have-b.want))[0];
  const now=today().slice(0,7),spent=[1,2,3].map(i=>monthSum(addMonth(now,-i),'expense').total).filter(Boolean),avg=spent.reduce((a,b)=>a+b,0)/spent.length;
  return`<ul class="list">${rows.map(x=>{const d=x.have-x.want;return`<li><div class="main">${x.l}<div class="small">${nf(x.have,1)}% now, you want ${nf(x.want,1)}%</div></div><div class="amt">${Math.abs(d)<=5?'On target':egp(Math.abs(d)/100*w.total)+(d>0?' above':' short')}</div></li>`}).join('')}</ul>
  ${low&&low.have-low.want<-5?`<p style="margin-top:8px">Putting new savings into <b>${low.l.toLowerCase()}</b> closes the gap without selling anything.</p>`:''}
  ${s.months?`<p style="margin-top:8px">${spent.length?`Safety money: your pounds cover <b>${nf(w.cash/avg,1)} months</b> of spending. You want ${nf(s.months,1)}, which is ${egp(s.months*avg)}.`:'Safety money: this needs at least one full month of recorded spending.'}</p>`:''}`;
}
const LAB={deduct:'Taken off',cost:'Paid for each',want:'Price to wait for',done:'Done on',gold:'Gold %',fx:'Currency %',cash:'Pounds %',months:'Safety months',mode:'Price used',type:'Type',amount:'Amount',acct:'Account',to:'To account',toAmount:'Amount received',cat:'Category',date:'Date',payee:'Payee',note:'Note',name:'Name',unit:'Unit',opening:'Opening balance',openDate:'Opening date',price:'Price',source:'Source',limits:'Limits',every:'Repeats',next:'Next due',target:'Target',by:'Target date',deleted:'Deleted'};
function fval(k,v){if(v===null||v==='')return'empty';if(k==='acct'||k==='to')return aname(v);if(k==='cat')return cname(v);if(k==='limits')return Object.entries(v).map(([m,n])=>m+': '+nf(n)).join(', ')||'none';if(k==='deleted')return v?'yes':'no';if(typeof v==='number')return nf(v,4);return/date|next|by|done/i.test(k)?showD(v):String(v)}
function traces(){
  const out=[],add=(kind,col,r)=>(r.log||[]).forEach((e,i)=>out.push({kind,col,r,e,i}));
  LISTS.forEach(k=>S[k].forEach(r=>add(k,k,r)));Object.entries(txParts).forEach(([c,a])=>a.forEach(r=>add('tx',c,r)));
  return out.sort((a,b)=>b.e.t.localeCompare(a.e.t));
}
const rname=(k,r)=>k==='tx'?(r.payee||{expense:'Spending',income:'Income',transfer:'Transfer',adjust:'Correction'}[r.type])+' '+qty(r.amount,unitOf(r.acct)||'EGP'):k==='prices'||k==='rates'?UNITS[r.unit]+' price':k==='moves'?'planned move':k==='plan'?'division of money':r.name;
function drawActivity(){
  const q=$('f-q').value.trim().toLowerCase(),ty=$('f-type').value,ac=$('f-acct').value,mo=$('f-month').value,ca=$('f-cat').value;
  const a=newest(txs()).filter(t=>(!ty||t.type===ty)&&(!ac||t.acct===ac||t.to===ac)&&(!ca||t.cat===ca)&&(!mo||t.date.startsWith(mo))&&(!q||[t.payee,t.note,cname(t.cat),aname(t.acct)].join(' ').toLowerCase().includes(q)));
  const sum=k=>a.filter(t=>t.type===k).reduce((s,t)=>s+inEgp(t),0),out=sum('expense'),inn=sum('income');
  $('activity').innerHTML=`<p style="margin-bottom:8px">${a.length} ${a.length===1?'entry':'entries'}${out?`, <b>${egp(out)} spent</b>`:''}${inn?`, ${egp(inn)} received`:''}</p><ul class="list">${a.slice(0,moreA).map(txRow).join('')}</ul>${a.length>moreA?btn('moreA','Show more'):''}`;
}
let shownT=[];
function drawTrace(){
  const q=$('t-q').value.trim().toLowerCase(),k=$('t-kind').value;
  const a=traces().map(x=>({...x,name:rname(x.kind,x.r),det:Object.entries(x.e.c).filter(([f])=>LAB[f]).map(([f,[o,n]])=>o===null&&(n===null||n===''||n===false)?'':LAB[f]+': '+(o===null?'':fval(f,o)+' → ')+fval(f,n)).filter(Boolean).join(' · ')}))
   .filter(x=>(!k||x.kind===k)&&(!q||(x.name+' '+x.det+' '+x.e.a+' '+x.e.d+' '+(x.e.w||'')).toLowerCase().includes(q)));
  shownT=a.slice(0,moreT);
  $('trace').innerHTML=`<ul class="list">${shownT.map((x,i)=>`<li><div class="main"><b>${esc(x.e.a)}</b> ${esc(x.name)}<div class="small">${esc(new Date(x.e.t).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}))} · ${esc(x.e.d)}${x.e.w?' · '+esc(x.e.w):''}</div><div>${esc(x.det)}</div></div>${!x.r.auto&&!(x.r.deleted&&(x.e.a==='Created'||x.e.a==='Imported'))?`<button class="link" data-act="undo" data-i="${i}">Undo</button>`:''}</li>`).join('')||'<li>No changes match.</li>'}</ul>${a.length>moreT?btn('moreT','Show more'):''}`;
}
function draw(){
  if(!opened)return;
  const any=live(S.accounts).length>0||(S.accounts.length>0&&(view==='trace'||view==='accounts'));
  const v=!any&&!ready?null:any?view:'start';
  ['start','overview','activity','invest','plan','accounts','trace'].forEach(k=>$('v-'+k).hidden=k!==v);
  document.querySelectorAll('nav a').forEach(a=>a.hash==='#'+view?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  $('add').hidden=!live(S.accounts).length||v==='overview'||v==='invest';
  if(!v)return;
  if(v==='activity'){const s=$('f-acct'),o=s.value;s.innerHTML='<option value="">All accounts</option>'+acctOpts().map(([i,l])=>`<option value="${esc(i)}">${esc(l)}</option>`).join('');s.value=o;if(s.selectedIndex<0)s.value='';const c=$('f-cat'),k=c.value;c.innerHTML='<option value="">All categories</option>'+live(S.cats).map(x=>`<option value="${esc(x._id)}">${esc(x.name)}</option>`).join('');c.value=k;if(c.selectedIndex<0)c.value='';drawActivity()}
  else if(v==='trace')drawTrace();
  else $('v-'+v).innerHTML=V[v]();
}
let queued=false;const redraw=()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;draw()})}};
function route(){const h=location.hash.slice(1);view=['overview','activity','invest','plan','accounts','trace'].includes(h)?h:'overview';draw()}
addEventListener('hashchange',()=>{route();scrollTo(0,0)});
['f-q','f-type','f-acct','f-cat','f-month'].forEach(i=>$(i).addEventListener('input',()=>{moreA=100;drawActivity()}));
['t-q','t-kind'].forEach(i=>$(i).addEventListener('input',()=>{moreT=100;drawTrace()}));

/* ---------- actions ---------- */
const cell=s=>{s=String(s??'');if(/^[=+\-@\t]/.test(s)&&isNaN(s))s="'"+s;return/[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
function savefile(name,data){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}
const firstAcct=f=>live(S.accounts).find(f)?._id;
const trade=(sell,x={})=>{const c=firstAcct(a=>a.unit==='EGP'),o=firstAcct(a=>isGold(a.unit))||firstAcct(a=>a.unit!=='EGP');if(!c||!o)return toast('Add a pound account and a gold or currency account first.');openForm('trade',{sell,acct:sell?o:c,to:sell?c:o,date:today(),...x})};
const A={
 rate:u=>{const x=rule(u);openForm('rates',{_id:u,unit:u,mode:x.mode,deduct:x.deduct})},
 refresh:()=>run(async()=>{toast('Checking prices…');await prices.refresh();await store.pull();toast('Prices checked')}),
 buy:()=>trade(false),sell:()=>trade(true),moves:()=>openForm('moves'),shares:()=>openForm('plan',shares()),
 domove:id=>{const x=byId('moves',id);trade(unitOf(x.acct)!=='EGP',{acct:x.acct,to:x.to,amount:String(x.amount),move:id})},
 newkey:()=>openForm('newkey'),lock:()=>store.lock(),forget:()=>{if(confirm('Remove your budget and key from this device? The encrypted copy on GitHub stays.'))store.forget()},
 setup:()=>run(async()=>{const t=await store.code();try{await navigator.clipboard.writeText(t);toast('Setup code copied. Send it to yourself, then paste it in the app on the other device.')}catch{prompt('Copy this setup code:',t)}}),
 tx:k=>{openForm('tx');if(k){$('i-type').value=k;sync()}},accounts:()=>openForm('accounts'),cats:()=>openForm('cats'),recur:()=>openForm('recur'),goals:()=>openForm('goals'),
 price:id=>openForm('prices',id?{unit:id}:undefined),count:id=>openForm('count',byId('accounts',id)),
 'edit-tx':id=>openForm('tx',allTx().find(t=>t._id===id)),'edit-moves':id=>openForm('moves',byId('moves',id)),
 close,
 del:()=>run(async()=>{const f=form,r=await save(findCol(f.kind,f.id),f.id,{deleted:true},'Deleted');close();if(r)toast('Deleted. It stays in Trace.',[r])}),
 undo:(id,b)=>{const x=shownT[b.dataset.i];run(async()=>{await undo({col:x.col,id:x.r._id,e:x.e});toast('Undone')})},
 moreA:()=>{moreA+=200;drawActivity()},moreT:()=>{moreT+=200;drawTrace()},
 starter:()=>run(async()=>{const r=[];for(const[n,t]of[['Food','expense'],['Gas','expense'],['Transport','expense'],['Travel','expense'],['Rent and home','expense'],['Phone and internet','expense'],['Health','expense'],['Family','expense'],['Leisure','expense'],['Salary','income'],['Other income','income']])r.push(await save('cats','c-'+n.toLowerCase().replace(/\W+/g,'-'),{name:n,type:t,limits:{},deleted:false}));toast('Categories added',r.filter(Boolean))}),
 post:id=>run(async()=>{const r=byId('recur',id),tid='r-'+id+'-'+r.next,done=[];
   // The entry id includes the due date, so recording the same bill on two devices makes one entry.
   if(!allTx().some(t=>t._id===tid&&!t.deleted))done.push(await save(findCol('tx',tid),tid,{type:r.type,amount:r.amount,acct:r.acct,date:r.next>today()?today():r.next,cat:r.cat,payee:r.name,note:'',to:null,toAmount:null,deleted:false},null,'From repeating entry'));
   done.push(await save('recur',id,{next:nextDue(r)},'Recorded'));toast(r.name+' recorded',done.filter(Boolean))}),
 skip:id=>run(async()=>{const r=byId('recur',id),x=await save('recur',id,{next:nextDue(r)},'Skipped');toast(r.name+' skipped',[x])}),
 csv:()=>savefile('budget-activity-'+today()+'.csv','\uFEFF'+[['Date','Type','Account','Amount','Unit','To account','Amount received','Category','Payee','Note','EGP value','Record id']].concat(newest(txs()).map(t=>[t.date,t.type,aname(t.acct),t.amount,uname(unitOf(t.acct)||''),t.to?aname(t.to):'',t.toAmount??'',t.type==='expense'||t.type==='income'?cname(t.cat):'',t.payee,t.note,round(inEgp(t),2),t._id])).map(r=>r.map(cell).join(',')).join('\r\n')),
 backup:()=>savefile('budget-backup-'+today()+'.json',JSON.stringify({app:'budget-tracer',saved:new Date().toISOString(),records:{...S,...txParts}},null,1))
};
['accounts','prices','cats','recur','goals'].forEach(k=>A['edit-'+k]=id=>openForm(k,byId(k,id)));
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b)A[b.dataset.act]?.(b.dataset.id,b)});
document.addEventListener('change',e=>{if(e.target.matches('.pick')){const f=e.target.files[0];e.target.value='';if(f)run(()=>loadFile(f))}});

/* ---------- start ---------- */
let opened=false;
// Keeps one price a day for what you own, so past months stay valued as they were.
async function keepPrices(){
  if(!ready)return;const day=today(),held=new Set(live(S.accounts).filter(a=>a.unit!=='EGP').map(a=>isGold(a.unit)?'G24':a.unit)),add={};
  for(const u of held){const q=liveQuote(u),id='auto-'+u+'-'+day;if(q&&!byId('prices',id))add[id]={unit:u,price:round(q.price,4),date:day,source:q.source+(q.cut?', minus '+nf(q.cut)+' EGP':''),at:stampFor(u,day),auto:true,log:[{t:new Date().toISOString(),d:'Automatic',a:'Daily price',c:{price:[null,round(q.price,4)]}}]}}
  if(Object.keys(add).length)await store.write('prices',recs=>{let n=0;for(const k in add)if(!recs[k]){recs[k]=add[k];n++}return n>0});
}
let keeping=false;const keepSoon=()=>{if(keeping)return;keeping=true;keepPrices().catch(()=>{}).finally(()=>keeping=false)};
function take(cols){for(const c of cols)if(/^tx20\d\d$/.test(c))txParts[c]=store.list(c);else if(LISTS.includes(c))S[c]=store.list(c);redraw()}
async function start(){
  $('gate').hidden=true;$('app').hidden=false;opened=true;
  store.on(take);take([...LISTS,...Array.from({length:75},(_,i)=>'tx'+(2025+i))].filter(c=>store.list(c).length));
  addEventListener('store-state',e=>{const{ok,error}=e.detail;$('sync').textContent=ok?'Synced':error.code==='offline'?'Offline. Figures may be out of date.':problem(error);$('sync').className=ok?'':'bad'});
  addEventListener('prices',()=>{if(!document.querySelector('.line[data-k]'))redraw();keepSoon()});
  route();prices.refresh();
  for(;;){try{await store.pull();break}catch(e){redraw();await new Promise(r=>setTimeout(r,e.code==='offline'?5000:30000))}}
  ready=true;redraw();keepSoon();
}

/* ---------- connecting this device ---------- */
function gate(step,found){
  $('gate').hidden=false;$('app').hidden=true;
  const stay='<label class="tick"><input type="checkbox" id="g-stay" checked> Keep this device unlocked</label>',err='<p id="g-err" class="bad" role="alert"></p>',code=(l,id,k)=>`<label>${l}<input id="${id}" type="password" autocomplete="${k}" required></label>`;
  $('gate').innerHTML=`<form id="g-form" class="intro">`+({
   locked:()=>`<h2>Budget Tracker</h2>${code('Passcode','g-code','current-password')}${stay}${err}<div class="row"><button class="go">Open</button><button type="button" class="link bad" data-act="forget">Remove from this device</button></div>`,
   new:()=>`<h2>Connect your private storage</h2><p class="soft">Your budget is encrypted on this device, then saved in a private GitHub repository that only you can open.</p>
    <label>Private repository<input id="g-repo" placeholder="yourname/budget-data" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" required></label>
    <label>GitHub key<input id="g-key" type="password" autocomplete="off" required></label>${err}<div class="row"><button class="go">Continue</button><button type="button" class="link" data-act="gateCode">I have a setup code</button></div>`,
   code:()=>`<h2>Use a setup code</h2><p class="soft">On the device that already works, open Accounts and press Copy setup code.</p><label>Setup code<input id="g-text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>${code('Passcode','g-code','current-password')}${stay}${err}<div class="row"><button class="go">Connect</button><button type="button" class="link" data-act="gateNew">Back</button></div>`,
   pass:()=>found==='existing'?`<h2>Enter your passcode</h2><p class="soft">This repository already holds your budget.</p>${code('Passcode','g-code','current-password')}${stay}${err}<div class="row"><button class="go">Open</button></div>`
    :`<h2>Choose a passcode</h2><p>Use at least 8 characters; a few words are best. <b>Nobody can reset it.</b> If you forget it, the saved budget cannot be opened, so write it down somewhere safe.</p>${code('Passcode','g-code','new-password')}${code('Type it again','g-again','new-password')}${stay}${err}<div class="row"><button class="go">Create my budget</button></div>`
  })[step]()+'</form>';
  $('g-form').onsubmit=e=>{e.preventDefault();if(busy)return;busy=true;const v=k=>$('g-'+k)?.value||'',b=$('g-form').querySelector('.go'),t=b.textContent;$('g-err').textContent='';b.textContent='One moment…';b.disabled=true;
   (async()=>{const s=$('g-stay')?.checked;
    if(step==='locked'){await store.unlock(v('code'),s);return start()}
    if(step==='new')return gate('pass',await store.look(v('repo'),v('key')));
    if(step==='code'){await store.useCode(v('text'),v('code'),s);return start()}
    if(found!=='existing')need(v('code')===v('again'),'The two passcodes are not the same.');
    await store.connect(v('code'),s);return start();
   })().catch(x=>{if($('g-err'))$('g-err').textContent=problem(x)}).finally(()=>{busy=false;b.textContent=t;b.disabled=false})};
}
A.gateCode=()=>gate('code');A.gateNew=()=>gate('new');
store.status().then(s=>s==='open'?start():gate(s),()=>gate('new'));
if('serviceWorker'in navigator&&isSecureContext)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
