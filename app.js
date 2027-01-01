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
// Your own money is written only by egp, qty, compact, whole, about and signed, so hiding amounts works in one place. Market prices use nf and stay visible.
let hid=false;const DOTS='••••',plain=f=>{const h=hid;hid=false;try{return f()}finally{hid=h}};
const egp=n=>(hid?DOTS:nf(Math.round(n),0))+' EGP';
const compact=n=>hid?DOTS:Number(n).toLocaleString('en-US',{notation:'compact',maximumSignificantDigits:3});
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
const qty=(n,u)=>(hid?DOTS:nf(n,isGold(u)?3:2))+' '+uname(u);

/* ---------- state ---------- */
const LISTS=['accounts','prices','cats','recur','goals','rates','moves','plan'];
const S={};LISTS.forEach(k=>S[k]=[]);
const txParts={};
let ready=false,view='home',page='',moreA=100,moreT=100;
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
const buyPrice=u=>{if(u==='EGP')return 1;const g=isGold(u),b=prices.top(g?'G24':u)?.p;return b?g?b*Number(u.slice(1))/24:b+prices.deduct(u):price(u,today())};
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
// What one unit, or one account, is worth on a market today, with nothing taken off. k: 'world' or 'egypt'. Null when nobody announces that price.
function market(u,k){if(u==='EGP')return{p:1};const g=isGold(u),x=prices.both(g?'G24':u)[k];return x&&{...x,p:x.p*(g?Number(u.slice(1))/24:1)}}
const marketOf=(a,k)=>{const x=market(a.unit,k);return x&&{...x,v:balance(a)*x.p}};
// The same for everything together. A price that is not announced in Egypt is taken from the world market, and named. time: the oldest price in it.
function marketWorth(k){
  let total=0,time=null,old=false;const other=new Set;
  for(const a of live(S.accounts)){
    if(!balance(a))continue;let x=marketOf(a,k);
    if(!x){x=marketOf(a,k==='egypt'?'world':'egypt');const p=x?null:price(a.unit,today());if(!x&&p===null)return null;x||={v:balance(a)*p};other.add(a.unit)}
    total+=x.v;old||=!!x.old;if(x.t&&(!time||x.t<time))time=x.t;
  }
  return{total,time,old,other:[...other]};
}
const gap=(e,w)=>`${e>w?'+':e<w?'−':''}${nf(Math.abs(e-w))}${pct(e-w,w)}`; // market prices, so never hidden
// The two markets side by side, for everything you have. Nothing to compare when you own only pounds.
function marketBlock(){
  if(!live(S.accounts).some(a=>a.unit!=='EGP'&&balance(a)))return'';
  const w=marketWorth('world'),e=marketWorth('egypt');if(!w||!e)return'<p class="soft markets-none">The global and Egyptian prices have not arrived yet.</p>';
  const d=e.total-w.total,note=[w.old||e.old?'The newest answer is from '+tm([w,e].filter(x=>x.old).map(x=>x.time).sort()[0])+', so this may be out of date.':'',e.other.length?e.other.map(u=>UNITS[u]).join(', ')+' has no Egyptian price, so its global price is used.':'',w.other.length?w.other.map(u=>UNITS[u]).join(', ')+': the global price is missing.':''].filter(Boolean).join(' ');
  return`<div class="markets"><div><span class="small">Global market</span><b>${whole(w.total)}</b></div><div class="egypt"><span class="small">In Egypt</span><b>${whole(e.total)}</b></div><div><span class="small">Egypt is</span><b>${hid?DOTS:(d<0?'−':'+')+nf(Math.abs(d),0)}</b><span class="small">${nf(Math.abs(d/(w.total||1)*100),1)}% ${d<0?'lower':'higher'}</span></div></div>${note?`<p class="small bad">${esc(note)}</p>`:`<p class="small">Prices from ${tm([w.time,e.time].filter(Boolean).sort()[0])}, nothing taken off.</p>`}`;
}
const inEgp=t=>t.amount*(price(byId('accounts',t.acct)?.unit||'EGP',t.date)??0);
function monthSum(m,type){
  const by={};let total=0;
  for(const t of txs())if(t.type===type&&t.date.startsWith(m)){const v=inEgp(t);by[t.cat||'']=(by[t.cat||'']||0)+v;total+=v}
  return{by,total};
}
// A limit applies from the month it was set until a later one replaces it.
const limitFor=(c,m)=>{const k=Object.keys(c.limits||{}).filter(x=>x<=m).sort().pop();return k?c.limits[k]:0};
// How a repeating entry comes round: its name in the form, one of them, and how many a year.
const EVERY={day:['Every day','day',365.25],workday:['Working days (Sunday to Thursday)','working day',365.25*5/7],week:['Every week','week',365.25/7],month:['Every month','month',12],year:['Every year','year',1]};
const daysTo=(a,b)=>Math.round((parseD(b)-parseD(a))/864e5);
const plusDays=(d,n)=>{const x=parseD(d);x.setDate(x.getDate()+n);return ymd(x)};
const plusMonths=(d,n,day=Number(d.slice(8)))=>{const x=parseD(d),l=new Date(x.getFullYear(),x.getMonth()+n+1,0);return ymd(new Date(l.getFullYear(),l.getMonth(),Math.min(day,l.getDate())))};
const workdayFrom=d=>{while(parseD(d).getDay()>4)d=plusDays(d,1);return d};
function nextDue(r){
  if(r.every==='day')return plusDays(r.next,1);
  if(r.every==='workday')return workdayFrom(plusDays(r.next,1));
  if(r.every==='week')return plusDays(r.next,7);
  return plusMonths(r.next,r.every==='year'?12:1,r.day);
}
// Every date a repeating entry falls due, from the one waiting now up to a day, and not after its last one (end).
// A bill that comes once is a yearly one that ends on its own day: a version from before 2027 then still reads it.
function dues(r,to){const a=[],z=r.end&&r.end<to?r.end:to;for(let d=r.next;d<=z&&a.length<4000;d=nextDue({...r,next:d}))a.push(d);return a}
const over=r=>!!r.end&&r.next>r.end; // everything of it is recorded or skipped
// The date of the nth payment, counted from the next one.
const nth=(r,n)=>{let d=r.next;for(;n>1;n--)d=nextDue({...r,next:d});return d};

/* ---------- bills, spending and forecasts ---------- */
const isBill=t=>t._id.startsWith('r-')||!!t.bill; // recorded from a planned bill, or marked as one
const recEgp=r=>r.amount*(price(unitOf(r.acct)||'EGP',today())??0);
const recur=(type,every)=>live(S.recur).filter(x=>x.type===type&&!over(x)&&(!every||(every==='once'?x.once:x.every===every&&!x.once))).sort((a,b)=>recEgp(b)-recEgp(a));
const yearly=type=>recur(type).reduce((n,x)=>x.once?n:n+recEgp(x)*EVERY[x.every][2],0); // a single bill says nothing about a normal year
const costs=()=>txs().filter(t=>t.type==='expense').map(t=>({date:t.date,v:inEgp(t),cat:t.cat||'',k:isBill(t)||isZakat(t)?'bill':'ever'})); // zakat comes once a year, so it says nothing about everyday spending
function between(list,a,b){const o={bill:0,ever:0};for(const x of list)if(x.date>=a&&x.date<=b)o[x.k]+=x.v;return{...o,total:o.bill+o.ever}}
// Spending outside bills, per day, over the last 90 days. Not guessed before there are 14 days of entries.
function everyday(list=costs()){
  const t=today(),first=list.map(x=>x.date).sort()[0];if(!first||first>t)return{days:0,perDay:null};
  const from=[first,plusDays(t,-89)].sort()[1],days=daysTo(from,t)+1;
  return{days,perDay:days>=14?between(list,from,t).ever/days:null};
}
// What is already known to come in and go out in each step between the given dates. Bills not recorded yet fall in the first step.
function flows(dates){
  const f=dates.map((date,i)=>({date,days:i?daysTo(dates[i-1],date):0,inn:{},out:{},set:{}})),put=(o,u,n)=>o[u]=(o[u]||0)+n,end=dates.at(-1);
  const step=d=>dates.findIndex((x,i)=>i&&d<=x);
  for(const x of live(S.recur)){const u=unitOf(x.acct);if(u)for(const d of dues(x,end))put(f[step(d)][x.type==='income'?'inn':'out'],u,x.amount)}
  for(const t of txs())if(t.date>dates[0]&&t.date<=end)for(const a of live(S.accounts)){const n=effect(t,a._id);if(n)put(f[step(t.date)].set,a.unit,n)}
  return f;
}
const sumEgp=o=>Object.entries(o).reduce((n,[u,v])=>n+v*(price(u,today())??0),0);
// The changes a person can try. m: every month, o: once, p: percent a year.
const CH={
 less:['Spend less','Spend less','m'],more:['Spend more','Spend more','m'],earn:['Earn more','Earn more','m'],
 once:['Buy something','Pay for something once, EGP','o'],get:['Receive money','Receive money once, EGP','o'],
 goldm:['Buy gold every month','Buy gold every month for','m'],gold1:['Buy gold once','Buy gold once, EGP','o'],sell:['Sell gold','Sell gold once, grams of 24K','o'],
 gp:['Gold price changes','Gold price, each year','p'],fp:['Currency prices change','Euro and other currencies, each year','p'],inf:['Living costs change','Bills and everyday spending, each year','p']};
// Carries what is owned now through the steps, with everyday spending and any changes. Gold is bought at the shop price and valued at the cautious one.
function project(f,list,ev){
  const q={EGP:0,G24:0},add=(u,n)=>{const g=isGold(u),k=g?'G24':u;q[k]=(q[k]||0)+n*(g?Number(u.slice(1))/24:1)},p=u=>price(u,today())??0;
  for(const a of live(S.accounts))add(a.unit,balance(a));
  const sum=k=>list.filter(c=>c.k===k).reduce((n,c)=>n+c.v,0),grow=k=>list.filter(c=>c.k===k).reduce((n,c)=>n*(1+c.v/100),1);
  const pg=p('G24'),bg=buyPrice('G24')||pg,gy=grow('gp'),fy=grow('fp'),ly=grow('inf');
  return f.map((x,i)=>{
    const y=i/12,gk=gy**y,fk=fy**y,lk=ly**y,buy=n=>{if(bg){q.EGP-=n;q.G24+=n/(bg*gk)}};
    if(i){
      for(const u in x.inn)add(u,x.inn[u]);for(const u in x.out)add(u,-x.out[u]*lk);for(const u in x.set)add(u,x.set[u]);
      q.EGP+=sum('earn')+sum('less')-sum('more')-(x.ever??x.days*ev)*lk;buy(sum('goldm'));
    }
    for(const c of list)if(c.at===i){
      if(c.k==='once')q.EGP-=c.v;else if(c.k==='get')q.EGP+=c.v;else if(c.k==='gold1')buy(c.v);
      else if(c.k==='sell'){const n=Math.min(c.v,Math.max(0,q.G24));q.G24-=n;q.EGP+=n*pg*gk}
    }
    const cash=q.EGP,gold=q.G24*pg*gk,fx=Object.keys(q).filter(u=>u!=='EGP'&&u!=='G24').reduce((n,u)=>n+q[u]*p(u)*fk,0);
    return{date:x.date,cash,gold,g:q.G24,fx,total:cash+gold+fx};
  });
}
// What you enter often: the same name from the same account, at least three times in 60 days. The likeliest for this weekday come first.
function usual(){
  const t=today(),from=plusDays(t,-60),g={};
  for(const x of newest(txs()))if(x.type==='expense'&&x.payee?.trim()&&!isBill(x)&&!isZakat(x)&&x.date>=from&&x.date<=t&&byId('accounts',x.acct)&&!byId('accounts',x.acct).deleted)(g[x.payee.trim().toLowerCase()+'|'+x.acct]||=[]).push(x);
  return Object.values(g).filter(a=>a.length>=3).map(a=>{
    const n={};for(const x of a)n[x.amount]=(n[x.amount]||0)+1;const[v,k]=Object.entries(n).sort((x,y)=>y[1]-x[1])[0],day=a.filter(x=>parseD(x.date).getDay()===parseD(t).getDay()).length;
    return{payee:a[0].payee.trim(),acct:a[0].acct,cat:a[0].cat,amount:k*2>=a.length?Number(v):null,score:a.length+2*day}}).sort((a,b)=>b.score-a.score).slice(0,4); // an amount that changes each time is left for you to type
}
// Something paid once a month for three months in a row, on about the same day, that is not a planned bill yet.
function forgotten(){
  const t=today(),no=byId('plan','hints')?.no||[],g={},m=t.slice(0,7);
  for(const x of txs())if(x.type==='expense'&&x.payee?.trim()&&!x._id.startsWith('r-')&&!isZakat(x)&&x.date<=t)(g[x.payee.trim().toLowerCase()]||=[]).push(x);
  const out=[];
  for(const[k,a]of Object.entries(g)){
    if(a.length<3||no.includes(k)||live(S.recur).some(r=>r.name.trim().toLowerCase()===k))continue;
    const s=newest(a),end=s[0].date.slice(0,7);if(end<addMonth(m,-1))continue;
    const last=[0,1,2].map(i=>s.filter(x=>x.date.startsWith(addMonth(end,-i))));if(last.some(x=>x.length!==1))continue;
    const ds=last.map(x=>Number(x[0].date.slice(8)));if(Math.max(...ds)-Math.min(...ds)>5)continue;
    out.push({k,t:s[0]});
  }
  return out;
}
// What is left of the salary until the next one: the salary, less what was spent since it came and the bills still to come. Savings are not in it.
// When the entries began later than the salary, only the part of the salary for the days since then is counted.
function untilPay(){
  const r=recur('income','month')[0],t=today();if(!r)return null;
  let next=r.next,prev;if(next>t)prev=plusMonths(next,-1,r.day);else while(next<=t){prev=next;next=nextDue({...r,next})}
  const first=live(S.accounts).map(a=>a.openDate).sort()[0]||t,start=first>prev?first:prev;if(start>t)return null;
  const got=txs().find(x=>x._id==='r-'+r._id+'-'+prev),pay=(got?inEgp(got):recEgp(r))*(start>prev?daysTo(start,next)/daysTo(prev,next):1);
  const spent=txs().filter(x=>x.type==='expense'&&!isZakat(x)&&x.date>=start&&x.date<=t).reduce((n,x)=>n+inEgp(x),0),bills=recur('expense').reduce((n,x)=>n+recEgp(x)*dues(x,plusDays(next,-1)).length,0),days=daysTo(t,next);
  return{r,next,start,part:start>prev,pay,spent,bills,left:pay-spent-bills,days};
}
// What the coming months bring in three cases: only bills, spending as usual, and every limit used up.
// A limit holds everything in its category, bills too, so only what the bills leave of it is added. Categories without a limit go on as usual.
function ahead(n=12){
  const t=today(),m=t.slice(0,7),months=Array.from({length:n+1},(_,i)=>addMonth(m,i)),f=flows([t,...months.map(monthEnd)]),list=costs(),e=everyday(list);
  const caps=live(S.cats).filter(c=>c.type==='expense'),capped=k=>new Set(caps.filter(c=>limitFor(c,k)>0).map(c=>c._id)),from=plusDays(t,1-e.days),bills=recur('expense').map(r=>({cat:r.cat,v:recEgp(r),d:dues(r,monthEnd(months.at(-1)))}));
  const rows=months.map((k,i)=>{
    const x=f[i+1],sp=monthSum(k,'expense'),on=capped(k),due={};for(const b of bills)due[b.cat]=(due[b.cat]||0)+b.v*b.d.filter(d=>d<=monthEnd(k)&&(!i||d>monthEnd(months[i-1]))).length;
    const cats=caps.filter(c=>on.has(c._id)).map(c=>{const limit=limitFor(c,k),used=(sp.by[c._id]||0)+(due[c._id]||0);return{c,limit,used,rest:Math.max(0,limit-used)}}),rest=cats.reduce((s,c)=>s+c.rest,0);
    const free=e.perDay===null?0:between(list.filter(y=>!on.has(y.cat)),from,t).ever/e.days*x.days;
    return{m:k,days:x.days,inn:monthSum(k,'income').total+sumEgp(x.inn),fixed:sp.total+sumEgp(x.out),cats,rest,free,extra:{bills:0,usual:(e.perDay||0)*x.days,limits:rest+free}};
  });
  const plan=k=>{const q=project(f.map((x,i)=>i?{...x,ever:rows[i-1].extra[k]}:x),[],0);return rows.map((r,i)=>({left:r.inn-r.fixed-r.extra[k],total:q[i+1].total,cash:q[i+1].cash}))};
  return{rows,e,any:rows[0].cats.length>0,bills:plan('bills'),usual:plan('usual'),limits:plan('limits')};
}
// This month and next month: what is spent, what is still to come, and the pounds left.
function outlook(){
  const m=today().slice(0,7),n=addMonth(m,1),list=costs(),e=everyday(list),ev=e.perDay||0,f=flows([today(),monthEnd(m),monthEnd(n)]),q=project(f,[],ev);
  return{e,m,n,any:live(S.recur).length>0||e.perDay!==null,cols:[1,2].map(i=>{const spent=i===1?monthSum(m,'expense').total:0,bills=sumEgp(f[i].out),ever=ev*f[i].days;return{spent,bills,ever,total:spent+bills+ever,inn:sumEgp(f[i].inn),cash:q[i].cash}})};
}
// Where a category is heading this month: spent, plus its bills to come, plus the same pace for the days left. Needs a week of entries.
function heading(c,list){
  const t=today(),m=t.slice(0,7),first=list.map(x=>x.date).sort()[0],from=[m+'-01',first||t].sort()[1],days=daysTo(from,t)+1;if(days<7)return null;
  const mine=between(list.filter(x=>x.cat===c._id),m+'-01',t);
  return mine.total+recur('expense').filter(r=>r.cat===c._id).reduce((n,r)=>n+recEgp(r)*dues(r,monthEnd(m)).length,0)+mine.ever/days*daysTo(t,monthEnd(m));
}
// Every planned bill and income between the given dates, recorded or not, and what would be left after each step. Everyday spending is not in it.
function planned(dates){const f=flows(dates),q=project(f,[],0);return f.slice(1).map((x,i)=>({date:x.date,bills:sumEgp(x.out),inn:sumEgp(x.inn),cash:q[i+1].cash,total:q[i+1].total}))}
// Repeating entries whose day has come but which are not recorded yet, in EGP.
const waiting=type=>recur(type).reduce((n,x)=>n+recEgp(x)*dues(x,today()).length,0);
const about=n=>hid?DOTS:nf(Math.round(n/100)*100,0);
// Spending added up day by day, this month and last month. Last month is left out unless it was recorded from its first week.
function pace(list){
  const t=today(),m=t.slice(0,7),b=addMonth(m,-1),d=Number(t.slice(8)),len=k=>Number(monthEnd(k).slice(8)),by={};
  for(const x of list)by[x.date]=(by[x.date]||0)+x.v;
  const run=(k,n)=>{const a=[0];for(let i=1;i<=n;i++)a.push(a[i-1]+(by[k+'-'+pad(i)]||0));return a};
  const now=run(m,d),old=run(b,len(b)),first=Object.keys(by).sort()[0],ok=first<=b+'-07'&&old.at(-1)>0;
  return{m,b,d,n:Math.max(len(m),len(b)),now,old:ok?old:null,diff:ok?now[d]-old[Math.min(d,len(b))]:0};
}

/* ---------- storage: each record carries its own change log, written in the same save ---------- */
/* ---------- zakat ---------- */
// The rules of Dar al-Ifta al-Misriyyah (RULES, below): savings worth 85 g of 21K gold or more, kept for one Hijri year, owe a fortieth of all of it.
const NISAB=85,PART=40,SOLAR=.02577,HM=[['Muharram','محرم'],['Safar','صفر'],['Rabi I','ربيع الأول'],['Rabi II','ربيع الآخر'],['Jumada I','جمادى الأولى'],['Jumada II','جمادى الآخرة'],['Rajab','رجب'],['Shaban','شعبان'],['Ramadan','رمضان'],['Shawwal','شوال'],['Dhu al-Qida','ذو القعدة'],['Dhu al-Hijja','ذو الحجة']];
const HF=new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn',{day:'numeric',month:'numeric',year:'numeric'});
const hijri=date=>{const p={};for(const x of HF.formatToParts(parseD(date)))p[x.type]=parseInt(x.value);return{y:p.year,m:p.month,d:p.day}};
const showH=h=>h.d+' '+HM[h.m-1][0]+(h.y?' '+h.y:'');
// The normal date of a Hijri date. In a month without a day 30, its last day.
function hijriDate(y,m,d){
  const t=today(),n=hijri(t),near=plusDays(t,Math.round(((y-n.y)*12+m-n.m)*29.5306+d-n.d));
  for(let i=-4;i<=4;i++){const x=plusDays(near,i),h=hijri(x);if(h.y===y&&h.m===m&&h.d===d)return x}
  return hijriDate(y,m,d-1);
}
const zk=()=>byId('plan','zakat')||{};
// Net worth uses the lowest price; here that would make the zakat too small, so the highest announced price is used and nothing is taken off.
function zakatPrice(u){if(u==='EGP')return 1;const g=isGold(u),k=g?Number(u.slice(1))/24:1,x=prices.top(g?'G24':u);if(x)return x.p*k;const p=price(u,today());return p===null?null:p+prices.deduct(u)}
// What is counted on a day. A debt account is taken off only when you say it is due. gram: another price for one gram of 21K gold.
function zakatOf(date=today(),gram=zakatPrice('G21')){
  const z=zk(),debt=z.debt||0,need=z.need||0,at=u=>isGold(u)&&gram?gram*Number(u.slice(1))/21:zakatPrice(u);
  const rows=live(S.accounts).map(a=>({a,b:balance(a,date),p:at(a.unit)})).filter(r=>r.b).map(r=>({...r,v:r.b*(r.p??0),on:r.b>0?!(z.out||[]).includes(r.a._id):(z.debts||[]).includes(r.a._id)}));
  const all=Math.max(0,rows.reduce((n,r)=>n+(r.on?r.v:0),0)-debt-need),min=gram?NISAB*gram:null;
  return{rows,debt,need,gram,ok:min!==null&&rows.every(r=>!r.on||r.p!==null),...zakatSum(all,min)};
}
// From what is there to what is paid. way 'old': savings from the last 12 salaries wait until they are a year old. The total is already after
// spending, so only the part of the salaries that was kept is taken off. Rounded up to a whole pound, so it is never short; then your margin.
function zakatSum(all,min,z=zk()){
  const part=t=>min!==null&&t>=min?Math.ceil(round(z.solar?t*SOLAR:t/PART,2)):0,young=Math.max(0,12*((z.pay||0)-(z.used||0))),rest=Math.max(0,all-young),own=z.way==='old',total=own?rest:all,plain=part(total);
  return{all,min,own,young,total,plain,due:Math.ceil(round(plain*(1+(z.margin||0)/100),2)),full:part(all),less:part(rest)};
}
// The zakat day is a Hijri day, or the same normal date every year at 2.577%, because that year is 11 days longer.
const zDay=y=>{const z=zk();return z.solar?y+'-'+z.solar:hijriDate(y,z.hmonth,z.hday)},zPct=()=>zk().solar?'2.577%':'2.5%';
const zakatName=s=>/zakat|زكا[ةه]/i.test(s)&&!/fitr|فطر/i.test(s); // zakat al-fitr is something else
const isZakat=t=>t.type==='expense'&&!!t.cat&&zakatName(cname(t.cat));
// The last zakat day up to a date, as its year.
const zakatYear=date=>{const y=zk().solar?Number(date.slice(0,4)):hijri(date).y;return zDay(y)<=date?y:y-1};
// A payment belongs to the year named in its note ("Zakat 1448"), else to the last zakat day before it.
const zakatPaid=y=>txs().filter(t=>isZakat(t)&&(Number((zk().solar?/zakat\s*(20\d\d)\b/i:/zakat\s*(1[45]\d\d)\b/i).exec(t.note||'')?.[1])||zakatYear(t.date))===y).reduce((n,t)=>n+inEgp(t),0);
// The years known here: worked out and saved, or passed and still open. last: the zakat day before today, known only if the entries go back that far.
function zakatYears(){
  const z=zk(),from=z.start||'';if(!z.hday&&!z.solar)return null; // from: when the savings first reached the minimum; the first zakat is due a Hijri year later
  const day=zDay,first=live(S.accounts).map(a=>a.openDate).sort()[0]||today(),y=zakatYear(today()),list=[];
  const saved=k=>{const x=byId('plan','zakat-'+k);return x&&!x.deleted?x:null};
  const one=k=>{const x=saved(k),d=x?.date||day(k),due=x?x.due:zakatOf(d<first?first:d).due,paid=zakatPaid(k);return{y:k,date:d,x,due,paid,left:Math.max(0,due-Math.round(paid))}};
  for(let k=y;k>y-60&&(day(k)>=first||S.plan.some(x=>/^zakat-/.test(x._id)&&!x.deleted&&x.y<=k));k--)if(saved(k)||day(k)>=first&&day(k)>from)list.push(one(k));
  return{list,last:{y,date:day(y),known:day(y)>=first||day(y)<=from||day(y)<=(z.paidTo||'')||!!saved(y)},next:{y:y+1,date:day(y+1),paid:zakatPaid(y+1)},first,from};
}
// The last day between two dates on which the counted savings were below the minimum, by the prices saved for each day. Null when there was none.
function zakatDip(from,to){
  const z=zk(),as=live(S.accounts).filter(a=>!(z.out||[]).includes(a._id)&&(a.opening>=0||(z.debts||[]).includes(a._id))),ts=txs().filter(t=>t.date<=to).sort((a,b)=>a.date.localeCompare(b.date)),q={},ps={};
  const key=u=>isGold(u)?'G24':u;for(const u of new Set(['G24',...as.map(a=>key(a.unit))]))ps[u]=live(S.prices).filter(p=>p.unit===u).sort((x,y)=>(x.date+x.at).localeCompare(y.date+y.at));
  let i=0,last=null;
  for(let d=from;d<=to;d=plusDays(d,1)){
    for(;i<ts.length&&ts[i].date<=d;i++)for(const a of as)q[a._id]=(q[a._id]||0)+effect(ts[i],a._id);
    const at=u=>{if(u==='EGP')return 1;const l=ps[key(u)];while(l.length>1&&l[1].date<=d)l.shift();return(l[0]?.price||0)*(isGold(u)?Number(u.slice(1))/24:1)};
    const total=as.reduce((n,a)=>n+((a.openDate<=d?a.opening:0)+(q[a._id]||0))*at(a.unit),0)-(z.debt||0)-(z.need||0);
    if(ps.G24.length&&total<NISAB*at('G21'))last=d;
  }
  return last;
}
// The zakat year as a bank statement: what is recorded up to today, then planned income and bills and the usual spending, up to a date.
// Everything has today's zakat price all the way through, so the balance moves only with what comes in and goes out.
function zakatStatement(to){
  const z=zk(),ys=zakatYears(),t=today(),now=zakatOf(),e=everyday(),lines=[],worth=u=>zakatPrice(u)??0;
  const as=live(S.accounts).filter(a=>balance(a)<0?(z.debts||[]).includes(a._id):!(z.out||[]).includes(a._id)),unit=id=>as.find(a=>a._id===id)?.unit;
  const first=live(S.accounts).map(a=>a.openDate).sort()[0]||t,from=[[first,ys?.last.date||'',z.start||''].sort().pop(),t].sort()[0],start=as.reduce((n,a)=>n+balance(a,from)*worth(a.unit),0);
  const put=(date,name,v,note,plan)=>{if(Math.abs(v)>=.005)lines.push({date,name,v,note,plan:!!plan})};
  for(const a of as)if(a.openDate>from&&a.openDate<=to)put(a.openDate,a.name,a.opening*worth(a.unit),'Opening balance',a.openDate>t);
  for(const x of txs())if(x.date>from&&x.date<=to)put(x.date,x.payee||{transfer:'Transfer',adjust:'Correction'}[x.type]||cname(x.cat),as.reduce((n,a)=>n+effect(x,a._id)*worth(a.unit),0),x.type==='transfer'?'Moved, so only the difference counts':x.type==='adjust'?'Correction':x.payee?cname(x.cat):'',x.date>t);
  // Planned entries. What is overdue counts from today. Bills that come every few days are one line a month.
  for(const r of live(S.recur)){const u=unit(r.acct);if(!u)continue;const v=r.amount*worth(u)*(r.type==='income'?1:-1),all=dues(r,to),often=/day$|^week$/.test(r.every),by={};
    for(const d of all){const day=d<t?t:d;if(often)(by[day.slice(0,7)]||=[]).push(day);else put(day,r.name,v,d<=t?'Due '+showD(d)+', not recorded yet':'Planned',true)}
    for(const k in by)put(by[k].at(-1),r.name,v*by[k].length,'Planned, '+by[k].length+(by[k].length===1?' time':' times'),true)}
  const months=[];for(let m=from.slice(0,7);m<=to.slice(0,7);m=addMonth(m,1))months.push({m,lines:[],inn:0,out:0});
  if(e.perDay)for(let d=t;d<to;){const n=[monthEnd(plusDays(d,1).slice(0,7)),to].sort()[0];put(n,'Everyday spending',-e.perDay*daysTo(d,n),'Estimate for '+daysTo(d,n)+(daysTo(d,n)===1?' day':' days'),true);d=n}
  const off=now.debt+now.need;let q=start,low=null;
  lines.sort((a,b)=>a.date.localeCompare(b.date)||a.plan-b.plan);
  for(const k of months){for(const l of lines)if(l.date.startsWith(k.m)){q+=l.v;l.left=q;l.v>0?k.inn+=l.v:k.out-=l.v;k.lines.push(l);if(!low&&l.plan&&now.min!==null&&now.all>=now.min&&q-off<now.min)low=l.date}k.end=q}
  const sum=k=>months.reduce((n,x)=>n+x[k],0),x=zakatSum(Math.max(0,q-off),now.min),paid=ys&&to===ys.next.date?ys.next.paid:0;
  return{from,to,start,months,inn:sum('inn'),out:sum('out'),end:q,low,e,ok:now.ok,debt:now.debt,need:now.need,...x,paid,left:Math.max(0,x.due-Math.round(paid))};
}

const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
async function saveMany(col,patches,act,why){
  await synced();
  let out=[];
  await store.write(col,recs=>{
    out=[];
    for(const[id,patch]of Object.entries(patches)){
      // Only what you changed in the form is saved, so an edit made meanwhile on another device survives.
      const seen=form?.id===id?form.rec:null,cur=recs[id],c={};
      for(const k in patch)if(!same(cur?.[k],patch[k])&&!(cur&&seen&&same(seen[k],patch[k])))c[k]=[cur?.[k]??null,patch[k]??null];
      if(!Object.keys(c).length)continue;
      const e={t:new Date().toISOString(),d:device,a:act||(cur?'Edited':'Created'),c};if(why)e.w=why;
      recs[id]={...(cur?{...cur,...Object.fromEntries(Object.keys(c).map(k=>[k,patch[k]]))}:patch),log:[...(cur?.log||[]),e]};
      out.push({col,id,e});
    }
    return out.length>0;
  });
  return out;
}
// Just after opening, a save waits until the newest data has arrived.
async function synced(){for(let i=0;!ready;i++){if(trouble)throw trouble;if(i>150)throw Error('Still loading your budget. Try again in a moment.');await new Promise(r=>setTimeout(r,100))}}
const save=async(col,id,patch,act,why)=>(await saveMany(col,{[id]:patch},act,why))[0]||null;
const txCol=()=>'tx'+new Date().getFullYear();
const findCol=(kind,id)=>kind!=='tx'?kind:Object.keys(txParts).find(k=>txParts[k].some(t=>t._id===id))||txCol();
async function undo({col,id,e}){
  const created=e.a==='Created'||e.a==='Imported';
  const p=created?{deleted:true}:Object.fromEntries(Object.entries(e.c).map(([k,v])=>[k,v[0]]));
  return save(col,id,p,'Undone','Reverses the change from '+new Date(e.t).toLocaleString('en-GB'));
}
let toastT;
// A short message. done: changes that Undo takes back. more: another button, {l, f}.
function toast(msg,done,more){
  clearTimeout(toastT);const t=$('toast');t.textContent='';($('dlg').open?$('dlg'):document.body).append(t); // above an open form, not behind it
  const s=document.createElement('span'),add=(l,f)=>{const b=document.createElement('button');b.type='button';b.textContent=l;b.onclick=()=>{t.hidden=true;f()};t.append(b)};s.textContent=msg;t.append(s);
  if(done?.length)add('Undo',()=>run(async()=>{for(const x of [...done].reverse())await undo(x);toast('Undone. The history keeps both steps.')}));
  if(more)add(more.l,more.f);
  t.hidden=false;toastT=setTimeout(()=>t.hidden=true,more?15000:8000);
}
const problem=e=>e?.message||'That did not save. Try again.';
// Changes run one after the other, in the order you pressed. A second press on the same thing does nothing while the first is still being saved.
let busy=0,queue=Promise.resolve();const pending=new Set;
const keyOf=b=>(/^(post|postall|skip)$/.test(b.dataset.act)?'bill':b.dataset.act)+':'+(b.dataset.id??b.dataset.i??'');
const mark=()=>{document.querySelectorAll('main [data-act],#dlg [data-act]').forEach(b=>pending.has(keyOf(b))?b.setAttribute('aria-busy','true'):b.removeAttribute('aria-busy'));syncText()};
function run(f,key){
  if(key&&pending.has(key))return;if(key)pending.add(key);busy++;mark();
  return queue=queue.then(async()=>{try{await f()}catch(e){toast(problem(e))}finally{busy--;pending.delete(key);mark()}});
}
let state={ok:null},trouble=null;
// The word at the top, and a full message under it when something is wrong.
function syncText(){
  const bad=state.ok===false,e=state.error;$('sync').textContent=busy?'Saving…':bad?e.code==='offline'?'Offline':'Not synced':state.ok?'Synced':'Connecting…';$('sync').className=bad&&!busy?'bad':'';
  const a=$('alert'),m=!bad?'':e.code==='offline'?'Offline. Figures may be out of date, and nothing can be saved until GitHub answers.':problem(e);
  if(a.dataset.m!==m){a.dataset.m=m;a.hidden=!m;a.innerHTML=m?`<span>${esc(m)}</span><span class="row">${e.code==='key'||e.code==='denied'?btn('newkey','Replace GitHub key'):''}${btn('retry','Try again')}</span>`:''}
}

/* ---------- forms ---------- */
const opts=(a,blank)=>(blank!==undefined?[['',blank]]:[]).concat(a);
const acctOpts=()=>live(S.accounts).map(a=>[a._id,a.name+' ('+uname(a.unit)+')']);
const catOpts=t=>live(S.cats).filter(c=>c.type===t).map(c=>[c._id,c.name]);
// Categories for the tiles, the ones used most in the last 90 days first.
const tileOpts=t=>{const n={},from=plusDays(today(),-90);for(const x of txs())if(x.cat&&x.date>=from)n[x.cat]=(n[x.cat]||0)+1;return catOpts(t).sort((a,b)=>(n[b[0]]||0)-(n[a[0]]||0)||a[1].localeCompare(b[1]))};
const unitOf=id=>byId('accounts',id)?.unit;
const need=(ok,msg,field)=>{if(!ok)throw Object.assign(Error(msg),{field})}; // field: where the message is shown
const pos=(s,l,field)=>{const n=num(s);need(n>0,s?.trim()?l+' must be a number above zero.':l+' is empty. Type a number above zero.',field);return n};
const costOf=s=>s?.trim()?pos(s,'What you paid','cost'):null;
const dateOk=(s,field='date')=>need(/^\d{4}-\d\d-\d\d$/.test(s),'Choose a date.',field);
const everyOpts=()=>Object.entries(EVERY).map(([k,x])=>[k,x[0]]);
// Planned bills with this name that wait for a payment, so paying one is not written down twice.
const payable=name=>{const n=String(name||'').trim().toLowerCase();return n?recur('expense').filter(r=>r.name.trim().toLowerCase()===n):[]};
// Records the waiting payment of a bill with what was really paid. The id holds the due date, so two devices make one entry.
async function payBill(r,x){
  const id='r-'+r._id+'-'+r.next,out=[await save(findCol('tx',id),id,{type:r.type,amount:x.amount,acct:x.acct,date:x.date,cat:x.cat||null,payee:r.name,note:x.note||'',to:null,toAmount:null,ref:x.ref||null,deleted:false},null,'From '+r.name)];
  out.push(await save('recur',r._id,{next:nextDue(r),...(r.vary?{amount:x.amount}:{})},'Recorded'));return out; // the last amount is the best guess for the next one
}
const F={
 tx:{title:v=>v._edit?'Edit entry':'Add entry',del:1,quick:1,
  // Offers the planned bill with the same name, the one due first chosen already.
  sync:v=>{const s=$('i-pays'),a=payable(v.payee),key=a.map(r=>r._id+r.next).join(),box=n=>$('form').querySelector(`[data-f=${n}]`),after=box(v.type==='bill'?'when':'date');
   if(after.nextElementSibling!==box('payee'))after.after(box('payee')); // a bill starts with its name
   if(s.dataset.k!==key){s.dataset.k=key;s.innerHTML=a.map(r=>`<option value="${esc(r._id)}">${esc(r.name)}, due ${showD(r.next)}</option>`).join('')+`<option value="">${a.length?'Another bill with this name':''}</option>`;s.selectedIndex=0}
   const u=$('usual');if(u)u.hidden=v.type!=='expense'},
  init:r=>r?{...r,type:r.type==='expense'&&isBill(r)?'bill':r.type,catE:r.type==='expense'?r.cat:'',catI:r.type==='income'?r.cat:'',date:r.date}:{type:'expense',when:'paid',every:'month',date:today(),acct:byId('accounts',recall('acct'))?._id||live(S.accounts).find(a=>a.unit==='EGP')?._id||live(S.accounts)[0]?._id},
  fields:()=>[
   {n:'type',l:'Type',pick:'tabs',o:[['expense','Spending'],['bill','Bill'],['income','Income'],['transfer','Transfer'],['adjust','Correction']],show:(k,v)=>k!=='adjust'||v.type==='adjust'},
   {n:'when',l:'When do you pay it?',pick:'tabs',o:[['paid','Just paid'],['later','Pay later'],['repeat','Repeats']],when:v=>v.type==='bill'&&!v._edit},
   {n:'payee',l:v=>v.type==='income'?'Received from':v.type==='bill'?'Name of the bill':v.type==='expense'?'Paid to':'Name',half:v=>v.type!=='bill',list:1},
   {n:'pays',l:'This pays',o:[['','']],when:v=>v.type==='bill'&&v.when==='paid'&&!v._edit&&payable(v.payee).length>0},
   {n:'amount',l:'Amount',num:1,big:1,neg:v=>v.type==='adjust',hint:v=>(unitOf(v.acct)?uname(unitOf(v.acct)):'')+(v.type==='adjust'?', + or −':'')},
   {n:'catE',l:'Category',pick:'tiles',o:opts(tileOpts('expense'),'Uncategorised'),when:v=>v.type==='expense'||v.type==='bill',add:1},
   {n:'newE',l:'Name of the new category',when:v=>(v.type==='expense'||v.type==='bill')&&form.fresh},
   {n:'catI',l:'Category',pick:'tiles',o:opts(tileOpts('income'),'Uncategorised'),when:v=>v.type==='income',add:1},
   {n:'newI',l:'Name of the new category',when:v=>v.type==='income'&&form.fresh},
   {n:'acct',l:v=>v.type==='transfer'?'From account':'Account',half:1,o:acctOpts()},
   {n:'to',l:'To account',half:1,o:opts(acctOpts(),'Choose'),when:v=>v.type==='transfer'},
   {n:'toAmount',l:'Amount received',num:1,hint:v=>unitOf(v.to)?uname(unitOf(v.to)):'',when:v=>v.type==='transfer'&&v.to&&unitOf(v.to)!==unitOf(v.acct)},
   {n:'cost',l:'What you paid for each, in EGP (optional)',num:1,when:v=>v.type==='adjust'&&unitOf(v.acct)&&unitOf(v.acct)!=='EGP'},{n:'date',l:v=>v.type!=='bill'||v._edit||v.when==='paid'?'Date':v.when==='later'?'Due on':'Next due',half:1,t:'date'},
   {n:'every',l:'Repeats',o:everyOpts(),when:v=>v.type==='bill'&&v.when==='repeat'&&!v._edit},
   {n:'note',l:'Note',half:v=>v.type!=='transfer'&&v.type!=='bill'},{n:'ref',l:'Customer or invoice number (optional)',when:v=>v.type==='bill'}],
  save:async(v,id,init)=>{
   const bill=v.type==='bill',out=[];if(bill)v.type='expense';
   const amount=v.type==='adjust'?num(v.amount):pos(v.amount,'Amount','amount');need(amount,'Enter an amount other than zero.','amount');dateOk(v.date);need(byId('accounts',v.acct),'Choose an account.','acct');if(bill)need(v.payee.trim(),'Give the bill a name, such as Electricity.','payee');
   const p={type:v.type,amount,acct:v.acct,date:v.date,cat:(v.type==='expense'?v.catE:v.type==='income'?v.catI:'')||null,payee:v.payee.trim(),note:v.note.trim(),to:null,toAmount:null,cost:v.type==='adjust'?costOf(v.cost):null,bill:bill&&!id.startsWith('r-')?true:null,ref:bill&&v.ref.trim()||null};
   if(v.type==='transfer'){need(byId('accounts',v.to),'Choose the account that receives it.','to');need(v.to!==v.acct,'Choose two different accounts.','to');p.to=v.to;p.toAmount=unitOf(v.to)===unitOf(v.acct)?amount:pos(v.toAmount,'Amount received','toAmount')}
   const k=v.type==='expense'?'newE':'newI';
   if(form.fresh&&(v.type==='expense'||v.type==='income')){const name=v[k].trim();need(name,'Type a name, or choose a category above.',k);
    p.cat=live(S.cats).find(c=>c.type===v.type&&c.name.toLowerCase()===name.toLowerCase())?._id;if(!p.cat){p.cat=uid();out.push(await save('cats',p.cat,{name,type:v.type,limits:{}}))}}
   remember('acct',v.acct);
   if(bill&&!init._edit&&v.when!=='paid'){const once=v.when==='later';out.push(await save('recur',id,{name:p.payee,type:'expense',amount,acct:v.acct,cat:p.cat,every:once?'year':v.every,next:v.every==='workday'&&!once?workdayFrom(v.date):v.date,day:Number(v.date.slice(8)),once:once||null,end:once?v.date:null,note:p.note||null,ref:p.ref}));return out}
   if(bill&&!init._edit&&v.pays)return[...out,...await payBill(byId('recur',v.pays),{amount,date:v.date,acct:v.acct,cat:p.cat,note:p.note,ref:p.ref})];
   out.push(await save(findCol('tx',id),id,p));return out}},
 accounts:{title:v=>v._edit?'Edit account':'Add account',del:1,init:r=>r||{unit:'EGP',openDate:today(),opening:'0'},
  fields:v=>[{n:'name',l:'Name'},{n:'unit',l:'Held in',o:Object.entries(UNITS),off:v._edit},{n:'opening',l:'Opening balance (negative for a debt)',num:1,neg:()=>true},{n:'openDate',l:'Opening date',t:'date'},{n:'cost',l:'What you paid for each, in EGP (optional, shows your gain)',num:1,when:x=>x.unit!=='EGP'},{n:'note',l:'Note'}],
  save:async(v,id)=>{need(v.name.trim(),'Give the account a name.','name');const o=num(v.opening);need(!isNaN(o),'Opening balance must be a number.','opening');dateOk(v.openDate,'openDate');
   return[await save('accounts',id,{name:v.name.trim(),unit:v.unit,opening:o,openDate:v.openDate,cost:costOf(v.cost),note:v.note.trim()})]}},
 count:{title:()=>'Correct the balance',init:r=>({...r,acct:r._id,actual:'',note:''}),
  fields:v=>[{n:'actual',l:'Balance you counted or see at the bank',num:1,hint:()=>v.name+'. The app says '+qty(balance(byId('accounts',v.acct)),v.unit)},{n:'note',l:'Reason'}],
  save:async(v,id,init)=>{const n=num(v.actual);need(!isNaN(n),'Enter the real balance.','actual');const diff=round(n-balance(byId('accounts',init.acct)));need(diff,'It already matches. Nothing to record.','actual');
   return[await save(txCol(),id,{type:'adjust',amount:diff,acct:init.acct,date:today(),cat:null,payee:'Balance check',note:v.note.trim(),to:null,toAmount:null})]}},
 prices:{title:v=>v._edit?'Edit price':'Update price',del:1,init:r=>r?._edit===undefined&&r?.price?r:{unit:r?.unit||'EUR',date:today(),price:'',source:''},
  fields:v=>[{n:'unit',l:'Currency or metal',o:PRICED.map(u=>[u,UNITS[u]]),off:v._edit},{n:'price',l:'EGP for one unit (one gram for gold)',num:1},{n:'date',l:'Price date',t:'date'},{n:'source',l:'Where this price came from'}],
  save:async(v,id,init)=>{const n=pos(v.price,'Price','price');dateOk(v.date);const unit=v.unit||init.unit,out=[];
   // A price typed for today would be replaced by the next live one, so it switches that unit to your own price.
   if(!init._edit&&v.date===today())out.push(await save('rates',unit,{unit,mode:'manual',deleted:false}));
   out.push(await save('prices',id,{unit,price:n,date:v.date,source:v.source.trim(),at:byId('prices',id)?.at||stampFor(unit,v.date)}));return out}},
 cats:{title:v=>v._edit?'Edit category':'Add category',del:1,init:r=>r?{...r,limit:limitFor(r,today().slice(0,7))||''}:{type:'expense'},
  fields:v=>[{n:'name',l:'Name'},{n:'type',l:'Type',o:[['expense','Spending'],['income','Income']],off:v._edit},{n:'limit',l:'Monthly limit in EGP, from this month on',num:1,when:v=>v.type==='expense'}],
  save:async(v,id)=>{need(v.name.trim(),'Give the category a name.','name');const n=v.type==='expense'&&v.limit.trim()?num(v.limit):0;need(n>=0,'The limit must be a number.','limit');
   const r=byId('cats',id),limits={...(r?.limits||{})},m=today().slice(0,7);if(n!==(r?limitFor(r,m):0))limits[m]=n;
   return[await save('cats',id,{name:v.name.trim(),type:v.type,limits})]}},
 recur:{title:v=>v._edit?v.type==='income'?'Edit income':'Edit bill':'Add bill or income',del:1,init:r=>r?{...r,every:r.once?'once':r.every,vary:r.vary?'1':'',ends:r.of?'count':r.end&&!r.once?'date':'',nr:r.of?String(r.of-dues(r,r.end).length+1):'',catE:r.type==='expense'?r.cat:'',catI:r.type==='income'?r.cat:''}:{type:'expense',every:'month',next:today(),acct:live(S.accounts)[0]?._id},
  fields:()=>[{n:'name',l:'Name'},{n:'type',l:'Type',o:[['expense','Bill or spending'],['income','Income']]},{n:'amount',l:'Amount',num:1,hint:v=>(unitOf(v.acct)?uname(unitOf(v.acct)):'')+(v.vary?', about':'')},{n:'vary',l:'The amount is',o:[['','The same each time'],['1','Different each time: ask me when I pay']],when:v=>v.every!=='once'},{n:'acct',l:'Account',o:acctOpts()},
   {n:'catE',l:'Category',o:opts(catOpts('expense'),'Uncategorised'),when:v=>v.type==='expense'},{n:'catI',l:'Category',o:opts(catOpts('income'),'Uncategorised'),when:v=>v.type==='income'},
   {n:'every',l:'Repeats',o:[...everyOpts(),['once','Does not repeat']],hint:v=>{const n=num(v.amount);return EVERY[v.every]&&v.every!=='month'&&n>0?'about '+qty(Math.round(n*EVERY[v.every][2]/12),unitOf(v.acct)||'EGP')+' a month':''}},{n:'next',l:v=>v.every==='once'?'Due on':'Next due',t:'date'},
   {n:'ends',l:'Ends',more:1,o:[['','Never'],['count','After a number of payments'],['date','On a date']],when:v=>v.every!=='once'},
   {n:'of',l:'Payments in all',more:1,num:1,half:1,when:v=>v.every!=='once'&&v.ends==='count'},{n:'nr',l:'The next one is number',more:1,num:1,half:1,when:v=>v.every!=='once'&&v.ends==='count'},
   {n:'end',l:'Last payment on or before',more:1,t:'date',when:v=>v.every!=='once'&&v.ends==='date'},
   {n:'firm',l:v=>v.type==='income'?'Who pays you':'Company',more:1},{n:'ref',l:'Customer or contract number',more:1},{n:'note',l:'Note',more:1}],
  save:async(v,id)=>{need(v.name.trim(),'Give it a name.','name');const amount=pos(v.amount,'Amount','amount');dateOk(v.next,'next');need(byId('accounts',v.acct),'Choose an account.','acct');const old=byId('recur',id),once=v.every==='once';if(v.every==='workday')v.next=workdayFrom(v.next);
   const r={every:once?'year':v.every,next:v.next,day:old?.next===v.next?old.day:Number(v.next.slice(8))},count=!once&&v.ends==='count';let end=once?v.next:null,of=null;
   if(count){of=num(v.of);const nr=v.nr.trim()?num(v.nr):1;need(Number.isInteger(of)&&of>0&&of<=1000,'Type how many payments there are in all, such as 12.','of');need(Number.isInteger(nr)&&nr>0&&nr<=of,'This must be a number from 1 to '+of+'.','nr');end=nth(r,of-nr+1)}
   else if(!once&&v.ends==='date'){dateOk(v.end,'end');need(v.end>=v.next,'This is before the next payment.','end');end=v.end}
   return[await save('recur',id,{name:v.name.trim(),type:v.type,amount,acct:v.acct,cat:(v.type==='expense'?v.catE:v.catI)||null,...r,once:once||null,end,of,vary:!once&&v.vary?true:null,firm:v.firm.trim()||null,ref:v.ref.trim()||null,note:v.note.trim()||null})]}},
 pay:{title:v=>(v.type==='income'?'Record ':'Pay ')+v.name,init:x=>x,
  fields:v=>[{n:'amount',l:v.type==='income'?'Amount received':'Amount paid',num:1,big:1,hint:x=>uname(unitOf(x.acct)||'EGP')},{n:'acct',l:'Account',o:acctOpts()},{n:'date',l:'Date',t:'date'},{n:'note',l:'Note'}],
  save:async(v,id,init)=>{const amount=pos(v.amount,'Amount','amount');dateOk(v.date);need(byId('accounts',v.acct),'Choose an account.','acct');const r=byId('recur',init.bill);need(r&&!r.deleted&&r.next===init.due,'This one is already recorded. Close the form and look again.');
   return payBill(r,{amount,date:v.date,acct:v.acct,cat:r.cat,note:v.note.trim(),ref:null})}},
 rates:{title:v=>UNITS[v.unit]+' price',init:x=>({...x,deduct:String(x.deduct??prices.deduct(x.unit)),own:''}),
  fields:v=>[{n:'mode',l:'Use',o:[['live','The lowest price (cautious)'],...(v.unit==='G24'?[['edahab','What gold shops pay (eDahab)']]:['EUR','USD'].includes(v.unit)?[['bank','What Egyptian banks pay']]:[]),['manual','My own price']]},
   {n:'deduct',l:'Take off, in EGP',num:1,when:v=>v.mode!=='manual',hint:v=>{const n=num(v.deduct),q=isNaN(n)?null:prices.quote(v.unit,{mode:v.mode,deduct:n});return q?'gives '+nf(q.price)+' EGP':''}},
   {n:'own',l:'EGP for one unit (one gram for gold)',num:1,when:v=>v.mode==='manual'}],
  save:async(v,id,init)=>{const u=init.unit,own=v.mode==='manual'?pos(v.own,'Price','own'):0,deduct=num(v.deduct);need(deduct>=0,'The amount to take off must be zero or more.','deduct');
   if(v.mode!=='manual')need((prices.quote(u,{mode:v.mode,deduct})?.price??1)>0,'That takes off more than the price itself.','deduct');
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
  save:async(v,id,init)=>{dateOk(v.date);const a=byId('accounts',v.acct),b=byId('accounts',v.to);need(a&&b&&a!==b,'Choose two different accounts.','to');
   const amount=pos(v.amount,'The amount','amount'),toAmount=pos(v.toAmount,'What you received','toAmount');
   const out=[await save(findCol('tx',id),id,{type:'transfer',amount,acct:a._id,date:v.date,cat:null,payee:(a.unit==='EGP'?'Bought ':'Sold ')+(a.unit==='EGP'?b:a).name,note:v.note.trim(),to:b._id,toAmount,cost:null})];
   if(init.move)out.push(await save('moves',init.move,{done:v.date},'Made'));return out}},
 moves:{title:v=>v._edit?'Edit planned move':'Plan a move',del:1,init:x=>x||{},
  fields:v=>[{n:'acct',l:'From',o:opts(acctOpts(),'Choose')},{n:'to',l:'To',o:opts(acctOpts(),'Choose')},{n:'amount',l:'Amount to move',num:1,hint:v=>unitOf(v.acct)?uname(unitOf(v.acct)):''},{n:'by',l:'By date (optional)',t:'date'},
   {n:'want',l:v=>(unitOf(v.acct)==='EGP'?'Buy when one costs this or less':'Sell when one is worth this or more')+', EGP (optional)',num:1}],
  save:async(v,id)=>{need(byId('accounts',v.acct)&&byId('accounts',v.to),'Choose both accounts.',v.acct?'to':'acct');need(v.acct!==v.to,'Choose two different accounts.','to');
   return[await save('moves',id,{acct:v.acct,to:v.to,amount:pos(v.amount,'Amount','amount'),by:v.by||null,want:v.want.trim()?pos(v.want,'Price','want'):null})]}},
 plan:{title:()=>'How you want your money divided',init:x=>x||{},
  fields:()=>[{n:'gold',l:'Gold, %',num:1},{n:'fx',l:'Foreign currency, %',num:1},{n:'cash',l:'Egyptian pounds, %',num:1},{n:'months',l:'Months of spending to keep in cash (optional)',num:1}],
  save:async(v,id)=>{const n=k=>v[k].trim()?num(v[k]):null,g=['gold','fx','cash'].map(n),m=n('months');need(m===null||m>=0,'Months must be a number.','months');
   if(g.some(x=>x!==null))need(g.every(x=>x===null||x>=0)&&round(g.reduce((s,x)=>s+(x||0),0),2)===100,'The three shares must add up to 100.','cash');
   return[await save('plan','main',{gold:g[0],fx:g[1],cash:g[2],months:m})]}},
 zakat:{title:()=>'Your zakat day',init:x=>({...x,kind:x?.start?'first':x?.hday?'hijri':'solar',on:x?.solar?zakatYears().next.date:'',hday:String(x?.hday||''),hmonth:String(x?.hmonth||''),from:x?.start||'',debt:x?.debt?String(x.debt):'',need:x?.need?String(x.need):''}),
  fields:()=>[{n:'kind',l:'When do you pay zakat?',o:[['solar','The same date every year'],['hijri','The same Hijri day every year'],['first','I have not paid it before']]},
   {n:'on',l:'Your next zakat day',t:'date',when:v=>v.kind==='solar',hint:v=>/^\d{4}-\d\d-\d\d$/.test(v.on)?showH(hijri(v.on)):''},
   {n:'hday',l:'Hijri day',o:opts(Array.from({length:30},(_,i)=>[String(i+1),String(i+1)]),'Choose'),when:v=>v.kind==='hijri',hint:()=>'today is '+showH(hijri(today()))},{n:'hmonth',l:'Hijri month',o:opts(HM.map(([e,a],i)=>[String(i+1),e+' '+a]),'Choose'),when:v=>v.kind==='hijri'},
   {n:'from',l:'The day your savings first reached the minimum, about',t:'date',when:v=>v.kind==='first',hint:v=>/^\d{4}-\d\d-\d\d$/.test(v.from)?showH(hijri(v.from)):''},
   {n:'debt',l:'Debts you must pay now, in EGP (optional)',num:1},{n:'need',l:'Saved for a basic need, such as a family home or marriage, in EGP (optional)',num:1}],
  save:async v=>{const n=(k,l)=>{const x=v[k].trim()?num(v[k]):0;need(x>=0,l+' must be a number.',k);return x},day={solar:null,hday:null,hmonth:null,start:null};
   if(v.kind==='solar'){dateOk(v.on,'on');day.solar=v.on.slice(5)==='02-29'?'02-28':v.on.slice(5)}
   else if(v.kind==='hijri'){need(v.hday&&v.hmonth,'Choose the Hijri day and month.',v.hday?'hmonth':'hday');day.hday=Number(v.hday);day.hmonth=Number(v.hmonth)}
   else{dateOk(v.from,'from');need(v.from<=today(),'This day cannot be in the future.','from');const h=hijri(v.from);day.hday=h.d;day.hmonth=h.m;day.start=v.from}
   return[await save('plan','zakat',{...day,debt:n('debt','Debts'),need:n('need','The amount saved for a need')})]}},
 zsal:{title:()=>'Salary and margin',at:'margin',init:x=>({...x,way:x?.way||'all',pay:String(x?.pay||Math.round(yearly('income')/12)||''),used:x?.used?String(x.used):'',margin:String(x?.margin??5)}),
  fields:()=>[{n:'way',l:'What you saved from the last 12 salaries',o:[['all','Count it (Dar al-Ifta)'],['old','Leave it out for a year']]},
   {n:'pay',l:'Your salary a month, about, in EGP',num:1},{n:'used',l:'What you spend of it a month, about, in EGP',num:1},{n:'margin',l:'Margin added to the zakat, in %',num:1}],
  preview:v=>{const n=k=>num(v[k])||0,d=zDate(),s=zakatStatement(d),o={...zk(),way:v.way,pay:n('pay'),used:n('used'),margin:n('margin')},x=zakatSum(s.all,s.min,o);
   return`Total on ${showD(d)}: ${egp(s.all)}<br>${x.own?`Saved from 12 salaries: −${egp(x.young)}<br>`:''}Zakat${o.margin?' with the margin':''}: <b>${egp(x.due)}</b>${x.own&&o.pay&&!o.used?'<br><br>'+NOSPEND:''}`},
  save:async v=>{const n=(k,l)=>{const x=v[k].trim()?num(v[k]):0;need(x>=0,l+' must be a number.',k);return x},pay=n('pay','The salary'),used=n('used','The spending'),margin=n('margin','The margin');
   need(v.way!=='old'||pay>0,'Enter your salary.','pay');need(used<=pay,'The spending cannot be more than the salary.','used');need(margin<=100,'The margin must be between 0 and 100.','margin');
   return[await save('plan','zakat',{way:v.way,pay,used,margin})]}},
 zyear:{title:v=>'Zakat for '+v.y,at:'gram',init:x=>({...x,gram:String(round(zakatPrice('G21')||0,2)||'')}),
  fields:()=>[{n:'gram',l:'Announced price of one gram of 21K gold, without workmanship, in EGP',num:1}],
  preview:v=>{const g=num(v.gram);if(!(g>0))return'Type the price of a gram to work it out.';const x=zakatOf(v.date,g);return`Counted on ${showD(v.date)}: <b>${egp(x.total)}</b>${x.own?`, without ${egp(x.young)} saved from the last 12 salaries`:''}<br>Minimum: ${egp(x.min)}<br>${x.due?`Zakat${x.due>x.plain?' with the margin':''}: <b>${egp(x.due)}</b>`:'Below the minimum, so nothing is due.'}`},
  save:async(v,id,init)=>{const g=pos(v.gram,'The price','gram'),x=zakatOf(init.date,g);need(x.ok,'A price is missing. Add it in Accounts, Prices first.');
   return[await save('plan','zakat-'+init.y,{y:init.y,date:init.date,gram:g,total:Math.round(x.total),min:Math.round(x.min),young:x.own?x.young:0,due:x.due,deleted:false})]}},
 newkey:{title:()=>'Paste a new GitHub key',init:()=>({}),fields:()=>[{n:'key',l:'GitHub key',t:'password'}],save:async v=>{need(v.key.trim(),'Paste the key first.','key');await store.newToken(v.key);setTimeout(()=>toast('New key saved on this device'));return[]}},
 goals:{title:v=>v._edit?'Edit goal':'Add goal',del:1,init:r=>r||{acct:''},
  fields:()=>[{n:'name',l:'Name'},{n:'target',l:'Target in EGP',num:1},{n:'acct',l:'Measured by',o:opts(acctOpts(),'Total net worth')},{n:'by',l:'Target date (optional)',t:'date'}],
  save:async(v,id)=>{need(v.name.trim(),'Give the goal a name.','name');return[await save('goals',id,{name:v.name.trim(),target:pos(v.target,'Target','target'),acct:v.acct||null,by:v.by||null})]}}
};
let form=null; // {kind,id,edit,init,rec}
const recall=k=>{try{return localStorage.getItem('bt-'+k)}catch{return null}};
const remember=(k,v)=>{try{localStorage.setItem('bt-'+k,v)}catch{}};
hid=recall('hide')==='1';
const label=(f,v)=>typeof f.l==='function'?f.l(v):f.l;
// What you typed and did not save. It is kept encrypted on this device, so a closed or reloaded app does not lose it.
// How much of the window the phone's keyboard covers, so a form can be scrolled clear of it.
const keyboard=()=>{const v=window.visualViewport;$('dlg').style.setProperty('--kb',(v&&v.scale<1.01?Math.max(0,Math.round(innerHeight-v.height-v.offsetTop)):0)+'px')};
window.visualViewport?.addEventListener('resize',keyboard);
let draft=null,usualNow=[];
function openForm(kind,rec,kept){
  const d=F[kind],edit=kept?kept.edit:!!rec&&!['count','trade','zyear','pay'].includes(kind)&&!(kind==='prices'&&!rec.price);
  const init=kept?kept.init:JSON.parse(JSON.stringify(d.init(rec)||{}));if(edit)init._edit=true;
  form=kept?{...kept}:{kind,id:edit?rec._id:uid(),edit,init,rec:edit?structuredClone(rec):null};draft=null;store.draft(null);
  const field=f=>{const x=init[f.n]??'',a=`id="i-${f.n}" name="${f.n}" ${f.off?'disabled':''}`;
    const e=f.o?`<select ${a} ${f.pick?'hidden':''}>${f.o.map(([k,l])=>`<option value="${esc(k)}" ${k===x?'selected':''}>${esc(l)}</option>`).join('')}</select>`:`<input ${a} type="${f.t||'text'}" ${f.big?'class="hero" autofocus placeholder="0" enterkeyhint="done"':''} ${f.list?'list="payees" autocomplete="off"':''} ${f.num?'inputmode="decimal" autocomplete="off"':''} value="${esc(x)}">`;
    // A choice shown as buttons: they set the hidden list, so saving works the same way.
    if(f.pick)return`<div class="pick-field" data-f="${f.n}" role="group" aria-labelledby="l-${f.n}"><span class="lab ${f.pick==='tabs'?'quiet':''}" id="l-${f.n}"></span>${e}<div class="${f.pick}">${f.o.filter(([k])=>k).map(([k,l])=>`<button type="button" data-act="pick" data-f="${f.n}" data-id="${esc(k)}">${f.pick==='tiles'?icon(l,f.n==='catI')+`<span>${esc(l)}</span>`:esc(l)}</button>`).join('')}${f.add?`<button type="button" data-act="newcat" aria-pressed="false"><span class="ic">${SVG('M12 5v14M5 12h14')}</span><span>New</span></button>`:''}</div></div>`;
    return`<label data-f="${f.n}" class="${f.half?'half':''}"><span class="lab"></span>${e}</label>`},more=d.fields(init).filter(f=>f.more);form.more||=more.some(f=>init[f.n]);
  $('form').className=d.quick?'quick-form':'';usualNow=kind==='tx'&&!edit?usual():[];
  $('form').innerHTML=`<div class="top"><button type="button" class="link" data-act="close">Cancel</button><h2 id="dlg-t">${esc(d.title(init))}</h2><button class="go" type="submit">Save</button></div>`+d.fields(init).map(f=>field(f)+(f.n==='type'&&usualNow.length?`<div id="usual" class="chips" role="group" aria-label="Your usual entries">${usualNow.map((x,i)=>`<button type="button" data-act="usual" data-i="${i}">${esc(x.payee)}${x.amount?` <b>${esc(qty(x.amount,unitOf(x.acct)))}</b>`:''}</button>`).join('')}</div>`:'')+(d.preview&&f.n===(d.at||'toAmount')?'<p id="pre" class="pre" role="status"></p>':'')).join('')
    +(d.quick?`<datalist id="payees">${[...new Set(newest(txs()).map(t=>t.payee).filter(Boolean))].slice(0,60).map(p=>`<option value="${esc(p)}">`).join('')}</datalist>`:'')
    +(more.length?'<button type="button" class="link" data-act="moreform">More details</button>':'')+(kind==='tx'&&!edit?'<button type="button" class="link fixit" data-act="fixit">Correct a balance instead</button>':'')+`<p id="err" role="alert"></p>${edit&&d.del?'<button type="button" class="link bad del" data-act="del">Delete</button>':''}`;
  if(kept)for(const[k,v]of Object.entries(kept.vals)){const e=$('i-'+k);if(e)e.value=v}
  sync();if(!$('dlg').open)$('dlg').showModal();$('dlg').scrollTop=0;keyboard();
  [...$('form').elements].find(e=>e.name&&!e.disabled&&e.offsetParent)?.focus(); // the first field, not Cancel
}
const vals=()=>{const v={};for(const e of $('form').elements)if(e.name)v[e.name]=e.value;return v};
function sync(){plain(syncForm);$('form').querySelectorAll('[data-act=pick]').forEach(b=>b.setAttribute('aria-pressed',$('i-'+b.dataset.f).value===b.dataset.id));$('form').querySelectorAll('[data-act=newcat]').forEach(b=>b.setAttribute('aria-pressed',!!form.fresh))}
function syncForm(){const d=F[form.kind],v={...form.init,...vals()};for(const f of d.fields(v)){const l=$('form').querySelector(`[data-f=${f.n}]`);l.hidden=!!f.when&&!f.when(v)||!!f.more&&!form.more;if(f.show)for(const b of l.querySelectorAll('[data-act=pick]'))b.hidden=!f.show(b.dataset.id,v);if(f.half)l.classList.toggle('half',f.half===1||f.half(v));const h=f.hint?.(v);l.querySelector('.lab').textContent=label(f,v)+(h?' ('+h+')':'');if(f.neg)$('i-'+f.n).inputMode=f.neg(v)?'text':'decimal'}if(d.preview)$('pre').innerHTML=d.preview(v);d.sync?.(v);const m=$('form').querySelector('[data-act=moreform]');if(m)m.hidden=!!form.more;const c=$('form').querySelector('.fixit');if(c)c.hidden=v.type==='adjust'||v.type==='bill'}
$('form').addEventListener('input',e=>{if(!form)return;
  // A name used before brings back its category, unless you chose one yourself.
  if(form.kind==='tx'&&e.target.name==='payee'){const ty=$('i-type').value.replace('bill','expense'),c=$(ty==='income'?'i-catI':'i-catE'),p=e.target.value.trim().toLowerCase();
    if(ty!=='transfer'&&ty!=='adjust'&&!form.fresh&&(!c.value||form.guessed)){const t=p&&newest(txs()).find(t=>t.type===ty&&t.cat&&t.payee?.toLowerCase()===p),id=t&&byId('cats',t.cat)&&!byId('cats',t.cat).deleted?t.cat:'';if(id||form.guessed){c.value=id;form.guessed=!!id}}}
  sync()});
// The message stands under the field it is about.
function formError(e){
  const err=$('err'),x=e?.field&&$('i-'+e.field),box=x&&x.closest('[data-f]');clearError();
  if(box&&!box.hidden){box.after(err);x.setAttribute('aria-invalid','true');x.setAttribute('aria-describedby','err');x.focus()}else $('form').querySelector('.top').after(err);
  err.textContent=problem(e);
}
function clearError(){if($('err'))$('err').textContent='';$('form').querySelectorAll('[aria-invalid]').forEach(e=>{e.removeAttribute('aria-invalid');e.removeAttribute('aria-describedby')})}
let saving=false;
$('form').addEventListener('submit',e=>{e.preventDefault();if(!form||saving)return;
  const f=form,b=$('form').querySelector('.go'),wait=on=>{saving=on;b.textContent=on?'Saving…':'Save';b.setAttribute('aria-disabled',on);$('form').querySelector('.top .link').disabled=on};
  clearError();wait(true);
  run(async()=>{try{const r=(await F[f.kind].save(vals(),f.id,f.init)).filter(Boolean);wait(false);close(true);if(r.length)toast(f.edit?'Saved':'Added',r)}catch(x){wait(false);formError(x)}})});
let draftT;
const keepDraft=()=>{clearTimeout(draftT);draftT=setTimeout(()=>{if(form?.touched)store.draft(hold())},400)},hold=()=>form.kind==='newkey'?null:{...structuredClone(form),vals:vals()}; // never a GitHub key
$('form').addEventListener('input',()=>{if(form){form.touched=true;clearError();keepDraft()}});
// Closes the form. Without saving, what you typed can be brought back.
function close(saved){
  clearTimeout(draftT);const d=saved!==true&&form?.touched?hold():null;form=null;$('dlg').close();document.body.append($('toast'));draft=d;
  if(d)toast('Not saved.',null,{l:'Continue',f:()=>openForm(d.kind,d.rec,d)});else store.draft(null);
}
$('dlg').addEventListener('cancel',e=>{e.preventDefault();if(!saving)close()}); // the Escape key
$('dlg').addEventListener('close',()=>{if(!$('dlg').open)form=null}); // this event comes late: a new form may already be open
addEventListener('keydown',e=>{if(e.key==='Escape'&&saving)e.preventDefault()});

/* ---------- restoring a backup ---------- */
async function loadFile(f){
  await synced();need(f.size<2e7,'That file is too large.');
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
const estimate=(u,v,n)=>{const p=price(u,today()),b=buyPrice(v),x=p&&b?n*p/b:null;return x&&v==='EGP'?Math.round(x):x};
const signed=n=>(n>0?'+':n<0?'−':'')+egp(Math.abs(n));
const pct=(n,d)=>d>0?' ('+(n<0?'−':'+')+nf(Math.abs(n/d*100),1)+'%)':'';

/* ---------- views ---------- */
const btn=(act,txt,id,cls='')=>`<button class="${cls}" data-act="${act}" ${id?`data-id="${esc(id)}"`:''}>${txt}</button>`;
const filePick=t=>`<label class="file">${t}<input type="file" class="pick" accept=".json,application/json"></label>`;
function chart(cols){ // cols: [label, [[class,value]...], total]
  const max=Math.max(1,...cols.map(c=>c[2]));
  return`<div class="chart ${cols.length>6?'many dense':''}">${cols.map(([l,p,t])=>`<div title="${l}: ${egp(t)}"><b>${compact(t)}</b>${p.map(([k,v])=>`<i class="${k}" style="height:${Math.max(0,v)/max*78}%"></i>`).join('')}<span class="soft">${l}</span></div>`).join('')}</div>`}
// A small picture and a hue for a category, found from its name in English or Arabic. Other names get their first letter and a hue of their own.
const ICONS=[
 [/\bgas\b|fuel|petrol|benzin|بنزين|وقود/i,'M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M7 7h4v4H7zM14 12h2a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 3 0V9l-3-3',105],
 [/food|grocer|market|restaurant|lunch|dinner|breakfast|coffee|cafe|أكل|اكل|طعام|بقال|مطعم|قهوة/i,'M5 3v6a3 3 0 0 0 6 0V3M8 3v18M18 21V3c-2.5 1-4 4-4 8v2h4',65],
 [/transport|\bbus|metro|train|taxi|uber|مواصلات/i,'M5 17V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v11zM5 11h14M7.5 17v3M16.5 17v3M8.5 14h.01M15.5 14h.01',230],
 [/\bcar\b|garage|عربية|سيارة/i,'M4 17v-5l2-5.5h12l2 5.5v5zM4 12h16M6.5 17v2.5M17.5 17v2.5M7.5 14.5h.01M16.5 14.5h.01',205],
 [/travel|trip|flight|hotel|holiday|سفر/i,'M4 8h16v12H4zM9 8V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3M8.5 8v12M15.5 8v12',185],
 [/phone|mobile|internet|موبايل|نترنت|تليفون/i,'M8 2.5h8A1.5 1.5 0 0 1 17.5 4v16a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20V4A1.5 1.5 0 0 1 8 2.5zM11 18.5h2',262],
 [/electric|water|utilit|bill|كهرباء|مياه|فواتير/i,'M13 3 5 14h6l-1 7 8-11h-6z',90],
 [/rent|home|house|furniture|يجار|بيت|شقة/i,'M3 11 12 4l9 7v9h-6v-6H9v6H3z',40],
 [/health|doctor|medic|pharm|صحة|دكتور|دواء|صيدلية/i,'M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5z',8],
 [/family|kids|child|عائلة|ولاد/i,'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 20c0-3.3 2.5-5.5 5.5-5.5s5.5 2.2 5.5 5.5M15.5 11a2.7 2.7 0 1 0-1-5.2M17 14.7c2.2.5 3.5 2.4 3.5 5.3',335],
 [/leisure|\bfun\b|entertain|cinema|game|hobb|ترفيه|خروج/i,'M4 5h16v14H4zM8 5v14M16 5v14M4 9.7h4M4 14.3h4M16 9.7h4M16 14.3h4',305],
 [/shop|cloth|ملابس|تسوق/i,'M5 8h14l1 13H4zM9 8V7a3 3 0 0 1 6 0v1',350],
 [/educat|school|course|book|universit|study|تعليم|مدرسة|كورس|دروس/i,'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v18H6.5A2.5 2.5 0 0 1 4 18.5zM4 18.5A2.5 2.5 0 0 1 6.5 16H20',145],
 [/^other\b|أخرى|اخرى/i,'M4 4h8l8.5 8.5-8 8L4 12zM8 8h.01'],
 [/gift|charit|donat|zakat|هدية|هدايا|صدقة|زكاة/i,'M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C10 3 6 4 7 7M12 7c2-4 6-3 5 0',20],
];
const SVG=d=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const PIC={money:'M3 6.5h18v11H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6.5 12h.01M17.5 12h.01',swap:'M4 8h15l-3.5-3.5M20 16H5l3.5 3.5',fix:'M4 20h4L19 9l-4-4L4 16z',none:'M4 4h8l8.5 8.5-8 8L4 12zM8 8h.01',out:'M7 17 17 7M8.5 7H17v8.5',in:'M17 7 7 17M15.5 17H7V8.5'};
const known=name=>ICONS.find(([r])=>r.test(name));
const hue=(name,income)=>{const x=known(name);if(x)return x[2];if(income)return 155;return name?[...name].reduce((n,c)=>(n*31+c.codePointAt(0))%360,7):undefined};
const tint=(name,income)=>{const h=hue(name,income);return h===undefined?'':` c" style="--h:${h}`}; // goes inside a class attribute
// An account shows the colour its money has on Home.
const acctIcon=a=>`<span class="ic box-${group(a.unit)}">${isGold(a.unit)?'Au':{EGP:'E£',EUR:'€',USD:'$',GBP:'£'}[a.unit]||a.unit.slice(0,2)}</span>`;
const kindIcon=k=>{const u=[...new Set(live(S.accounts).filter(a=>group(a.unit)===k&&balance(a)>0).map(a=>a.unit))];return`<span class="ic box-${k}">${k==='gold'?'Au':k==='cash'?'E£':{EUR:'€',USD:'$',GBP:'£'}[u.length===1&&u[0]]||'€$'}</span>`};
const unit=s=>s.replace(/ EGP$/,' <small>EGP</small>'); // the number is what counts
const icon=(name,income)=>{const x=known(name);return`<span class="ic${tint(name,income)}">${x?SVG(x[1]):income?SVG(PIC.money):name?esc([...name.trim()][0].toUpperCase()):SVG(PIC.none)}</span>`};
const txIcon=t=>t.type==='transfer'?`<span class="ic">${SVG(PIC.swap)}</span>`:t.type==='adjust'?`<span class="ic">${SVG(PIC.fix)}</span>`:icon(t.cat?cname(t.cat):'',t.type==='income');
// The whole row opens the entry.
function txRow(t){
  const u=unitOf(t.acct)||'EGP',v=unitOf(t.to)||'EGP',n=t.type==='expense'?-t.amount:t.amount,sg=n=>n<0?'−':'+';
  const name=t.payee||(t.type==='transfer'?'Transfer':t.type==='adjust'?'Correction':cname(t.cat));
  const sub=[t.type==='transfer'?aname(t.acct)+' to '+aname(t.to):t.type==='adjust'?'Correction, '+aname(t.acct):(t.payee?cname(t.cat)+', ':'')+aname(t.acct),t.note].filter(Boolean).join('. ');
  const amt=t.type!=='transfer'?(t.type==='income'?'<span class="up">':'<span>')+esc(sg(n)+qty(Math.abs(n),u))+'</span>':u===v?esc(qty(t.amount,u)):`${esc('−'+qty(t.amount,u))}<div class="small">${esc('+'+qty(t.toAmount,v))}</div>`;
  return`<li><button class="entry" data-act="edit-tx" data-id="${esc(t._id)}">${txIcon(t)}<span class="main">${esc(name)}<span class="small">${esc(sub)}</span></span><span class="amt">${amt}</span></button></li>`}
const dayName=d=>d===today()?'Today':d===plusDays(today(),-1)?'Yesterday':parseD(d).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',...(d.slice(0,4)===today().slice(0,4)?{}:{year:'numeric'})});
// Entries under one heading a day, with what that day cost. Totals come from the whole list, even when only part of it is shown.
function days(a,all=a){
  const cost={};for(const t of all)if(t.type==='expense')cost[t.date]=(cost[t.date]||0)+inEgp(t);
  let d='',h='';for(const t of a){if(t.date!==d){h+=(d?'</ul>':'')+`<h3 class="day"><span>${dayName(t.date)}</span>${cost[t.date]?`<span>${egp(cost[t.date])} spent</span>`:''}</h3><ul class="list entries">`;d=t.date}h+=txRow(t)}
  return h+(d?'</ul>':'')}
const newest=a=>[...a].sort((x,y)=>(y.date+(y.log?.[0]?.t||'')).localeCompare(x.date+(x.log?.[0]?.t||'')));
function dueList(){const h=ymd(new Date(Date.now()+7*864e5));return live(S.recur).filter(r=>!over(r)&&r.next<=(/day$/.test(r.every)?today():r.once?plusDays(today(),31):h)).sort((a,b)=>a.next.localeCompare(b.next))}
const soonD=d=>d.slice(0,4)===today().slice(0,4)?showD(d).slice(0,-5):showD(d); // the year only when it is another one
let moreDo=''; // the bill whose other choices are shown
const dueRow=r=>{const n=dues(r,today()).length,late=r.next<today(),day=/day$/.test(r.every),on=moreDo===r._id;
  const text=n>1?n+' not recorded, since '+soonD(r.next):late?'Not recorded for '+soonD(r.next):r.next===today()?'Due today':'Due '+soonD(r.next);
  return`<li class="do">${icon(r.cat?cname(r.cat):r.name,r.type==='income')}<div class="main">${esc(r.name)}, <b>${esc(qty(r.amount*Math.max(1,n),unitOf(r.acct)||'EGP'))}</b><div class="small ${late&&!day?'bad':''}">${text}</div></div> ${n>1&&!r.vary?btn('postall','Record all',r._id):btn('post','Record',r._id)}<button class="round" data-act="moredo" data-id="${esc(r._id)}" aria-expanded="${on}" aria-label="More for ${esc(r.name)}">${SVG(on?'M6 15l6-6 6 6':'M6 9l6 6 6-6')}</button>${on?`<div class="row">${n>1&&!r.vary?btn('post','Record one',r._id):''}${r.vary?'':btn('pay','Another amount',r._id)}${btn('skip',n>1?'Skip one':'Skip',r._id)}<a class="btn" href="#bill/${esc(r._id)}">Details</a></div>`:''}</li>`};
// Everything that waits for you, the urgent things first. Red is only for a real problem.
function todoList(w,sp,caps){
  const m=today().slice(0,7),out=[],row=(pic,t,s,b='',bad)=>out.push(`<li class="do"><span class="ic ${bad?'alarm':''}">${SVG(pic)}</span><div class="main">${esc(t)}<div class="small ${bad?'bad':''}">${esc(s)}</div></div>${b}</li>`),WARN='M12 4 2.5 20h19zM12 10v4.5M12 17.5h.01',CLOCK='M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2';
  w.missing.forEach(u=>row(WARN,UNITS[u]+' has no price','It is left out of these totals.',btn('price','Add price',isGold(u)?'G24':u),1));
  const due=dueList(),late=due.filter(r=>r.next<=today()),soon=due.filter(r=>r.next>today()),zd=zakatDue();
  if(zd)out.push(zd);out.push(...late.map(dueRow));
  live(S.moves).filter(x=>!x.done).forEach(x=>{const k=moveState(x);if(k.ready&&(x.want||x.by))row(PIC.swap,k.name,k.text,btn('domove','Do it',x._id))});
  caps.filter(c=>(sp.by[c._id]||0)>limitFor(c,m)).forEach(c=>out.push(`<li class="do">${icon(c.name)}<div class="main">${esc(c.name)} is over its limit<div class="small bad">${egp(sp.by[c._id]-limitFor(c,m))} over</div></div><button data-act="cat" data-id="${esc(c._id)}">See</button></li>`));
  forgotten().forEach(({k,t})=>out.push(`<li class="do">${icon(t.cat?cname(t.cat):t.payee)}<div class="main">${esc(t.payee)}, paid three months in a row<div class="small">Plan it as a bill, and the app reminds you?</div></div>${btn('makebill','Plan it',k)}<button class="round" data-act="nobill" data-id="${esc(k)}" aria-label="Not a bill: ${esc(t.payee)}">${SVG('M7 7l10 10M17 7 7 17')}</button></li>`));
  [...new Set(live(S.accounts).filter(a=>a.unit!=='EGP').map(a=>isGold(a.unit)?'G24':a.unit))].forEach(u=>{const p=priceRec(u,today());if(p&&!liveQuote(u)&&(parseD(today())-parseD(p.date))/864e5>7)row(CLOCK,UNITS[u]+' price is old','From '+showD(p.date)+'.',btn('price','Update',u))});
  const s=prices.status();if(s.published&&Date.now()-new Date(s.published)>36e5*12)row(CLOCK,'Egyptian prices are old','From '+tm(s.published)+'. GitHub is late with collecting them.'); // up to 10.5 hours is normal
  return out.concat(soon.map(dueRow));
}
// Home: one line on what is left when every limit is used up this month.
function limitLine(){
  const a=ahead(0);if(!a.any)return'';const x=a.limits[0];
  return`<div class="card flush"><ul class="list entries"><li><a class="entry" href="#plan/forecast"><span class="main">If you use up every limit this month<span class="small">${x.left<0?`${about(-x.left)} EGP more than your income`:about(x.left)+' EGP of its income left over'}. Net worth then ${about(x.total)} EGP</span></span>${CHEV}</a></li></ul></div>`;
}
// Home: what can be spent until the next salary.
function payCard(){
  const x=untilPay();
  if(!x)return recur('income').length?'':`<div class="head"><h2>Until your salary</h2></div><div class="card"><p class="soft">Add your salary, and this shows what you can spend until the next one.</p><div class="row" style="margin-top:12px">${btn('recur','Add salary','income')}</div></div>`;
  const row=(l,v)=>line(l,[v]);
  return`<div class="head"><h2>Until your salary, ${soonD(x.next)}</h2></div><div class="card"><p class="big spent ${x.left<0?'bad':''}">${unit(egp(Math.abs(x.left)))}</p><p>${x.left<0?'more than your salary covers. It comes from your savings.':`left to spend, <b>${egp(Math.floor(x.left/x.days))} a day</b> for ${x.days} ${x.days===1?'day':'days'}`}</p>
  <details><summary>How this is worked out</summary><table><tbody>${row(x.part?'Your salary, the part since '+soonD(x.start):esc(x.r.name)+' of '+soonD(x.start),egp(x.pay))}${row('Spent since then',signed(-x.spent))}${row('Bills still to come',signed(-x.bills))}</tbody></table><p class="small" style="margin-top:8px">Savings are not counted, and zakat is left out.</p></details></div>`;
}
// Categories as bars, the largest first. A tap opens their entries of this month.
const catBars=cats=>`<ul class="list entries" style="margin-top:14px">${cats.map(([id,v])=>`<li><button class="entry" data-act="cat" data-id="${esc(id)}">${icon(id?cname(id):'')}<span class="main">${esc(cname(id))}<span class="bar"><i class="${tint(id?cname(id):'')||'" style="'};width:${v/cats[0][1]*100}%"></i></span></span><span class="amt">${egp(v)}</span></button></li>`).join('')}</ul>`;
const tm=x=>x?new Date(x).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'never';
function livePanel(){
  const held=live(S.accounts).filter(a=>a.unit!=='EGP').map(a=>isGold(a.unit)?'G24':a.unit),s=prices.status();
  return`<div class="head"><h2>Cautious prices</h2></div><p class="soft">These value what you own. World gold, euro and dollar prices are read each minute while the app is open. Prices of gold shops and banks in Egypt are read about every 10 minutes, last at ${s.published?tm(s.published):'never'}.${prices.jobPage&&(!s.published||Date.now()-new Date(s.published)>36e5)?` <a href="${esc(prices.jobPage)}" target="_blank" rel="noopener">Collect them now</a>: press Run workflow there, and they arrive in about 5 minutes.`:''}</p><ul class="list" style="margin-top:12px">${[...new Set(['G24','EUR','USD',...held])].map(u=>{const x=rule(u),q=prices.quote(u,x),p=price(u,today());
   return`<li><div class="main">${esc(UNITS[u])}<div class="small">${x.mode==='manual'?'Your own price.':q?(q.wide?'':esc(q.source)+(q.cut?', minus '+nf(q.cut)+' EGP':'')+'. Price from '+tm(q.time)+'.'):'No source answered, so the last saved price is used.'}${q?' '+q.all.map(z=>({edahab:'Gold shops pay ',bank:'Banks pay ',world:'World '})[z.k]+nf(z.p)).join(', ')+'.':''}</div>${q?.wide?'<div class="small bad">The sources differ too much, so the last saved price is used. Check them above.</div>':''}</div><div class="end"><div class="amt">${p===null?'No price':nf(p)+' EGP'}</div><div class="row">${btn('rate','Change',u,'link')}</div></div></li>`}).join('')}</ul>`}
const figs={}; // what each line chart says at a point: {n, say(k), rest}
// One line per chart: each price has its own scale, so they are never drawn on top of each other.
function trendCharts(){
  const t=prices.trend(),rows=t?.rows||[];if(rows.length<2)return'';
  return`<div class="head"><h2>World prices, last 12 months</h2></div><div class="cols3">${[['Gold 24K, a gram',1,'gold',0],['Euro',2,'fx',2],['US dollar',3,'fx',2]].map(([l,i,c,d])=>{
    const a=rows.map(r=>r[i]),lo=Math.min(...a),hi=Math.max(...a),span=hi-lo||1,y=v=>95-(v-lo)/span*90,rest=nf(a.at(-1),d)+' EGP';
    figs['t'+i]={n:a.length-1,say:k=>nf(a[k],d)+' EGP on '+showD(rows[k][0]),rest};
    return`<figure class="line" data-f="t${i}" tabindex="0" role="img" aria-label="${l}: from ${nf(a[0],d)} to ${nf(a.at(-1),d)} EGP, lowest ${nf(lo,d)}, highest ${nf(hi,d)}"><figcaption>${l}<b class="now">${rest}</b></figcaption><div class="plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline class="s-${c}" points="${a.map((v,k)=>(k/(a.length-1)*100).toFixed(2)+','+y(v).toFixed(2)).join(' ')}"/></svg><i class="hair" hidden></i></div><div class="ends"><span>${showD(rows[0][0])}</span><span>low ${nf(lo,d)}, high ${nf(hi,d)}</span><span>${showM(rows.at(-1)[0].slice(0,7))}</span></div></figure>`}).join('')}</div>`}
// The what-if chart: the path if nothing changes, and the path with the changes, on one scale.
function pathChart(a,b){
  const all=[...a,...(b||[])].map(x=>x.total),lo=Math.min(...all),hi=Math.max(...all),raw=(hi-lo||Math.abs(hi)*.02||1)/3,ten=10**Math.floor(Math.log10(raw)),gap=[1,2,2.5,5,10].find(x=>x*ten>=raw)*ten;
  const from=Math.floor(lo/gap)*gap,to=Math.max(from+gap,Math.ceil(hi/gap)*gap),y=v=>100-(v-from)/(to-from)*100,n=a.length-1;
  const pts=q=>q.map((x,k)=>(k/n*100).toFixed(2)+','+y(x.total).toFixed(2)).join(' '),marks=[];for(let v=from;v<=to+gap/2;v+=gap)marks.push(v);
  const rest=showD((b||a).at(-1).date)+': '+about((b||a).at(-1).total)+' EGP';
  figs.sim={n,say:k=>showD(a[k].date)+': '+about((b||a)[k].total)+' EGP'+(b?', or '+about(a[k].total)+' if nothing changes':''),rest};
  return`<figure class="line wide" data-f="sim" tabindex="0" role="img" aria-label="Your total from ${showD(a[0].date)} to ${rest}"><figcaption><span>Your total</span><b class="now">${rest}</b></figcaption><div class="plot">${marks.map(v=>`<span class="tick" style="top:${y(v).toFixed(2)}%"><span>${Number(v).toLocaleString('en-US',{notation:'compact',maximumFractionDigits:3})}</span></span>`).join('')}<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline class="${b?'s-old':'s-new'}" points="${pts(a)}"/>${b?`<polyline class="s-new" points="${pts(b)}"/>`:''}</svg><i class="hair" hidden></i></div><div class="ends"><span>Today</span><span>${showD(a[Math.floor(n/2)].date)}</span><span>${showD(a[n].date)}</span></div></figure>
  ${b?`<p class="keys"><span><svg viewBox="0 0 26 8"><line class="s-new" x1="0" x2="26" y1="4" y2="4"/></svg>With your changes</span><span><svg viewBox="0 0 26 8"><line class="s-old" x1="0" x2="26" y1="4" y2="4"/></svg>If nothing changes</span></p>`:''}`;
}
// This month's spending as it grows, against last month on the same scale.
function paceChart(list,total){
  const p=pace(list),max=Math.max(1,...p.now,...(p.old||[])),pts=a=>a.map((v,i)=>(i/p.n*100).toFixed(2)+','+(98-v/max*94).toFixed(2)).join(' '),mon=k=>showM(k),rest='';
  figs.pace={n:p.n,say:k=>!k?'':[k<=p.d?k+' '+mon(p.m)+': '+egp(p.now[k]):'',p.old&&p.old[k]!==undefined?k+' '+mon(p.b)+': '+egp(p.old[k]):''].filter(Boolean).join(', '),rest};
  const d=Math.round(p.diff),word=!p.old?'':!d?'The same as at this point last month.':`<b class="${d<0?'up':''}">${egp(Math.abs(d))} ${d>0?'more':'less'}</b> than at this point last month.`;
  if(!total&&!p.old)return`<p class="big spent">${egp(0)}</p>`;
  return`<p class="big spent">${unit(egp(total))}</p>${word?`<p>${word}</p>`:''}<figure class="line pace" data-f="pace" tabindex="0" role="img" aria-label="Spending this month, day by day: ${egp(p.now.at(-1))} so far${p.old?', and '+egp(p.old[Math.min(p.d,p.old.length-1)])+' by the same day last month':''}"><figcaption class="small"><span class="now"></span>&nbsp;</figcaption><div class="plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${p.old?`<polyline class="s-old" points="${pts(p.old)}"/>`:''}<polyline class="s-new" points="${pts(p.now)}"/></svg><i class="dot" style="left:${p.d/p.n*100}%;top:${98-p.now.at(-1)/max*94}%"></i><i class="hair" hidden></i></div><div class="ends"><span>1</span><span>${Math.round(p.n/2)}</span><span>${p.n}</span></div></figure>
  ${p.old?`<p class="keys"><span><svg viewBox="0 0 26 8"><line class="s-new" x1="0" x2="26" y1="4" y2="4"/></svg>${mon(p.m)}</span><span><svg viewBox="0 0 26 8"><line class="s-old" x1="0" x2="26" y1="4" y2="4"/></svg>${mon(p.b)}</span></p>`:''}`;
}
function hover(fig,f){
  const c=figs[fig.dataset.f];if(!c)return;const k=Math.max(0,Math.min(c.n,Math.round(f*c.n)));fig.dataset.k=k;
  const h=fig.querySelector('.hair');h.hidden=false;h.style.left=k/c.n*100+'%';fig.querySelector('.now').textContent=c.say(k);
}
const unhover=fig=>{fig.querySelector('.hair').hidden=true;delete fig.dataset.k;fig.querySelector('.now').textContent=figs[fig.dataset.f].rest};
document.addEventListener('pointermove',e=>{const p=e.target.closest?.('.plot');document.querySelectorAll('.line[data-k]').forEach(f=>f!==p?.parentNode&&f!==document.activeElement&&unhover(f));if(p){const b=p.getBoundingClientRect();hover(p.parentNode,(e.clientX-b.left)/b.width)}});
document.addEventListener('keydown',e=>{const f=e.target.closest?.('.line'),s={ArrowLeft:-1,ArrowRight:1}[e.key];if(f&&s){e.preventDefault();const n=figs[f.dataset.f].n;hover(f,(+(f.dataset.k??n)+s)/n)}});
document.addEventListener('focusout',e=>{const f=e.target.closest?.('.line');if(f?.dataset.k)unhover(f)});
const keys=a=>`<p class="keys">${a.map(([k,l])=>`<span><i class="${k}"></i>${l}</span>`).join('')}</p>`;
const MONEY=[['gold','Gold'],['fx','Foreign currency'],['cash','Egyptian pounds']],SPEND=[['bill','Bills'],['ever','Everyday spending']];
const lookPanel=()=>`<div class="head"><h2>Light or dark</h2></div><div class="tabs" role="group" aria-label="Colours">${[['auto','Same as device'],['light','Light'],['dark','Dark']].map(([k,l])=>`<button data-act="look" data-id="${k}" ${theme.mode===k?'aria-current="true"':''}>${l}</button>`).join('')}</div><p class="soft" style="margin-top:8px">Saved on this device only.</p>`;
function devicePanel(){
  const i=store.info(),soon=i.expires&&(parseD(i.expires)-parseD(today()))/864e5<21;
  return`<div class="head"><h2>Your devices</h2></div><p>Saved, encrypted, in <b>${esc(i.repo)}</b> on GitHub.${i.expires?` <span class="${soon?'bad':''}">The key on this device ends on ${showD(i.expires)}.</span>`:''}</p>
  <p class="soft" style="margin-top:6px">To add your iPhone, copy the setup code, send it to yourself, and paste it in the app there. It only opens with your passcode.</p>
  <div class="row" style="margin-top:12px">${btn('setup','Copy setup code')}${btn('newkey','Replace GitHub key')}${btn('lock','Lock now')}${btn('forget','Remove from this device','','link bad')}</div>`}
const V={
 start(){return!ready?trouble?`<div class="card empty"><p>Your budget could not be loaded. It is safe on GitHub.</p>${btn('retry','Try again','','go')}</div>`:'<p class="soft" role="status">Loading your budget…</p><div class="wait" aria-hidden="true"><i></i><i></i><i></i></div>':`<div class="intro"><h2>Add what you own</h2><p class="soft">Import the file made from your Excel sheet, or add accounts one by one: cash, a bank account, euros, gold.</p><div class="row" style="margin-top:22px">${filePick('Import a file')}${btn('accounts','Add an account by hand')}</div></div>`},
 home(){
  const w=worth(),m=today().slice(0,7),sp=monthSum(m,'expense'),inc=monthSum(m,'income'),cl=costs();
  const parts=[['gold','Gold'],['fx','Currency'],['cash','Pounds']].filter(([k])=>w[k]>0),gross=parts.reduce((s,[k])=>s+w[k],0);
  const caps=live(S.cats).filter(c=>c.type==='expense'&&limitFor(c,m)>0),cap=caps.reduce((s,c)=>s+limitFor(c,m),0),used=caps.reduce((s,c)=>s+(sp.by[c._id]||0),0),daysLeft=Number(monthEnd(m).slice(8))-Number(today().slice(8))+1;
  const base=monthEnd(addMonth(m,-1)),was=live(S.accounts).every(a=>a.openDate<=base)?worth(base):null,move=was&&!was.missing.length&&!w.missing.length?w.total-was.total:null;
  const todo=todoList(w,sp,caps),cats=Object.entries(sp.by).sort((a,b)=>b[1]-a[1]),latest=newest(txs()).filter(t=>t.date<=today()).slice(0,5);
  const part=(n,h)=>`<div style="order:${n}">${h}</div>`,month=parseD(m).toLocaleDateString('en-GB',{month:'long'});
  return`<div class="two home"><div class="col">
  ${part(1,`<p class="soft">Net worth, at cautious prices</p><p class="big worth">${unit(egp(w.total))}</p>${move!==null&&Math.abs(move)>=1?`<p class="soft"><b class="${move>0?'up':''}">${signed(move)}</b> since ${showD(base).slice(0,-5)}</p>`:''}
  ${parts.length?`<div class="own"><div class="share" aria-hidden="true">${parts.map(([k])=>`<i class="${k}" style="flex:${w[k]/gross} 1 0"></i>`).join('')}</div><div class="field">${parts.map(([k,l])=>`<div class="cell"><span class="big">${whole(w[k])}</span><span class="name"><i class="${k}"></i>${l}</span><span class="part">${nf(w[k]/gross*100,1)}%</span></div>`).join('')}</div></div>`:''}${marketBlock()}`)}
  ${part(3,payCard()+limitLine())}
  ${part(4,`<div class="head"><h2>Spent in ${month}</h2><a href="#activity/summary">Summary</a></div><div class="card">${paceChart(cl,sp.total)}
  ${cats.length?catBars(cats.slice(0,5)):'<p style="margin-top:6px">No spending recorded yet this month. Press Add entry (+) to add the first.</p>'}
  <div class="stats"><div><p class="big">${signed(inc.total-sp.total)}</p><p class="small">Kept this month</p></div><div>${cap?`<p class="big">${egp(Math.max(0,cap-used)/daysLeft)}</p><p class="small">Left within limits, per day</p>`:`<p><a href="#plan/limits">Set limits</a></p><p class="small">to see what is left per day</p>`}</div></div></div>`)}</div>
  <div class="col">${part(2,`<div class="head"><h2>To do</h2>${todo.length?`<span class="small">${todo.length}</span>`:''}</div><div class="card flush">${todo.length?`<ul class="list">${todo.join('')}</ul>`:'<p class="empty">Nothing to do. Bills due in the next 7 days and warnings appear here.</p>'}</div>`)}
  ${part(5,`<div class="head"><h2>Latest entries</h2><a href="#activity">See all</a></div><div class="card flush">${days(latest,txs())||'<p class="empty">No entries yet.</p>'}</div>`)}</div></div>`},
 plan(){return page?billPage(page):planTab?P[planTab]():planList()},
 accounts(){return page==='prices'?pricesPage():page?accountPage(page):accountList()},
 settings(){
  const card=(n,h)=>`<div class="card" style="order:${n}">${h}</div>`;
  return`<div class="two"><div class="col">${card(1,lookPanel())}${card(3,devicePanel())}</div>
  <div class="col">${card(2,`<div class="head"><h2>Backup</h2></div><p class="soft">A backup is not encrypted, so keep it somewhere private. Importing adds missing records and never overwrites newer ones.</p><div class="row" style="margin-top:12px"><button data-act="backup">Download backup</button>${filePick('Import a file')}</div>`)}
  ${card(4,'<div class="head"><h2>Entries for Excel</h2></div><p class="soft">A CSV file with all entries. It is not encrypted either.</p><div class="row" style="margin-top:12px"><button data-act="csv">Export CSV</button></div>')}
  ${card(5,'<div class="head"><h2>Change history</h2></div><p class="soft">Every change with its time and device, and a way to undo it.</p><p style="margin-top:12px"><a class="btn" href="#activity/history">Open the history</a></p>')}</div></div>`}
};
const CHEV=SVG('M9 6l6 6-6 6').replace('class="i"','class="i chev"');
// A row that opens another page.
const goRow=(href,pic,name,sub,end='')=>`<li><a class="entry" href="#${esc(href)}">${pic}<span class="main">${name}${sub?`<span class="small">${sub}</span>`:''}</span>${end}${CHEV}</a></li>`;
// Every account at two prices: the cautious one, which counts in the total, and what Egyptian shops and banks pay.
function accountList(){
  const as=live(S.accounts),w=worth(),m=today().slice(0,7);
  const row=a=>{const b=balance(a),p=price(a.unit,today()),x=marketOf(a,'egypt'),y=marketOf(a,'world'),pound=a.unit==='EGP';return goRow('account/'+a._id,acctIcon(a),esc(a.name),esc([pound?'':qty(b,a.unit),a.note].filter(Boolean).join(', ')),`<span class="amt">${p===null?'No price':egp(b*p)}${pound?'':`<span class="small">${y?'Global '+egp(y.v):'No global price'}</span><span class="small">${x?'In Egypt '+egp(x.v):'No Egyptian price'}</span>`}</span>`)};
  const block=(title,a)=>a.length?`<div class="head"><h2>${title}</h2></div><div class="card flush"><ul class="list entries">${a.map(row).join('')}</ul></div>`:'';
  const first=as.map(a=>a.openDate).sort()[0]?.slice(0,7)||m,ms=[];for(let i=11;i>=0;i--){const k=addMonth(m,-i);if(k>=first)ms.push(k)}
  if(!as.length)return`<div class="card empty"><p>No accounts yet. Add your cash, bank account, euros or gold.</p>${btn('accounts','Add account','','go')}</div>`;
  return`<div class="two"><div class="col"><div style="order:1"><p class="soft">Cautious total</p><p class="big worth">${unit(egp(w.total))}</p>${marketBlock()}
  <p class="soft" style="margin-top:12px">Without gold: <b>${egp(w.fx+w.cash)}</b></p>
  <div class="pair">${btn('buy','Buy','','go')}${btn('sell','Sell')}</div></div>
  <div style="order:2">${block('Gold and currency',as.filter(a=>a.unit!=='EGP'))}${block('Egyptian pounds',as.filter(a=>a.unit==='EGP'))}</div></div>
  <div class="col"><div style="order:3"><div class="card flush"><ul class="list entries"><li><button class="entry" data-act="accounts"><span class="ic">${SVG('M12 5v14M5 12h14')}</span><span class="main">Add account</span>${CHEV}</button></li>${goRow('accounts/prices',`<span class="ic">${SVG('M3 17l6-6 4 4 8-9M15 6h6v6')}</span>`,'Prices',['G24','EUR'].map(u=>({p:price(u,today()),n:u==='G24'?'Gold':'euro'})).filter(x=>x.p!==null).map(x=>x.n+' '+nf(x.p)).join(', ')+' EGP')}</ul></div></div>
  <div style="order:4"><div class="card"><div class="head"><h2>Net worth by month</h2></div>${chart(ms.map(k=>{const e=k===m?today():monthEnd(k),x=worth(e);return[showM(k),[['gold',x.gold],['fx',x.fx],['cash',x.cash]],x.total]}))}${keys(MONEY)}</div></div></div></div>`;
}
// One account: what it is worth at both prices, the gain, what was bought and sold, and its latest entries.
function accountPage(id){
  const a=live(S.accounts).find(a=>a._id===id);if(!a)return'<div class="card empty"><p>This account is not here. It may have been deleted; the history can bring it back.</p><a class="btn" href="#accounts">All accounts</a></div>';
  const b=balance(a),p=price(a.unit,today()),u=a.unit,pound=u==='EGP',each=isGold(u)?'a gram':'for 1 '+u,x=marketOf(a,'egypt'),y=marketOf(a,'world'),g=gains()[id]||{},avg=g.known>1e-6?g.cost/g.known:null,gain=avg===null||p===null?null:g.known*p-g.cost,part=avg!==null&&g.known<g.q-1e-6;
  const r=rule(isGold(u)?'G24':u),q=pound?null:prices.quote(isGold(u)?'G24':u,r),from=r.mode==='manual'?'your own price':q&&liveQuote(isGold(u)?'G24':u)?(q.all.find(z=>z.p===q.raw)?.k==='world'?'world price':'what Egypt pays')+(q.cut?', minus '+nf(q.cut):''):'last saved price';
  const mine=newest(txs()).filter(t=>t.acct===id||t.to===id),tr=mine.filter(t=>t.type==='transfer'&&unitOf(t.acct)!==unitOf(t.to)),buys=pound?[]:tr.filter(t=>t.to===id),sells=pound?[]:tr.filter(t=>t.acct===id),row=(l,s,v)=>`<li><div class="main">${l}<div class="small">${s}</div></div><div class="amt">${v}</div></li>`;
  return`<div class="two"><div class="col"><div style="order:1"><p class="big worth">${p===null?'No price':unit(egp(b*p))}</p><p class="soft">${esc([pound?'':qty(b,u),a.note].filter(Boolean).join('. '))}</p>
  <div class="pair">${pound?btn('count','Correct the balance',id):btn('buy','Buy',id,'go')+btn('sell','Sell',id)}</div></div>
  ${pound?'':`<div style="order:2"><div class="head"><h2>What it is worth</h2></div><div class="card flush"><ul class="list">${row('Cautious price',(p===null?'':nf(p)+' EGP '+each+', ')+from,p===null?'No price':egp(b*p))}${row('Global price',y?`${nf(y.p)} EGP ${each} (${tm(y.t)})`:'No source answered.',y?egp(y.v):'Not known')}${row('In Egypt',x?`${nf(x.p)} EGP ${each}, what ${isGold(u)?'gold shops':'banks'} pay (${tm(x.t)})`:'No Egyptian price is announced for this.',x?egp(x.v):'Not known')}${x&&y?row('Egypt against global',gap(x.p,y.p)+' EGP '+each,signed(x.v-y.v)):''}${row('Your gain',avg===null?'What you paid is not recorded, so no gain is shown.':'You paid '+nf(avg)+' on average'+(part?' for '+esc(qty(g.known,u))+' of it':'')+'. At the cautious price.',gain===null?'':`<span class="${gain<0?'bad':'up'}">${signed(gain)}</span><div class="small">${pct(gain,g.cost)}</div>`)}${Math.abs(g.sold||0)>=1?row('Gain on sales','So far',`<span class="${g.sold<0?'bad':'up'}">${signed(g.sold)}</span>`):''}</ul></div></div>`}
  <div style="order:5"><div class="card flush"><ul class="list entries">${[...(pound?[]:[['count','Correct the balance','When the app and reality differ']]),['edit-accounts','Edit account','Name, opening balance, note']].map(([k,l,s])=>`<li><button class="entry" data-act="${k}" data-id="${esc(id)}"><span class="main">${l}<span class="small">${s}</span></span>${CHEV}</button></li>`).join('')}${pound?'':goRow('accounts/prices','','Prices','Change which price is used')}</ul></div></div></div>
  <div class="col">${pound?'':`<div style="order:3"><div class="head"><h2>Purchases</h2></div><div class="card flush">${buys.length?`<ul class="list entries">${buys.map(t=>{const paid=t.amount*(price(unitOf(t.acct),t.date)??0),now=t.toAmount*(p??0),d=now-paid;
   return`<li><button class="entry" data-act="edit-tx" data-id="${esc(t._id)}"><span class="main">${esc(qty(t.toAmount,u))} for ${esc(qty(t.amount,unitOf(t.acct)))}<span class="small">${showD(t.date)}. Paid ${nf(paid/t.toAmount)} EGP each.${t.note?' '+esc(t.note):''}</span></span><span class="amt">${egp(now)}<span class="small ${d<0?'bad':'up'}">${signed(d)}${pct(d,paid)}</span></span></button></li>`}).join('')}</ul>`:'<p class="empty">No purchases yet.</p>'}</div>${buys.length?'<p class="small" style="margin-top:8px">A new purchase usually starts with a small loss: you pay the shop’s higher price and charges, while the app uses the cautious lower one.</p>':''}
  ${sells.length?`<div class="head"><h2>Sales</h2></div><div class="card flush"><ul class="list entries">${sells.map(t=>`<li><button class="entry" data-act="edit-tx" data-id="${esc(t._id)}"><span class="main">${esc(qty(t.amount,u))}<span class="small">${showD(t.date)}. Sold at ${nf(t.toAmount/t.amount)} ${uname(unitOf(t.to))} each.${t.note?' '+esc(t.note):''}</span></span><span class="amt">${esc(qty(t.toAmount,unitOf(t.to)))}</span></button></li>`).join('')}</ul></div>`:''}</div>`}
  <div style="order:4"><div class="head"><h2>Latest entries</h2>${mine.length?btn('acct','See all',id,'link'):''}</div><div class="card flush">${days(mine.slice(0,6),mine)||'<p class="empty">No entries yet.</p>'}</div></div></div></div>`;
}
// Global and Egyptian prices of one unit, their difference, and whether every source still answers.
function comparePanel(){
  const held=live(S.accounts).filter(a=>a.unit!=='EGP').map(a=>isGold(a.unit)?'G24':a.unit),at=x=>x?`<div class="small ${x.old?'bad':''}">${ymd(new Date(x.t))===today()?new Date(x.t).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}):soonD(ymd(new Date(x.t)))}</div>`:'';
  return`<div class="head"><h2>Global and Egypt</h2>${btn('refresh','Refresh')}</div><table class="compare">${cols(['In EGP','Global','Egypt','Egypt is'])}<tbody>${[...new Set(['G24','EUR','USD',...held])].map(u=>{const{world:w,egypt:e}=prices.both(u);return line(u==='G24'?'Gold 24K, 1&nbsp;g':UNITS[u].replace(/ \(.*/,''),[w?nf(w.p)+at(w):'No answer',e?nf(e.p)+at(e):'Not announced',w&&e?gap(e.p,w.p).replace(' (','<div class="small">').replace(')','</div>'):''])}).join('')}</tbody></table>
  <p class="soft" style="margin-top:8px">Egypt is what gold shops and banks pay you. Nothing is taken off here.</p>
  <ul class="list health" style="margin-top:12px">${prices.health().map(s=>`<li><div class="main">${s.n}<div class="small">${s.t?'Last answer '+tm(s.t):'No answer yet'}</div></div><span class="${s.ok?'up':'bad'}">${s.ok?'Works':'Late'}</span></li>`).join('')}</ul>`;
}
const pricesPage=()=>`<div class="two"><div class="col"><div class="card" style="order:1">${comparePanel()}</div><div class="card" style="order:2">${livePanel()}</div></div><div class="col"><div class="card" style="order:3"><div class="head"><h2>Price history</h2>${btn('price','Add a price')}</div><p class="soft">Past months keep the price that applied then.</p><ul class="list" style="margin-top:12px">${live(S.prices).sort((a,b)=>(b.date+b.at).localeCompare(a.date+a.at)).slice(0,12).map(p=>`<li><div class="main">${esc(UNITS[p.unit]||p.unit)}<div class="small">${showD(p.date)}${p.source?', '+esc(p.source):''}</div></div><div class="amt">${nf(p.price)} EGP</div>${p.auto?'':btn('edit-prices','Edit',p._id,'link')}</li>`).join('')||'<li>No prices saved yet.</li>'}</ul></div></div></div>${prices.trend()?.rows?.length>1?`<div class="card">${trendCharts()}</div>`:''}`;
let planTab='',per='month',span='month';
const line=(l,a,c='')=>`<tr class="${c}"><th scope="row">${l}</th>${a.map(x=>`<td>${x}</td>`).join('')}</tr>`,cols=a=>`<thead><tr>${a.map((x,i)=>`<${i?'th scope="col"':'td'}>${x}</${i?'th':'td'}>`).join('')}</tr></thead>`,whole=n=>hid?DOTS:nf(Math.round(n),0);
const recRow=x=>`<li><a class="entry" href="#bill/${esc(x._id)}">${icon(x.cat?cname(x.cat):x.name,x.type==='income')}<span class="main">${esc(x.name)}<span class="small">${dues(x,today()).length>1?dues(x,today()).length+' not recorded, since ':x.next<=today()?'Not recorded for ':x.once?'Due ':'Next '}${showD(x.next)}${x.of?', payment '+nrOf(x)+' of '+x.of:''}${x.cat?', '+esc(cname(x.cat)):''}</span></span><span class="amt">${x.vary?'about ':''}${esc(qty(x.amount,unitOf(x.acct)||'EGP'))}</span>${CHEV}</a></li>`;
const nrOf=r=>r.of-dues(r,r.end).length+1; // which payment is next
// What was paid for a bill: recorded from it, or typed by hand under the same name.
const paidFor=r=>newest(txs()).filter(t=>t._id.startsWith('r-'+r._id+'-')||t.type===r.type&&t.payee?.trim().toLowerCase()===r.name.trim().toLowerCase());
function billPage(id){
  const r=live(S.recur).find(r=>r._id===id);if(!r)return'<div class="card empty"><p>This bill is not here. It may have been deleted; the history can bring it back.</p><a class="btn" href="#plan/bills">All bills</a></div>';
  const u=unitOf(r.acct)||'EGP',inc=r.type==='income',done=over(r),n=done?0:dues(r,today()).length,all=paidFor(r),y=today().slice(0,4),same=all.filter(t=>(unitOf(t.acct)||'EGP')===u),sum=a=>a.reduce((s,t)=>s+t.amount,0),ys=same.filter(t=>t.date.startsWith(y)),row=(l,v)=>v?`<li><div class="main soft">${l}</div><div class="val">${v}</div></li>`:'';
  const d=same.length>1?same[0].amount-same[1].amount:0,left=r.end&&!r.once?dues(r,r.end):[];
  return`<div class="two"><div class="col"><div style="order:1"><p class="big worth">${r.vary?'<small>about</small> ':''}${unit(esc(qty(r.amount,u)))}</p>
  <p class="${n&&r.next<today()&&!/day$/.test(r.every)?'bad':'soft'}">${done?r.once?'Paid. Nothing is left to do.':'Finished. Nothing is left to pay.':n>1?n+' not recorded, since '+showD(r.next):r.next<today()?'Not recorded for '+showD(r.next):r.next===today()?'Due today':(r.once?'Due ':'Next ')+showD(r.next)+', in '+daysTo(today(),r.next)+(daysTo(today(),r.next)===1?' day':' days')}</p>
  ${done?'':`<div class="pair">${n>1&&!r.vary?btn('postall','Record all',id,'go'):btn('post',inc?'Record it':'I paid it',id,'go')}${r.vary?'':btn('pay','Another amount',id)}</div>`}</div>
  <div style="order:3"><div class="head"><h2>Details</h2></div><div class="card flush"><ul class="list">${row('Repeats',r.once?'Does not repeat':EVERY[r.every][0])}${row('Payment',r.of&&!done?nrOf(r)+' of '+r.of:'')}${row('Still to pay',left.length?esc(qty(r.amount*left.length,u))+', until '+showD(left.at(-1)):'')}${row('A month',!r.once&&r.every!=='month'?egp(recEgp(r)*EVERY[r.every][2]/12):'')}${row(inc?'Who pays you':'Company',esc(r.firm||''))}${row('Number',esc(r.ref||''))}${row('Category',r.cat?esc(cname(r.cat)):'')}${row('Account',esc(aname(r.acct)))}${row('Note',esc(r.note||''))}</ul></div>
  <div class="card flush"><ul class="list entries"><li><button class="entry" data-act="edit-recur" data-id="${esc(id)}"><span class="main">${inc?'Edit income':'Edit bill'}<span class="small">Amount, date, company, number, when it ends</span></span>${CHEV}</button></li>${done||r.once?'':`<li><button class="entry" data-act="skip" data-id="${esc(id)}"><span class="main">Skip this time<span class="small">Goes on to the next date, without an entry</span></span>${CHEV}</button></li>`}${done?'':`<li><button class="entry" data-act="remind" data-id="${esc(id)}"><span class="main">Remind me in Calendar<span class="small">On the day, also when this app is closed</span></span>${CHEV}</button></li>`}</ul></div></div></div>
  <div class="col"><div style="order:2"><div class="head"><h2>${inc?'Received':'Paid'} so far</h2>${ys.length?`<span class="small">${esc(qty(sum(ys),u))} in ${y}</span>`:''}</div>
  ${d&&!r.once?`<p class="hint">The last one was ${esc(qty(Math.abs(d),u))} ${d>0?'more':'less'} than the one before${pct(d,same[1].amount)}.</p>`:''}<div class="card flush">${days(all.slice(0,12),all)||`<p class="empty">Nothing recorded yet.</p>`}</div></div></div></div>`;
}
const left=x=>`<span class="${x.total<0?'bad':''}">${about(x.total)}</span><div class="small ${x.cash<0?'bad':''}">${about(x.cash)}</div>`,THEN='Total then<div class="small">pounds part</div>';
const late=()=>{const b=waiting('expense'),i=waiting('income');return b||i?` This includes ${[b?egp(b)+' of bills':'',i?egp(i)+' of income':''].filter(Boolean).join(' and ')} already due but not recorded yet.`:''};
// Planned bills week by week, month by month or year by year, with the total that would be left after each.
function aheadCard(){
  const t=today(),m=t.slice(0,7),y=Number(t.slice(0,4)),n={week:8,month:12,year:5}[span];
  const ends=Array.from({length:n},(_,i)=>span==='week'?plusDays(t,7*(i+1)):span==='month'?monthEnd(addMonth(m,i)):(y+i)+'-12-31');
  const name=(d,i)=>span==='week'?'Until '+showD(d).slice(0,-5):span==='year'?(i?d.slice(0,4):'Rest of '+y):i?parseD(d).toLocaleDateString('en-GB',{month:'short',year:'numeric'}):'Rest of '+showM(m);
  const a=planned([t,...ends]),sum=k=>a.reduce((s,x)=>s+x[k],0),dry=a.find(x=>x.cash<0);
  return`<div class="head"><h2>Planned ahead, in EGP</h2><div class="tabs" role="group" aria-label="Show planned bills by">${[['week','Weekly'],['month','Monthly'],['year','Yearly']].map(([k,l])=>`<button data-act="span" data-id="${k}" ${span===k?'aria-current="true"':''}>${l}</button>`).join('')}</div></div>
  <p class="soft">Every planned bill and income is counted, recorded or not. Everyday spending is not.${late()}</p>
  ${dry?`<div class="note"><span>With these bills, your pounds would run out by ${showD(dry.date)}.</span></div>`:''}
  <table style="margin-top:10px">${cols(['','Planned bills','Planned income',THEN])}<tbody>${a.map((x,i)=>line(name(x.date,i),[whole(x.bills),whole(x.inn),left(x)])).join('')}${line('All '+n+' '+span+'s',[whole(sum('bills')),whole(sum('inn')),left(a.at(-1))],'sum')}</tbody></table>
  ${recur('income').length?'':'<p class="soft" style="margin-top:10px">No income is planned, so the total only goes down. Add your salary beside Income.</p>'}`;
}
// The same on Plan, in three lines.
function aheadShort(){
  const t=today(),a=planned([t,plusDays(t,7),plusMonths(t,1),plusMonths(t,12)]);let b=0;
  return`<div class="head"><h2>Planned bills, in EGP</h2><a href="#plan/bills">See all</a></div><table>${cols(['','Bills',THEN])}<tbody>${a.map((x,i)=>line(['Next 7 days','Next month','Next year'][i],[whole(b+=x.bills),left(x)])).join('')}</tbody></table><p class="soft" style="margin-top:8px">${recur('income').length?'After planned bills and income':'After planned bills'}, recorded or not.${late()}</p>`;
}
// Plan opens as a list that says how each part stands.
function planList(){
  const fc=ahead(1);
  const m=today().slice(0,7),sp=monthSum(m,'expense'),caps=live(S.cats).filter(c=>c.type==='expense'&&limitFor(c,m)>0),over=caps.filter(c=>(sp.by[c._id]||0)>limitFor(c,m)).length;
  const any=live(S.recur).length,yb=yearly('expense'),yi=yearly('income'),gs=live(S.goals),mv=live(S.moves).filter(x=>!x.done).length,ys=zakatYears(),z=ys&&zakatStatement(ys.next.date),o=outlook(),pic=d=>`<span class="ic">${SVG(d)}</span>`;
  const best=gs.map(g=>{const a=g.acct&&byId('accounts',g.acct),h=a?balance(a)*(price(a.unit,today())??0):worth().total;return[g.name,Math.max(0,Math.min(100,h/g.target*100))]}).filter(g=>g[1]<100).sort((a,b)=>b[1]-a[1])[0];
  return`<div class="two"><div class="col"><div class="card flush" style="order:1"><ul class="list entries">
  ${goRow('plan/bills',pic('M3.5 7a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM3.5 10h17M8 3v4M16 3v4'),'Bills and salary',any?[yb?egp(yb/12)+' of bills':'',yi?egp(yi/12)+' of income':''].filter(Boolean).join(', ')+' a month':'Add your salary and your bills')}
  ${goRow('plan/limits',pic('M4 17a8 8 0 1 1 16 0M12 17l4-5'),'Spending limits',caps.length?over?`<span class="bad">${over} of ${caps.length} over the limit</span>`:'All '+caps.length+' within the limit':'No limits set')}
  ${goRow('plan/forecast',pic('M4 20V10M10 20V4M16 20v-7M22 20H2'),'Forecast',fc.any?`Every limit used: <span class="${fc.limits[1].left<0?'bad':''}">${about(fc.limits[1].left)} EGP</span> left in ${parseD(fc.rows[1].m).toLocaleDateString('en-GB',{month:'long'})}`:'What is left of your salary and net worth')}
  ${goRow('plan/goals',pic('M5 21V4h13l-3 4 3 4H5'),'Goals',[best?esc(best[0])+', '+nf(best[1],0)+'% there':gs.length?'All reached':'No goals yet',mv?mv+(mv===1?' planned move':' planned moves'):''].filter(Boolean).join('. '))}
  ${goRow('plan/whatif',pic('M3 17l6-6 4 4 8-9M15 6h6v6'),'What if','Try a change before you make it')}
  ${goRow('plan/zakat',pic('M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z'),'Zakat',ys?z.ok?'About '+egp(z.left)+' on '+showD(ys.next.date):'Next on '+showD(ys.next.date):'Choose your zakat day')}</ul></div></div>
  <div class="col">${any?`<div class="card" style="order:2"><div class="head"><h2>Pounds left, about</h2></div><table><tbody>${[['End of this month',o.cols[0]],['End of next month',o.cols[1]]].map(([l,c])=>line(l,[`<b class="${c.cash<0?'bad':''}">${about(c.cash)} EGP</b>`])).join('')}</tbody></table><p class="small" style="margin-top:8px">${o.e.perDay!==null?'After bills, income and everyday spending.':'After bills and income. Everyday spending is added after 14 days of entries.'}</p></div>
  <div class="card" style="order:3">${aheadShort()}</div>`:''}</div></div>`;
}
const P={
 bills(){
  const t=today(),m=t.slice(0,7),list=costs(),o=outlook(),yb=yearly('expense'),yi=yearly('income'),any=live(S.recur).length>0;
  const block=(title,every,rows,sum)=>`<div class="every"><div class="title"><h3>${title}</h3><div class="row">${rows.length?`<span class="amt">${sum}</span>`:'<span class="small">None yet</span>'}<button class="link" data-act="recur" data-id="${every}" aria-label="Add: ${title}">Add</button></div></div>${rows.length?`<ul class="list">${rows.map(recRow).join('')}</ul>`:''}</div>`;
  const group=(k,title)=>{const a=recur('expense',k);return k==='workday'&&!a.length?'':block(title,k,a,egp(a.reduce((n,x)=>n+recEgp(x),0))+' a '+EVERY[k][1])},inc=recur('income');
  const x=o.cols,num2=k=>x.map(c=>whole(c[k]));
  const once=recur('expense','once').sort((a,b)=>a.next.localeCompare(b.next)),past=live(S.recur).filter(over);
  return`<div class="cols"><div><div class="head"><h2>Every bill and income</h2>${btn('bill','Add bill','','go')}</div>${any?'<p class="hint">Tap a bill to see what you paid, or to change it.</p>':''}${once.length?block('Bills that come once','once',once,egp(once.reduce((n,x)=>n+recEgp(x),0))):''}${group('day','Daily bills')}${group('workday','Working day bills')}${group('week','Weekly bills')}${group('month','Monthly bills')}${group('year','Yearly bills')}${any?`<p style="margin:8px 0">${btn('remindall','Remind me in Calendar')}</p>`:''}${yb?`<p class="all"><span>All planned bills</span><span class="amt">${egp(yb/12)} a month</span></p>`:''}${block('Income','income',inc,egp(yi/12)+' a month')}${past.length?`<details><summary>Finished (${past.length})</summary><ul class="list entries">${past.map(r=>goRow('bill/'+r._id,icon(r.cat?cname(r.cat):r.name,r.type==='income'),esc(r.name),r.once?'Paid once':'Ended '+showD(r.end),`<span class="amt">${esc(qty(r.amount,unitOf(r.acct)||'EGP'))}</span>`)).join('')}</ul></details>`:''}</div>
  <div><div class="head"><h2>What they add up to, in EGP</h2></div>${any?`<table>${cols(['','Bills','Income','Left over'])}<tbody>${[['A day',365.25],['A week',365.25/7],['A month',12],['A year',1]].map(([l,n])=>line(l,[whole(yb/n),whole(yi/n),whole((yi-yb)/n)],l==='A month'?'sum':'')).join('')}</tbody></table>`:'<p>Add a bill, and the app shows what all of them cost a day, a week, a month and a year.</p>'}
  <div class="head"><h2>What to expect, in EGP</h2></div>${o.any?`<table>${cols(['','This month','Next month'])}<tbody>${line('Already spent',[whole(x[0].spent),whole(0)])}${line('Bills to come',num2('bills'))}${line('Everyday spending to come',num2('ever'))}${line('Expected spending',num2('total'),'sum')}${line('Income to come',num2('inn'))}${line('Pounds left at the end',x.map(c=>`<span class="${c.cash<0?'bad':''}">${about(c.cash)}</span>`),'sum')}</tbody></table>`:''}
  <p class="soft" style="margin-top:10px">${o.e.perDay!==null?`Everyday spending is about ${egp(o.e.perDay)} a day, from your last ${o.e.days} days of entries. This is an estimate.`:`Everyday spending can be predicted after 14 days of entries. You have ${o.e.days} so far${o.any?', so only bills are counted here':''}.`}</p></div></div>
  ${any?`<div class="card">${aheadCard()}</div>`:''}`},
 limits(){
  const m=today().slice(0,7),sp=monthSum(m,'expense'),list=costs(),used=c=>sp.by[c._id]||0,over=c=>limitFor(c,m)>0&&used(c)>limitFor(c,m),cs=live(S.cats).sort((a,b)=>a.type.localeCompare(b.type)||over(b)-over(a)||used(b)-used(a)||a.name.localeCompare(b.name));
  return`<div class="card"><div class="head"><h2>This month</h2><div class="row">${cs.length?'':btn('starter','Add common categories')}${btn('cats','Add category','','go')}</div></div>${cs.length?'<p class="hint">Tap a category to set or change its limit. <a href="#plan/forecast">See what is left if you use them all</a></p>':''}
  <ul class="list entries">${cs.map(c=>{const l=limitFor(c,m),u=sp.by[c._id]||0,h=c.type==='expense'&&u?heading(c,list):null,on=h!==null?`, heading for ${about(h)} EGP this month`:'';return`<li><button class="entry" data-act="edit-cats" data-id="${esc(c._id)}">${icon(c.name,c.type==='income')}<span class="main">${esc(c.name)}${c.type==='income'?'<span class="small">Income</span>':l?`<span class="bar"><i class="${u>l?'over" style="':tint(c.name)||'" style="'};width:${Math.min(100,u/l*100)}%"></i></span><span class="small ${u>l||h>l?'bad':''}">${egp(u)} of ${egp(l)}${u>l?', over by '+egp(u-l):', '+egp(l-u)+' left'}${on}</span>`:`<span class="small">${egp(u)} spent${on}, no limit</span>`}</span></button></li>`}).join('')||'<li class="empty">No categories yet. Add the common ones, or your own.</li>'}</ul></div>`},
 forecast(){
  const a=ahead(),r=a.rows[1],x=a.limits[1],mon=k=>parseD(k).toLocaleDateString('en-GB',{month:'long'}),end=i=>'End of '+parseD(a.rows[i].m).toLocaleDateString('en-GB',{month:'short',...(a.rows[i].m.slice(0,4)===today().slice(0,4)?{}:{year:'numeric'})});
  const kinds=[['bills','Only bills'],...(a.e.perDay!==null?[['usual','As usual']]:[]),...(a.any?[['limits','All limits']]:[])],n=v=>`<span class="${v<0?'bad':''}">${about(v)}</span>`,head=cols(['EGP',...kinds.map(k=>k[1])]);
  const table=(is,key,name)=>`<table class="cases">${head}<tbody>${is.map(i=>line(name(i),kinds.map(([k])=>n(a[k][i][key])))).join('')}</tbody></table>`,dry=a.any&&a.limits.findIndex(c=>c.cash<0);
  const sum=r.cats.reduce((s,c)=>s+c.limit,0);
  return`<div class="two"><div class="col"><div class="card" style="order:1">${a.any?`<div class="head"><h2>If you use up every limit in ${mon(r.m)}</h2></div>
  <p class="big answer ${x.left<0?'bad':''}">${unit(egp(Math.abs(x.left)))}</p><p>${r.inn?x.left<0?'more than your income of that month. It comes from your savings.':`left over from an income of <b>${egp(r.inn)}</b>${hid?'':' ('+nf(x.left/r.inn*100,0)+'%)'}`:'would come from your savings, because no income is planned.'}</p>
  <table style="margin-top:12px"><tbody>${line('Income',[egp(r.inn)])}${line('Planned bills',[signed(-r.fixed)])}${line('The rest of your limits',[signed(-r.rest)])}${a.e.perDay!==null?line('Categories without a limit, as usual',[signed(-r.free)]):''}${line('<b>Left over</b>',[`<b class="${x.left<0?'bad':''}">${x.left<0?signed(x.left):egp(x.left)}</b>`])}</tbody></table>`:`<div class="head"><h2>If you use up every limit</h2></div><p class="soft">Set a monthly limit for your categories first. This then shows what would be left of your salary and your net worth.</p><p style="margin-top:12px"><a class="btn" href="#plan/limits">Set limits</a></p>`}
  ${r.inn?'':`<p style="margin-top:12px">${btn('recur','Add salary','income')}</p>`}</div>
  ${a.any?`<div class="card flush" style="order:4"><div class="head" style="padding-top:12px"><h2>Your limits in ${mon(r.m)}</h2><span class="small">${egp(sum)}${r.inn&&!hid?', '+nf(sum/r.inn*100,0)+'% of income':''}</span></div><p class="hint">Tap one to change it. The figures above follow.</p><ul class="list entries">${[...r.cats].sort((p,q)=>q.limit-p.limit).map(({c,limit,used})=>`<li><button class="entry" data-act="edit-cats" data-id="${esc(c._id)}">${icon(c.name)}<span class="main">${esc(c.name)}${used?`<span class="small ${used>limit?'bad':''}">${egp(used)} of it is bills${used>limit?', more than the limit, so the bills count':''}</span>`:''}</span><span class="amt">${egp(limit)}</span></button></li>`).join('')}</ul></div>`:''}</div>
  <div class="col"><div class="card" style="order:2"><div class="head"><h2>Left over from your income</h2></div>${table([0,1],'left',i=>mon(a.rows[i].m))}</div>
  <div class="card" style="order:3"><div class="head"><h2>Your net worth then</h2></div><p class="soft">Now ${egp(worth().total)}, at cautious prices.</p>${table([0,1,3,6,12],'total',end)}
  ${dry>=0&&dry!==false?`<div class="note"><span>With every limit used up, your pounds would run out in ${showM(a.rows[dry].m)}.</span></div>`:''}
  <details><summary>What these mean</summary><ul class="plain"><li><b>Only bills:</b> you pay planned bills and nothing else.</li><li><b>As usual:</b> bills, and your everyday spending of the last 90 days.${a.e.perDay===null?' It appears after 14 days of entries.':''}</li><li><b>All limits:</b> every limit is spent in full, each month. Bills inside a limit are not counted twice.</li></ul><p class="small" style="margin-top:8px">An estimate with today's prices and your planned income. Zakat is not taken off: see <a href="#plan/zakat">Zakat</a>.</p></details></div></div></div>`},
 goals(){return`<div class="cols"><div><div class="head"><h2>Goals</h2>${btn('goals','Add')}</div><ul class="list">${live(S.goals).map(g=>{const a=g.acct&&byId('accounts',g.acct),h=a?balance(a)*(price(a.unit,today())??0):worth().total,left=g.target-h;let s=egp(h)+' of '+egp(g.target);if(left<=0)s+=', reached';else if(g.by){const n=(parseD(g.by)-parseD(today()))/2629800000;s+=n>0?', '+egp(left/Math.max(1,n))+' a month until '+showD(g.by):', target date passed'}
   return`<li><div class="main">${esc(g.name)}<div class="bar"><i class="save" style="width:${Math.max(0,Math.min(100,h/g.target*100))}%"></i></div><div class="small">${esc(s)}</div></div>${btn('edit-goals','Edit',g._id,'link')}</li>`}).join('')||'<li class="empty">No goals yet. For example: a car, or six months of spending.</li>'}</ul></div>
  <div><div class="head"><h2>Planned moves</h2>${btn('moves','Add')}</div><ul class="list">${live(S.moves).sort((a,b)=>(a.done?1:0)-(b.done?1:0)).map(x=>{const k=moveState(x);return`<li class="wrapm"><div class="main">${esc(k.name)}<div class="small ${k.bad?'bad':''}">${esc(k.text)}</div></div><div class="row">${x.done?'':btn('domove','Do it',x._id)}${btn('edit-moves','Edit',x._id,'link')}</div></li>`}).join('')||'<li class="empty">Nothing planned. For example: sell euros for cash when the price is right.</li>'}</ul></div>
  <div><div class="head"><h2>How your money is divided</h2>${btn('shares',shares()?'Change':'Set')}</div>${shareList()}</div></div>`},
 whatif(){readSim();
  return`<div class="card" id="sim"><div class="head"><h2>What would I have if I</h2><div class="row" id="s-do"></div></div>
  <div id="s-top" role="status"></div>
  <div class="chips">${Object.entries(CH).map(([k,c])=>`<button data-act="simadd" data-id="${k}">${c[0]}</button>`).join('')}</div>
  <div id="s-list" style="margin-top:14px"></div>
  <label class="row" style="margin-top:14px">Look ahead <select id="s-ahead" style="width:auto">${[[3,'3 months'],[6,'6 months'],[12,'1 year'],[24,'2 years'],[36,'3 years'],[60,'5 years']].map(([n,l])=>`<option value="${n}" ${sim.ahead===n?'selected':''}>${l}</option>`).join('')}</select></label></div>
  <div class="card" id="s-out"></div>`}
};
P.zakat=()=>{
  const x=zakatOf(),ys=zakatYears(),z=zk(),t=today(),cur=ys?.list[0]?.y===ys?.last.y?ys?.list[0]:null,open=cur&&!cur.x,owe=cur?.x&&cur.left>0?cur:null,o=open?zakatOf(cur.date):x;
  const long=d=>parseD(d).toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'}),n=ys?daysTo(t,ys.next.date):0,late=d=>[d,ys.first,ys.from].sort()[2];
  const dip=ys&&(open?zakatDip(late(zDay(cur.y-1)),cur.date):zakatDip(late(ys.last.date),t)),gold=prices.top('G24'),notes=[];
  if(!x.ok)notes.push('A price is missing, so zakat cannot be worked out. Add it in Accounts, Prices.');
  if(dip)notes.push(`By your entries, your savings were below the minimum on ${showD(dip)}. The year then starts again on the day they reach it, so check your zakat day.`);
  if(x.ok&&Math.abs(o.total/o.min-1)<.1)notes.push('Your savings are close to the minimum. Check the price of gold on your zakat day.');
  if(x.ok&&['G24',...x.rows.filter(r=>r.on).map(r=>r.a.unit)].some(u=>u!=='EGP'&&!prices.top(isGold(u)?'G24':u)))notes.push('No price source answered, so the last saved price is used. It is the cautious one and may be too low for zakat, so check it before you save.');
  if(prices.quote('G24')?.wide)notes.push('The sources for the gold price differ a lot. Check it before you save.');
  const top=owe?['Left to pay for '+owe.y,owe.left]:open?[`Zakat for ${cur.y}, due since ${showD(cur.date)}`,cur.due]:['Zakat, if it were due today',x.due];
  const row=r=>`<li>${acctIcon(r.a)}<div class="main">${esc(r.a.name)}<div class="small">${esc(qty(r.b,r.a.unit))}${r.a.unit!=='EGP'&&r.p!==null?' at '+nf(r.p)+' EGP':''}${r.b<0&&!r.on?'. Take it off only if it must be paid now.':''}</div></div><div class="end"><div class="amt ${r.on?'':'small'}">${r.on?egp(r.v):r.b<0?'Not taken off':'Not counted'}</div>${btn(r.b<0?'zdebt':'zout',r.b<0?(r.on?'Do not take off':'Take off'):r.on?'Leave out':'Count it',r.a._id,'link')}</div></li>`;
  const year=k=>`<li class="wrapm"><div class="main">${k.y}<div class="small">${k.x?`${showD(k.date)}. ${egp(k.x.total)} counted, 21K gold at ${nf(k.x.gram)} EGP a gram.`:'Due since '+showD(k.date)+', not saved yet.'}</div>${k.x&&k.due?`<div class="bar"><i class="save" style="width:${Math.min(100,k.paid/k.due*100)}%"></i></div><div class="small">${egp(k.paid)} paid${k.left?', '+egp(k.left)+' left':''}</div>`:''}</div><div class="amt">${k.due?egp(k.due):'Nothing due'}</div><div class="row">${k.x&&k.left&&k!==owe?btn('zpay','Record a payment',k.y):''}${btn('zyear',k.x?'Work it out again':'Work it out',k.y,k.x?'link':'')}</div></li>`,list=ys?ys.list.filter(k=>!(open&&k===cur)):[];
  return`<div class="cols"><div><div class="head"><h2>Zakat al-mal <span lang="ar" dir="rtl">زكاة المال</span></h2>${btn('zakat',ys?'Change':'Choose your zakat day','',ys?'':'go')}</div>
  <p class="soft">${top[0]}</p><p class="big worth">${x.ok?egp(top[1]):'No price'}</p>${x.ok&&!owe?`<p>${o.total>=o.min?zakatWords(o):o.all>=o.min?'What is older than a year is below the minimum, so nothing is due yet.':'Your savings are below the minimum, so nothing is due.'}</p>`:''}
  ${open?`<div class="row" style="margin-top:12px">${btn('zyear','Save this amount',cur.y,'go')}</div>`:owe?`<div class="row" style="margin-top:12px">${btn('zpay','Record a payment',owe.y,'go')}</div>`:''}
  ${notes.map(m=>`<div class="note"><span>${m}</span></div>`).join('')}
  <p style="margin-top:14px">${ys?`Your zakat day is <b>${z.solar?parseD(ys.next.date).toLocaleDateString('en-GB',{day:'numeric',month:'long'}):showH({d:z.hday,m:z.hmonth})}</b>. The next one is ${long(ys.next.date)}, in ${n} ${n===1?'day':'days'}.`:'Zakat is due once every Hijri year, on the day your savings first reached the minimum. Choose that day and the app reminds you.'} Today is ${showH(hijri(t))}.${ys?.next.paid?` You already paid ${egp(ys.next.paid)} for ${ys.next.y}.`:''}</p>${ys&&!open&&!owe?btn('zpay','Pay early for '+ys.next.y,ys.next.y,'link'):''}
  ${x.ok&&ys?`<p class="all" style="margin-top:14px"><span>Expected on ${showD(ys.next.date)}</span><span class="amt">${egp(zakatStatement(ys.next.date).left)}</span></p>`:''}${x.ok?'<p style="margin-top:8px"><a href="#plan/statement">See the statement, month by month</a></p>':''}
  ${ys&&!ys.last.known?`<p class="soft" style="margin-top:10px">Your last zakat day was ${showD(ys.last.date)}, before your entries here begin. If zakat was due then and you have not paid it, it is still owed. ${btn('zpaid','I have paid it',ys.last.date,'link')}${btn('zyear','Work it out',ys.last.y,'link')}</p>`:''}
  ${list.length?`<div class="head"><h2>Year by year</h2></div><ul class="list">${list.map(year).join('')}</ul>`:''}</div>
  <div><div class="head"><h2>${owe?'If it were due today':'How it is worked out'}</h2></div><ul class="list">${o.rows.map(row).join('')||'<li>No savings yet.</li>'}</ul>
  <table style="margin-top:10px"><tbody>${zakatLines(o)}</tbody></table>
  ${zakatOther(o)}
  <p class="soft" style="margin-top:10px">${open?`Balances of ${showD(cur.date)}, prices of today. `:''}Zakat uses the highest announced price, so it does not come out short. Your net worth uses the lowest.${gold?` Gold price from ${esc(gold.s)}, ${tm(gold.t)}.`:''}</p></div></div>
  <div class="card"><details><summary>The rules used, with their sources</summary><ul class="list">${RULES.map(([r,...s])=>`<li><div class="main">${r}<div class="small">${s.map(([l,u])=>`<a href="${u}" target="_blank" rel="noopener noreferrer">${l}</a>`).join(', ')}</div></div></li>`).join('')}</ul></details>
  <p style="margin-top:12px">Ask a scholar about your own case. Dar al-Ifta answers on <b>107</b> from inside Egypt. Ask first if you have shares, property or goods to sell, a bank deposit you live on, jewellery, shared money, or zakat of earlier years.</p></div>`;
};
// The statement runs to the next zakat day, or for one Hijri year when none is chosen. Another date can be tried without changing anything.
let zTo='',zOpen=new Set;
const zakatGoal=()=>{const h=hijri(today());return zakatYears()?.next.date||hijriDate(h.y+1,h.m,h.d)},zMax=()=>plusMonths(today(),24),zMin=()=>plusDays(today(),1),zDate=()=>zTo>=zMin()&&zTo<=zMax()?zTo:zakatGoal();
P.statement=()=>{const g=zDate();
  return`<div class="card"><div class="head"><h2>Month by month</h2></div>
  <label class="until">Zakat date <input type="date" id="z-to" value="${g}" min="${zMin()}" max="${zMax()}"></label><p id="z-msg" class="soft" role="status">${zakatYears()?'You can try another date here. Your zakat day stays as it is.':'You have not chosen your zakat day yet, so this ends one Hijri year from today. Try any date here.'}</p>
  <div id="z-out">${zakatSheet(g)}</div></div>`};
const NOSPEND='Your spending is empty, so the full 12 salaries are taken off. The total is already after spending, so this zakat is probably too low.';
const zakatWords=x=>`${zPct()} of ${egp(x.total)}${x.own?', what is older than a year':''}${x.due>x.plain?`, plus a margin of ${nf(zk().margin)}%`:''}`;
// The rows from the total to the amount to pay, the same on both pages.
function zakatLines(x,paid=0){
  const z=zk(),k=v=>'12 × '+whole(v);
  return`${x.debt?line('Debts due now',['−'+whole(x.debt)]):''}${x.need?line('Saved for a basic need',['−'+whole(x.need)]):''}${x.own?line('Total',[whole(x.all)],'sum')+line(`Last 12 salaries<div class="small">${k(z.pay)}</div>`,['−'+whole(12*z.pay)])+(z.used?line(`Already spent of them<div class="small">${k(z.used)}</div>`,['+'+whole(12*z.used)]):''):''}${line(x.own?'Older than a year':'Counted, in EGP',[whole(x.total)],'sum')}${x.min===null?'':line(`Minimum: ${NISAB} g of 21K gold${x.gram?`<div class="small">at ${nf(x.gram)} EGP a gram</div>`:''}`,[nf(Math.round(x.min),0)])}${line(`Zakat: ${zPct()}${z.solar?'':', one fortieth'}`,[whole(x.plain)],'sum')}${x.due>x.plain?line(`Margin of ${nf(z.margin)}%`,['+'+whole(x.due-x.plain)])+line('With the margin',[whole(x.due)],'sum'):''}${paid?line('Already paid early',['−'+whole(paid)])+line('Left to pay',[whole(x.left)],'sum'):''}`;
}
// What the other way of counting gives, so the choice is made with both amounts in sight.
const zakatOther=x=>`<div class="other"><p>${x.own?`<b>If everything is counted: ${egp(x.full)}.</b> Dar al-Ifta and Al-Azhar count what you saved during the year too.`:x.young?`<b>If what you saved from the last 12 salaries waits a year: ${egp(x.less)}.</b> Other schools allow this. Dar al-Ifta and Al-Azhar count it now.`:'Everything is counted, also what you saved from your salary during the year.'}</p>${x.own&&!zk().used?`<p>${NOSPEND}</p>`:''}${btn('zsal','Salary and margin','','link')}</div>`;
function zakatSheet(to){
  const s=zakatStatement(to),t=today(),m=t.slice(0,7),paid=s.paid,pay=recur('income').length;
  if(!s.ok)return'<p>A price is missing, so zakat cannot be worked out. Add it in Accounts, Prices.</p>';
  const name=k=>parseD(k).toLocaleDateString('en-GB',{month:'short',year:'numeric'}),sg=v=>(v<0?'−':'+')+whole(Math.abs(v));
  const row=k=>{const open=zOpen.has(k.m);return line(`<button class="link" data-act="zmonth" data-id="${k.m}" aria-expanded="${open}"><b>${name(k.m)}</b><span class="small">${k.m<m?'Recorded':k.m===m?'So far, and planned':'Planned'}</span></button>`,[whole(k.inn),whole(k.out),`<b>${whole(k.end)}</b>`])
    +(open?`<tr class="lines"><td colspan="4"><ul class="list">${k.lines.map(l=>`<li><div class="main">${esc(l.name)}<div class="small">${[showD(l.date).slice(0,-5),l.note].filter(Boolean).map(esc).join('. ')}</div></div><div class="amt">${sg(l.v)}<div class="small">${whole(l.left)}</div></div></li>`).join('')||'<li>Nothing recorded or planned.</li>'}</ul></td></tr>`:'')};
  return`<p class="soft" style="margin-top:18px">Expected zakat on ${showD(to)}, ${showH(hijri(to))}</p><p class="big worth">${egp(s.left)}</p><p>${s.due?`${zakatWords(s)}${paid?`, less ${egp(paid)} already paid early`:''}.`:s.all>=s.min?'What is older than a year would be below the minimum, so nothing would be due yet.':'Your savings would be below the minimum, so nothing would be due.'}</p>
  ${s.low?`<div class="note"><span>By this plan, your savings fall below the minimum on ${showD(s.low)}. The year would then start again on the day they reach it.</span></div>`:''}
  ${zakatOther(s)}
  ${pay?'':`<p style="margin-top:14px">No salary is planned yet, so no new income is counted. ${btn('recur','Add your salary','income')}</p>`}
  <p class="hint" style="margin-top:14px">In EGP. Tap a month to see its lines.</p>
  <table class="stmt">${cols(['Month','In','Out','Balance'])}<tbody>${line('Start<div class="small">'+showD(s.from)+'</div>',['','',`<b>${whole(s.start)}</b>`])}${s.months.map(row).join('')}${line('Whole period',[whole(s.inn),whole(s.out),whole(s.end)],'sum')}</tbody></table>
  <table style="margin-top:18px"><tbody>${zakatLines(s,paid)}</tbody></table>
  <p class="soft" style="margin-top:12px">This is an estimate. Gold and currencies keep today’s highest announced price, because nobody knows the price on that day. ${s.e.perDay?`Everyday spending is about ${egp(s.e.perDay)} a day, from your last ${s.e.days} days of entries.`:`Everyday spending is not in it yet: that needs 14 days of entries, and you have ${s.e.days}. Until then, the real zakat will probably be lower.`} Months with entries show what you really recorded.</p>`;
}
document.addEventListener('change',e=>{if(e.target.id!=='z-to')return;const v=e.target.value,ok=v>=zMin()&&v<=zMax();
  $('z-msg').textContent=ok?'You can try another date here. Your zakat day stays as it is.':`Choose a date from ${showD(zMin())} to ${showD(zMax())}.`;if(ok){zTo=v===zakatGoal()?'':v;$('z-out').innerHTML=zakatSheet(v)}});
// A line on Home from a week before the zakat day until the zakat is paid.
function zakatDue(){
  const ys=zakatYears();if(!ys)return'';const c=ys.list[0],n=zakatOf().due-ys.next.paid,x=c?.left>0?[c.y,'Due since '+showD(c.date),c.left]:ys.next.date<=plusDays(today(),7)&&n>0?[ys.next.y,'Due '+showD(ys.next.date),n]:null;
  return x?`<li class="do">${icon('Zakat')}<div class="main">Zakat for ${x[0]}<div class="small">${x[1]}</div></div><div class="amt">${egp(x[2])}</div><a class="btn" href="#plan/zakat">Open</a></li>`:'';
}
const IFTA=n=>['Dar al-Ifta '+n,'https://www.dar-alifta.org/ar/fatwa/details/'+n+'/'],AZHAR=['Al-Azhar Fatwa Center','https://gate.ahram.org.eg/News/5577116.aspx'];
const RULES=[
 ['<b>Minimum (nisab):</b> savings worth 85 g of 21K gold or more.',IFTA(21692),AZHAR],
 ['<b>Amount:</b> 2.5% of everything counted, not only of the part above the minimum. A margin on top is your own choice.',IFTA(18349),AZHAR],
 ['<b>What counts:</b> cash, bank money, currencies, and gold or silver kept as savings, all added together. Gold a woman owns to wear is not counted.',AZHAR,IFTA(19754),IFTA(22484)],
 ['<b>One Hijri year:</b> the savings must stay at or above the minimum for a full Hijri year. If they fall below it, a new year starts when they reach it again. If the Hijri year is difficult for you, the same normal date every year is allowed at 2.577%, because that year is 11 days longer.',IFTA(19862),IFTA(13398)],
 ['<b>New money:</b> what you add during the year is counted with the rest on your zakat day. It does not wait for a year of its own. The Shafi’i, Maliki and Hanbali schools let savings from a salary wait until they are a year old, and then count them. You can choose that under Salary and margin.',AZHAR,IFTA(17880),['Islamweb 121013','https://www.islamweb.net/ar/fatwa/121013/'],['Jordan’s Dar al-Ifta 2951','https://www.aliftaa.jo/research-fatwas/2951']],
 ['<b>Gold price:</b> the announced price without workmanship, on the day you pay. Where shops announce two prices, this app takes the higher one. That part is the app’s own careful choice.',['Dar al-Ifta, in El Watan','https://www.elwatannews.com/news/details/6781282']],
 ['<b>Debts:</b> what you owe is taken off if it is due now.',AZHAR,IFTA(15928)],
 ['<b>Money you lent:</b> counted when you get it back, for one year. Leave it out until then.',IFTA(23878)],
 ['<b>Basic needs:</b> money saved for a home your family needs, or for marriage, is not counted. What is left over is.',IFTA(17733),IFTA(11882)],
 ['<b>Paying:</b> at once when it is due. Early is allowed when it helps the poor, and so are parts during the year, finished before the next zakat day.',IFTA(20038),IFTA(13922)],
 ['<b>Who receives it:</b> the poor and the others named in the Quran, 9:60. Not the payer’s parents, children or wife, but a brother or sister in need may.',IFTA(16568)],
 ['<b>Earlier years:</b> zakat that was not paid is still owed for each year. If you do not know when it began, estimate as well as you can, and round up.',IFTA(17423),IFTA(17848)],
 ['<b>Dates:</b> the Hijri dates here are calculated and can differ by a day from the moon sighting in Egypt.']];
/* The what-if page. Nothing here changes real entries; Save keeps the list of changes so it opens the same on every device. */
let sim={ahead:12,list:[],dirty:false};
function readSim(){if(sim.dirty)return;const x=live(S.plan).find(r=>r._id==='sim');sim={ahead:x?.ahead||12,list:(x?.list||[]).filter(c=>CH[c?.k]).map(c=>({...c})),dirty:false}}
const simValue=c=>{const n=num(c.v);return!String(c.v).trim()?null:n>0&&!(CH[c.k][2]==='p'&&(c.down?n>=100:n>1000))?n*(c.down?-1:1):NaN};
function drawChanges(){
  const when=Array.from({length:sim.ahead+1},(_,i)=>[i,i?'in '+parseD(plusMonths(today(),i)).toLocaleDateString('en-GB',{month:'long',year:'numeric'}):'now']);
  $('s-list').innerHTML=sim.list.map((c,i)=>{const[,l,t]=CH[c.k];
    return`<div class="change" data-i="${i}"><span class="what">${l}</span><input data-sim="v" inputmode="decimal" autocomplete="off" aria-label="${l}" value="${esc(c.v)}">${t==='m'?'<span class="unit">EGP a month</span>':t==='o'?`<select data-sim="at" aria-label="When">${when.map(([k,w])=>`<option value="${k}" ${k===Math.min(c.at,sim.ahead)?'selected':''}>${w}</option>`).join('')}</select>`:`<select data-sim="down" aria-label="Direction"><option value="">% rise</option><option value="1" ${c.down?'selected':''}>% fall</option></select>`}<button class="link" data-act="simdel" data-id="${i}" aria-label="Remove: ${l}">Remove</button><span class="bad" hidden></span></div>`}).join('');
  drawSim();
}
function drawSim(){
  $('s-do').innerHTML=(sim.list.length?btn('simclear','Start again','','link'):'')+(sim.dirty&&(sim.list.length||live(S.plan).some(x=>x._id==='sim'))?btn('simsave','Save'):'');
  const list=[];sim.list.forEach((c,i)=>{const v=simValue(c),e=$('s-list').children[i]?.querySelector('.bad');if(e){e.hidden=!Number.isNaN(v);e.textContent=CH[c.k][2]==='p'?'Type a percentage, such as 10.':'Type an amount above zero.'}if(v)list.push({k:c.k,v,at:CH[c.k][2]==='o'?Math.min(c.at,sim.ahead):null})});
  const e=everyday(),ev=e.perDay||0,f=flows(Array.from({length:sim.ahead+1},(_,i)=>i?plusMonths(today(),i):today())),a=project(f,[],ev),b=list.length?project(f,list,ev):null,now=a[0],x=a.at(-1),y=b?.at(-1),z=y||x,d=y?y.total-x.total:0;
  const dry=q=>q.find(p=>p.cash<-.5)?.date,da=dry(a),db=b&&dry(b),notes=[],goals=live(S.goals).filter(g=>!g.acct&&g.target>now.total);
  if(b?db:da)notes.push(`Your pounds would run out around ${showD(b?db:da)}. After that you would need to sell gold or currency, or spend less.`);
  const sold=list.filter(c=>c.k==='sell').reduce((n,c)=>n+c.v,0);if(sold&&y.g<=1e-9)notes.push('That sells all your gold, or more than you would have.');
  const row=(l,k)=>line(l,[whole(now[k]),about(x[k]),...(y?[about(y[k])]:[])].map((v,i)=>k==='gold'?`${v}<div class="small">${hid?DOTS:nf([now,x,y][i].g,1)} g</div>`:v),k==='total'?'sum':'');
  const hit=(q,g)=>{const p=q.find(p=>p.total>=g.target);return p?'by '+showD(p.date):'not within this time'};
  const n=live(S.recur).length,inc=recur('income').length;
  $('s-top').innerHTML=`<p class="soft">On ${showD(z.date)} you would have about</p><p class="big answer">${about(z.total)} EGP</p><p>${y?Math.abs(d)<50?'The same total as if nothing changes.':`<b class="${d<0?'bad':'up'}">${about(Math.abs(d))} EGP ${d<0?'less':'more'}</b> than if nothing changes.`:'This is if nothing changes. Press a button to try a change.'}</p>`;
  $('s-out').innerHTML=`${notes.map(t=>`<div class="note"><span>${t}</span></div>`).join('')}${b&&da&&!db?`<p class="up" style="margin-top:8px">These changes keep your pounds from running out around ${showD(da)}.</p>`:''}
  <div style="margin:10px 0 18px">${pathChart(a,b)}</div>
  <table>${cols(['EGP','Today','If nothing changes',...(y?['With your changes']:[])])}<tbody>${row('Egyptian pounds','cash')}${row('Gold','gold')}${row('Foreign currency','fx')}${row('Total','total')}</tbody></table>
  ${goals.length?`<ul class="list" style="margin-top:14px">${goals.map(g=>`<li><div class="main">Goal: ${esc(g.name)}<div class="small">If nothing changes: ${hit(a,g)}${b?'. With your changes: '+hit(b,g):''}.</div></div><div class="amt">${egp(g.target)}</div></li>`).join('')}</ul>`:''}
  <p class="soft" style="margin-top:14px">Counted: what you own now, ${n?n+(n===1?' repeating entry':' repeating entries'):'no repeating bills or income yet'}, and ${e.perDay!==null?`about ${egp(ev)} a day of everyday spending`:'no everyday spending, because that needs 14 days of entries'}. Prices stay as they are today unless you change them. ${inc?'':'Your salary counts only after you add it under Bills, Income. '}This is an estimate, not a promise.</p>`;
}
document.addEventListener('input',e=>{
  if(e.target.id==='s-ahead'){sim.ahead=Number(e.target.value);sim.dirty=true;return drawChanges()}
  const k=e.target.dataset?.sim;if(!k)return;const c=sim.list[e.target.closest('.change').dataset.i];
  c[k]=k==='at'?Number(e.target.value):k==='down'?!!e.target.value:e.target.value;sim.dirty=true;drawSim();
});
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
const LAB={no:'Not suggested',bill:'Bill',once:'Comes once',end:'Last payment',of:'Payments in all',vary:'Different each time',firm:'Company',ref:'Number',solar:'Zakat date',way:'Savings from salary',paidTo:'Zakat paid up to',young:'Younger than a year',pay:'Salary a month',used:'Spent a month',margin:'Margin %',hday:'Hijri day',start:'First reached the minimum',hmonth:'Hijri month',debt:'Debts due now',need:'Saved for a need',out:'Left out',debts:'Debts taken off',gram:'21K gold, a gram',total:'Counted',min:'Minimum',due:'Zakat',deduct:'Taken off',cost:'Paid for each',want:'Price to wait for',done:'Done on',gold:'Gold %',fx:'Currency %',cash:'Pounds %',months:'Safety months',mode:'Price used',type:'Type',amount:'Amount',acct:'Account',to:'To account',toAmount:'Amount received',cat:'Category',date:'Date',payee:'Payee',note:'Note',name:'Name',unit:'Unit',opening:'Opening balance',openDate:'Opening date',price:'Price',source:'Source',limits:'Limits',every:'Repeats',next:'Next due',target:'Target',by:'Target date',deleted:'Deleted'};
function fval(k,v){if(v===null||v==='')return'empty';if(k==='acct'||k==='to')return aname(v);if(k==='cat')return cname(v);if(k==='limits')return Object.entries(v).map(([m,n])=>m+': '+(hid?DOTS:nf(n))).join(', ')||'none';if(typeof v==='boolean')return v?'yes':'no';if(k==='no')return v.join(', ')||'none';if(k==='out'||k==='debts')return v.map(aname).join(', ')||'none';if(k==='hmonth')return HM[v-1][0];if(k==='every')return EVERY[v]?.[0]||v;if(typeof v==='number')return hid?DOTS:nf(v,4);return/date|next|by|done|start|^end$/i.test(k)?showD(v):String(v)}
function traces(){
  const out=[],add=(kind,col,r)=>(r.log||[]).forEach((e,i)=>out.push({kind,col,r,e,i}));
  LISTS.forEach(k=>S[k].forEach(r=>add(k,k,r)));Object.entries(txParts).forEach(([c,a])=>a.forEach(r=>add('tx',c,r)));
  return out.sort((a,b)=>b.e.t.localeCompare(a.e.t));
}
const rname=(k,r)=>k==='tx'?(r.payee||{expense:'Spending',income:'Income',transfer:'Transfer',adjust:'Correction'}[r.type])+' '+qty(r.amount,unitOf(r.acct)||'EGP'):k==='prices'||k==='rates'?UNITS[r.unit]+' price':k==='moves'?'planned move':k==='plan'?r._id==='sim'?'what-if changes':r._id==='zakat'?'zakat settings':r._id==='hints'?'suggestions':r.y?'zakat for '+r.y:'division of money':r.name;
// Activity, Summary: what was really spent, by day, week or month.
function summary(){
  const t=today(),m=t.slice(0,7),list=costs();
  const bars={day:()=>Array.from({length:14},(_,i)=>{const d=plusDays(t,i-13);return[String(parseD(d).getDate()),d,d]}),week:()=>Array.from({length:8},(_,i)=>{const b=plusDays(t,(i-7)*7);return[showD(plusDays(b,-6)).slice(0,-5),plusDays(b,-6),b]}),month:()=>Array.from({length:6},(_,i)=>{const k=addMonth(m,i-5);return[showM(k),k+'-01',monthEnd(k)]})}[per]();
  const used=[['Today',t],['Last 7 days',plusDays(t,-6)],['This month',m+'-01'],['This year',t.slice(0,4)+'-01-01']].map(([l,a])=>[l,between(list,a,t)]);
  const cats=Object.entries(monthSum(m,'expense').by).sort((a,b)=>b[1]-a[1]);
  return`${cats.length?`<div class="card"><div class="head"><h2>This month by category</h2></div><p class="soft">Tap one to see its entries.</p>${catBars(cats)}</div>`:''}
  <div class="card"><div class="head"><h2>What you really spent</h2><div class="tabs" role="group" aria-label="Show spending by">${[['day','Daily'],['week','Weekly'],['month','Monthly']].map(([k,l])=>`<button data-act="per" data-id="${k}" ${per===k?'aria-current="true"':''}>${l}</button>`).join('')}</div></div>
  ${list.length?`${chart(bars.map(([l,a,b])=>{const y=between(list,a,b);return[l,[['bill',y.bill],['ever',y.ever]],y.total]}))}${keys(SPEND)}
  <table style="margin-top:18px">${cols(['EGP','Bills','Everyday','Total'])}<tbody>${used.map(([l,y])=>line(l,[whole(y.bill),whole(y.ever),`<b>${whole(y.total)}</b>`])).join('')}</tbody></table>`:'<p>No spending recorded yet.</p>'}</div>`
}
function drawActivity(){
  const q=$('f-q').value.trim().toLowerCase(),ty=$('f-type').value,ac=$('f-acct').value,mo=$('f-month').value,ca=$('f-cat').value;
  const a=newest(txs()).filter(t=>(!ty||(ty==='bill'?isBill(t)&&t.type==='expense':t.type===ty))&&(!ac||t.acct===ac||t.to===ac)&&(!ca||(ca==='none'?!t.cat&&(t.type==='expense'||t.type==='income'):t.cat===ca))&&(!mo||t.date.startsWith(mo))&&(!q||[t.payee,t.note,cname(t.cat),aname(t.acct)].join(' ').toLowerCase().includes(q)));
  const sum=k=>a.filter(t=>t.type===k).reduce((s,t)=>s+inEgp(t),0),out=sum('expense'),inn=sum('income');
const on=[['f-q',q&&'“'+q+'”'],['f-type',ty&&$('f-type').selectedOptions[0].text],['f-acct',ac&&aname(ac)],['f-cat',ca&&(ca==='none'?'Uncategorised':cname(ca))],['f-month',mo&&parseD(mo).toLocaleDateString('en-GB',{month:'long',year:'numeric'})]].filter(x=>x[1]),n=on.filter(x=>x[0]!=='f-q').length;
  $('f-open').textContent=n?`Filter (${n})`:'Filter';
  paint($('activity'),`${on.length?`<div class="chips picked" role="group" aria-label="Filters in use">${on.map(([k,l])=>`<button data-act="unfilter" data-id="${k}" aria-label="Remove filter: ${esc(l)}">${esc(l)}${SVG('M7 7l10 10M17 7 7 17')}</button>`).join('')}${on.length>1?btn('unfilter','Clear all','','link'):''}</div>`:''}
  ${a.length?`<p class="count">${a.length} ${a.length===1?'entry':'entries'}${out?`, <b>${egp(out)} spent</b>`:''}${inn?`, ${egp(inn)} received`:''}</p><div class="card flush">${days(a.slice(0,moreA),a)}</div>${a.length>moreA?`<p style="margin-top:16px">${btn('moreA','Show more')}</p>`:''}`
   :`<div class="card empty">${on.length?`<p>No entries match.</p>${btn('unfilter','Clear filters')}`:`<p>No entries yet. Add what you spend or receive.</p>${btn('tx','Add entry','','go')}`}</div>`}`)
}
let shownT=[];
function drawTrace(){
  const q=$('t-q').value.trim().toLowerCase(),k=$('t-kind').value;
  const a=traces().map(x=>({...x,name:rname(x.kind,x.r),det:Object.entries(x.e.c).filter(([f])=>LAB[f]).map(([f,[o,n]])=>o===null&&(n===null||n===''||n===false)?'':LAB[f]+': '+(o===null?'':fval(f,o)+' → ')+fval(f,n)).filter(Boolean).join(' · ')}))
   .filter(x=>(!k||x.kind===k)&&(!q||(x.name+' '+x.det+' '+x.e.a+' '+x.e.d+' '+(x.e.w||'')).toLowerCase().includes(q)));
  shownT=a.slice(0,moreT);
  paint($('trace'),`<div class="card flush"><ul class="list">${shownT.map((x,i)=>`<li><div class="main"><b>${esc(x.e.a)}</b> ${esc(x.name)}<div class="small">${esc(new Date(x.e.t).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}))} · ${esc(x.e.d)}${x.e.w?' · '+esc(x.e.w):''}</div><div>${esc(x.det)}</div></div>${!x.r.auto&&!(x.r.deleted&&(x.e.a==='Created'||x.e.a==='Imported'))?`<button class="link" data-act="undo" data-i="${i}">Undo</button>`:''}</li>`).join('')||'<li class="empty">No changes match.</li>'}</ul></div>${a.length>moreT?`<p style="margin-top:16px">${btn('moreT','Show more')}</p>`:''}`);
}
function draw(){
  if(!opened)return;
  const any=live(S.accounts).length>0||view==='settings'||(S.accounts.length>0&&(page==='history'||view==='accounts'));
  const v=!any&&!ready?'start':any?view:'start';
  ['start','home','activity','accounts','plan','settings'].forEach(k=>$('v-'+k).hidden=k!==v);
  document.querySelectorAll('nav a,#gear').forEach(a=>a.hash==='#'+view?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
  const w=where();$('title').textContent=v==='start'?ready?'Welcome':'Budget Tracker':w.title;document.title=w.title+' - Budget Tracker';$('app').classList.toggle('sub',!!w.up);$('back').hidden=!w.up;if(w.up){$('back').href='#'+w.up[0];$('back').setAttribute('aria-label','Back to '+w.up[1]);$('back').title='Back to '+w.up[1]}
  $('add').hidden=!live(S.accounts).length;
  mark();$('hide').setAttribute('aria-pressed',hid);$('hide').setAttribute('aria-label',hid?'Show amounts':'Hide amounts');
  if(v==='activity')document.querySelectorAll('#a-tabs a').forEach(a=>{const k=a.hash.split('/')[1]||'entries',on=k===(page||'entries');$('a-'+k).hidden=!on;on?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')});
  if(v==='activity'&&page==='history')drawTrace();
  else if(v==='activity'&&page==='summary')paint($('a-summary'),summary());
  else if(v==='activity'){const s=$('f-acct'),o=s.value;s.innerHTML='<option value="">All accounts</option>'+acctOpts().map(([i,l])=>`<option value="${esc(i)}">${esc(l)}</option>`).join('');s.value=o;if(s.selectedIndex<0)s.value='';const c=$('f-cat'),k=c.value;c.innerHTML='<option value="">All categories</option><option value="none">Uncategorised</option>'+live(S.cats).map(x=>`<option value="${esc(x._id)}">${esc(x.name)}</option>`).join('');c.value=k;if(c.selectedIndex<0)c.value='';if(want){$('f-q').value=$('f-type').value='';s.value=want.acct||'';c.value=want.cat||'';$('f-month').value=want.month||'';want=null}drawActivity()}
  else if(v==='plan'&&planTab==='whatif'&&$('s-out')&&document.activeElement?.closest('#sim'))drawSim(); // someone is typing there
  else if(v==='plan'&&planTab==='statement'&&document.activeElement?.id==='z-to')$('z-out').innerHTML=zakatSheet(zDate()); // someone is choosing a date
  else{paint($('v-'+v),V[v]());if(v==='plan'&&planTab==='whatif')drawChanges()}
}
// Writes a part of the page, and only when it changed. What was open stays open, and the keyboard stays where it was.
const painted=new WeakMap,spot=e=>e.id?'#'+CSS.escape(e.id):e.matches('a[href]')?`a[href="${CSS.escape(e.getAttribute('href'))}"]`:e.dataset.act?['act','id','i','f'].filter(k=>e.dataset[k]!==undefined).map(k=>`[data-${k}="${CSS.escape(e.dataset[k])}"]`).join(''):e.dataset.f?`[data-f="${e.dataset.f}"]`:null;
function paint(el,h){
  if(painted.get(el)===h&&el.firstChild)return;
  const at=document.activeElement,key=el.contains(at)&&spot(at),more=el.querySelector('details[open]');
  el.innerHTML=h;painted.set(el,h);
  if(more)el.querySelector('details')?.setAttribute('open','');if(key)el.querySelector(key)?.focus({preventScroll:true});
}
// The name of the page, and where Back leads: nothing on the four sections themselves.
const PLANS={bills:'Bills and salary',limits:'Spending limits',forecast:'Forecast',goals:'Goals',whatif:'What if',zakat:'Zakat',statement:'Zakat statement'};
function where(){
  if(view==='accounts'&&page)return{title:page==='prices'?'Prices':live(S.accounts).find(a=>a._id===page)?.name||'Account',up:['accounts','Accounts']};
  if(view==='plan'&&page){const r=live(S.recur).find(r=>r._id===page);return{title:r?.name||'Bill',up:['plan/bills','Bills and salary']}}
  if(view==='plan')return planTab?{title:PLANS[planTab],up:planTab==='statement'?['plan/zakat','Zakat']:['plan','Plan']}:{title:'Plan'};
  return{title:{home:'Home',activity:'Activity',accounts:'Accounts',settings:'Settings'}[view],up:view==='settings'?['home','Home']:null};
}
let want=null; // the category, month or account to show when Activity opens
let queued=false;const redraw=()=>{if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;draw()})}};
// Addresses of the version before, which may be saved as bookmarks.
const OLD={'':'home',overview:'home',invest:'accounts',trace:'activity/history'};
function route(){
  let to=location.hash.slice(1),[h,t]=to.split('/');
  const go=OLD[h]||(V[h]&&h!=='start'||h==='activity'||(h==='account'||h==='bill')&&t?null:'home');if(go){to=go;[h,t]=go.split('/');history.replaceState(history.state,'','#'+to)}
  view=h==='account'?'accounts':h==='bill'?'plan':h;page=h==='account'||h==='bill'?decodeURIComponent(t):h==='activity'&&['summary','history'].includes(t)||h==='accounts'&&t==='prices'?t:'';planTab=h==='plan'&&P[t]?t:'';if(planTab!=='statement')zTo='';draw();
}
// Every page you visit has a number and remembers how far it was scrolled, so Back returns to the same place.
history.scrollRestoration='manual';const places={};let place=history.state?.k||Date.now();history.replaceState({k:place},'');
addEventListener('scroll',()=>{places[place]=scrollY},{passive:true});
addEventListener('hashchange',()=>{
  const back=history.state?.k;
  if($('dlg').open){if(saving||back&&back<place){if(!saving)close();if(back&&back<place)history.forward();return}close()}
  if(back===place)return; // came back here after closing a form
  if(!back)history.replaceState({k:Math.max(Date.now(),place+1)},'');place=history.state.k;
  if(!back&&!want&&location.hash==='#activity'&&view!=='activity')FILTERS.forEach(i=>$(i).value='');
  route();scrollTo(0,back&&places[place]||0);if(!$('dlg').open)$('title').focus({preventScroll:true});
});
new ResizeObserver(([e])=>document.documentElement.style.setProperty('--head',e.target.offsetHeight+'px')).observe(document.querySelector('header')); // what stops below the menu needs its height
const FILTERS=['f-q','f-type','f-acct','f-cat','f-month'];
FILTERS.forEach(i=>$(i).addEventListener('input',()=>{moreA=100;drawActivity()}));
['t-q','t-kind'].forEach(i=>$(i).addEventListener('input',()=>{moreT=100;drawTrace()}));

/* ---------- actions ---------- */
const cell=s=>{s=String(s??'');if(/^[=+\-@\t]/.test(s)&&isNaN(s))s="'"+s;return/[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
function savefile(name,data){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}
// Bills as calendar events at 9:00 on their day, with an alert. Only the name is in it, never an amount.
function calendar(list){
  const safe=s=>String(s).replace(/[\\;,]/g,'\\$&').replace(/\s+/g,' ').trim(),d8=d=>d.replace(/-/g,''),size=new TextEncoder;
  const fold=l=>{let out='',n=0;for(const c of l){const b=size.encode(c).length;if(n+b>73){out+='\r\n ';n=1}out+=c;n+=b}return out}; // a line may hold 75 bytes
  const last=d=>d>28?`BYMONTHDAY=${Array.from({length:d-27},(_,i)=>28+i).join()};BYSETPOS=-1`:'BYMONTHDAY='+d; // the 31st is the last day in a shorter month
  const RULE={day:()=>'FREQ=DAILY',workday:()=>'FREQ=WEEKLY;BYDAY=SU,MO,TU,WE,TH',week:()=>'FREQ=WEEKLY',month:r=>'FREQ=MONTHLY;'+last(r.day),year:r=>'FREQ=YEARLY'+(r.day===29&&r.next.slice(5,7)==='02'?';BYMONTH=2;'+last(29):'')};
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Budget Tracker//EN','CALSCALE:GREGORIAN'];
  for(const r of list){
    let d=r.next;while(d<today()&&!(r.end&&nextDue({...r,next:d})>r.end))d=nextDue({...r,next:d}); // not in the past
    lines.push('BEGIN:VEVENT','UID:'+r._id+'@budget-tracker','DTSTAMP:'+new Date().toISOString().replace(/[-:]|\.\d+/g,''),'DTSTART:'+d8(d)+'T090000','DURATION:PT15M','SUMMARY:'+safe((r.type==='income'?'':'Pay ')+r.name),...(r.once?[]:['RRULE:'+RULE[r.every](r)+(r.end?';UNTIL='+d8(r.end)+'T235959':'')]),'TRANSP:TRANSPARENT','BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+safe(r.name),'TRIGGER:PT0S','END:VALARM','END:VEVENT');
  }
  return[...lines,'END:VCALENDAR',''].map(fold).join('\r\n');
}
// On an iPhone the file goes through the share sheet: opening it from a mail is what adds it to Calendar there.
async function toCalendar(list){
  if(!list.length)return toast('Add a bill first.');const phone=/^iP/.test(device),name='bills.ics',file=new File([calendar(list)],name,{type:'text/calendar'});
  if(phone&&navigator.canShare?.({files:[file]}))try{await navigator.share({files:[file]});return toast('If you chose Mail, open that mail and tap the file to add it to Calendar.')}catch(e){if(e.name==='AbortError')return}
  savefile(name,await file.text());toast(phone?'Open the file to add it to Calendar.':'bills.ics is saved. To use it on the iPhone, mail it to yourself and tap it there.');
}
const firstAcct=f=>live(S.accounts).find(f)?._id;
const trade=(sell,x={})=>{const c=firstAcct(a=>a.unit==='EGP'),o=firstAcct(a=>isGold(a.unit))||firstAcct(a=>a.unit!=='EGP');if(!c||!o)return toast('Add a pound account and a gold or currency account first.');openForm('trade',{sell,acct:sell?o:c,to:sell?c:o,date:today(),...x})};
// Records a repeating entry for its waiting date, or for every date up to today at once.
async function record(id,all){
  const r=byId('recur',id),days=all?dues(r,today()):[r.next],cols={},done=[];if(over(r))return;
  // The entry id includes the due date, so recording the same bill on two devices makes one entry.
  for(const d of days){const tid='r-'+id+'-'+d;if(allTx().some(t=>t._id===tid&&!t.deleted))continue;
    (cols[findCol('tx',tid)]||={})[tid]={type:r.type,amount:r.amount,acct:r.acct,date:d>today()?today():d,cat:r.cat,payee:r.name,note:'',to:null,toAmount:null,deleted:false}}
  for(const c in cols)done.push(...await saveMany(c,cols[c],null,'From repeating entry'));
  done.push(await save('recur',id,{next:nextDue({...r,next:days.at(-1)})},'Recorded'));
  toast(r.name+(days.length>1?' recorded '+days.length+' times':' recorded'),done.filter(Boolean));
}
const flip=(k,id)=>run(async()=>{const a=zk()[k]||[],on=a.includes(id),r=await save('plan','zakat',{[k]:on?a.filter(x=>x!==id):[...a,id]});toast('Saved',r?[r]:[])},(k==='out'?'zout:':'zdebt:')+id);
const A={
 moredo:id=>{moreDo=moreDo===id?'':id;redraw()},
 tomain:()=>$('title').focus(),
 rate:u=>{const x=rule(u);openForm('rates',{_id:u,unit:u,mode:x.mode,deduct:x.deduct})},
 refresh:(_,b)=>{b.setAttribute('aria-busy','true');Promise.all([prices.refresh(),store.pull().catch(()=>{})]).then(()=>toast(prices.status().checked?'Prices checked':'No price source answered. Try again later.')).finally(()=>b.removeAttribute('aria-busy'))},
 retry:()=>{state={ok:null};syncText();store.pull().catch(()=>{})},
 buy:id=>trade(false,id&&{to:id}),sell:id=>trade(true,id&&{acct:id}),moves:()=>openForm('moves'),shares:()=>openForm('plan',shares()),
 domove:id=>{const x=byId('moves',id);trade(unitOf(x.acct)!=='EGP',{acct:x.acct,to:x.to,amount:String(x.amount),move:id})},
 zakat:()=>openForm('zakat',byId('plan','zakat')),
 zyear:y=>{const x=zakatYears(),d=byId('plan','zakat-'+y)?.date||zDay(Number(y));openForm('zyear',{y:Number(y),date:d<x.first?x.first:d})},
 zsal:()=>openForm('zsal',byId('plan','zakat')),zpaid:d=>run(async()=>{const r=await save('plan','zakat',{paidTo:d});toast('Saved',r?[r]:[])}),
 zmonth:k=>{zOpen.has(k)?zOpen.delete(k):zOpen.add(k);$('z-out').innerHTML=zakatSheet(zDate());$('z-out').querySelector(`[data-id="${k}"]`)?.focus()},
 zout:id=>flip('out',id),zdebt:id=>flip('debts',id),
 // Opens a normal expense, named after its year in the note, so it is counted there and stays traceable.
 zpay:y=>run(async()=>{const left=zakatYears().list.find(k=>k.y===Number(y))?.left;let c=live(S.cats).find(c=>c.type==='expense'&&zakatName(c.name))?._id;if(!c){c='c-zakat';await save('cats',c,{name:'Zakat',type:'expense',limits:{},deleted:false})}
  openForm('tx');$('i-type').value='expense';$('i-catE').value=c;$('i-amount').value=left||'';$('i-note').value='Zakat '+y;sync()}),
 newkey:()=>openForm('newkey'),lock:()=>store.lock(),forget:()=>{if(confirm('Remove your budget and key from this device? The encrypted copy on GitHub stays.'))store.forget()},
 setup:()=>run(async()=>{const t=await store.code();try{await navigator.clipboard.writeText(t);toast('Setup code copied. Send it to yourself, then paste it in the app on the other device.')}catch{prompt('Copy this setup code:',t)}}),
 bill:k=>{openForm('tx');$('i-type').value='bill';$('i-when').value=k||'paid';sync();$('i-payee').focus()},
 tx:k=>{openForm('tx');if(k){$('i-type').value=k;sync()}},accounts:()=>openForm('accounts'),cats:()=>openForm('cats'),recur:k=>{openForm('recur');if(k==='income'){$('i-type').value='income';$('i-every').value='month';if(zk().pay&&!recur('income').length){$('i-name').value='Salary';$('i-amount').value=zk().pay}}else if(EVERY[k]||k==='once')$('i-every').value=k;sync()},goals:()=>openForm('goals'),
 price:id=>openForm('prices',id?{unit:id}:undefined),count:id=>openForm('count',byId('accounts',id)),
 'edit-tx':id=>openForm('tx',allTx().find(t=>t._id===id)),'edit-moves':id=>openForm('moves',byId('moves',id)),
 close:()=>close(),
 del:()=>saving||run(async()=>{const f=form,r=await save(findCol(f.kind,f.id),f.id,{deleted:true},'Deleted');close(true);if(r)toast('Deleted. It stays in the history.',[r])},'del:'),
 undo:(id,b)=>{const x=shownT[b.dataset.i];run(async()=>{await undo({col:x.col,id:x.r._id,e:x.e});toast('Undone')},'undo:'+b.dataset.i)},
 moreA:()=>{moreA+=200;drawActivity()},moreT:()=>{moreT+=200;drawTrace()},
 starter:()=>run(async()=>{const r=[];for(const[n,t]of[['Food','expense'],['Gas','expense'],['Transport','expense'],['Travel','expense'],['Rent and home','expense'],['Phone and internet','expense'],['Health','expense'],['Family','expense'],['Leisure','expense'],['Salary','income'],['Other income','income']])r.push(await save('cats','c-'+n.toLowerCase().replace(/\W+/g,'-'),{name:n,type:t,limits:{},deleted:false}));toast('Categories added',r.filter(Boolean))},'starter:'),
 pay:id=>{const r=byId('recur',id);openForm('pay',{bill:id,due:r.next,name:r.name,type:r.type,amount:String(r.amount),acct:r.acct,date:today()})},
 post:id=>byId('recur',id)?.vary?A.pay(id):run(()=>record(id,false),'bill:'+id),postall:id=>run(()=>record(id,true),'bill:'+id),
 skip:id=>run(async()=>{const r=byId('recur',id),x=await save('recur',id,{next:nextDue(r)},'Skipped');toast(r.name+' skipped',[x])},'bill:'+id),
 // Fills in one of the usual entries. Nothing is saved until you press Save.
 usual:(_,b)=>{const x=usualNow[b.dataset.i];form.touched=true;form.fresh=false;form.guessed=false;$('i-payee').value=x.payee;$('i-acct').value=x.acct;$('i-catE').value=x.cat&&!byId('cats',x.cat)?.deleted?x.cat:'';$('i-amount').value=x.amount??'';sync();clearError();keepDraft();(x.amount?$('form').querySelector('.go'):$('i-amount')).focus()},
 makebill:k=>{const t=forgotten().find(x=>x.k===k)?.t;if(!t)return;openForm('recur');for(const[i,v]of Object.entries({name:t.payee.trim(),amount:t.amount,acct:t.acct,catE:t.cat||'',next:plusMonths(t.date,1)}))$('i-'+i).value=v;sync()},
 nobill:k=>run(async()=>{const x=await save('plan','hints',{no:[...(byId('plan','hints')?.no||[]),k],deleted:false});toast('It will not be suggested again.',x?[x]:[])},'nobill:'+k),
 remind:id=>toCalendar([byId('recur',id)]),remindall:()=>toCalendar(live(S.recur).filter(r=>!over(r)&&!/day$/.test(r.every))),
 moreform:()=>{form.more=true;sync();$('form').querySelector('[data-f=ends]:not([hidden]) select,[data-f=firm] input')?.focus()},
 fixit:()=>{$('i-type').value='adjust';form.touched=true;sync();$('i-amount').focus()},
 newcat:()=>{form.fresh=!form.fresh;form.touched=true;form.guessed=false;$('i-catE').value=$('i-catI').value='';sync();if(form.fresh)$($('i-type').value==='income'?'i-newI':'i-newE').focus()},
 pick:(id,b)=>{const s=$('i-'+b.dataset.f);form.touched=true;if(b.dataset.f!=='type')form.fresh=false;s.value=s.value===id&&b.dataset.f!=='type'?'':id;form.guessed=false;sync()},
 hide:()=>{hid=!hid;remember('hide',hid?'1':'');['v-home','v-plan','v-accounts','a-summary','activity','trace'].forEach(i=>$(i).textContent='');draw();if(view==='plan'&&planTab==='whatif')drawChanges()},
 filters:()=>{const f=$('a-filters');f.classList.toggle('on');$('f-open').setAttribute('aria-expanded',f.classList.contains('on'))},
 unfilter:id=>{for(const i of id?[id]:FILTERS)$(i).value='';moreA=100;drawActivity();$('f-q').focus({preventScroll:true})},
 acct:id=>{want={acct:id};moreA=100;location.hash='activity'},
 cat:id=>{want={cat:id||'none',month:today().slice(0,7)};moreA=100;location.hash='activity'},
 look:k=>{theme.set(k);redraw()},per:k=>{per=k;redraw()},span:k=>{span=k;redraw()},
 simadd:k=>{sim.list.push({k,v:'',at:0,down:false});sim.dirty=true;drawChanges();$('s-list').lastElementChild.querySelector('input').focus()},
 simdel:i=>{sim.list.splice(i,1);sim.dirty=true;drawChanges()},simclear:()=>{const was=sim;sim={ahead:sim.ahead,list:[],dirty:true};drawChanges();toast('Changes cleared',null,{l:'Undo',f:()=>{sim=was;if($('s-list'))drawChanges()}})},
 simsave:()=>run(async()=>{const x=await save('plan','sim',{ahead:sim.ahead,list:sim.list,deleted:false});sim.dirty=false;drawChanges();toast('Changes saved. They open the same on your other devices.',x?[x]:[])}),
 csv:()=>savefile('budget-activity-'+today()+'.csv','\uFEFF'+[['Date','Type','Account','Amount','Unit','To account','Amount received','Category','Payee','Note','EGP value','Record id']].concat(newest(txs()).map(t=>[t.date,t.type,aname(t.acct),t.amount,uname(unitOf(t.acct)||''),t.to?aname(t.to):'',t.toAmount??'',t.type==='expense'||t.type==='income'?cname(t.cat):'',t.payee,t.note,round(inEgp(t),2),t._id])).map(r=>r.map(cell).join(',')).join('\r\n')),
 backup:()=>savefile('budget-backup-'+today()+'.json',JSON.stringify({app:'budget-tracer',saved:new Date().toISOString(),records:{...S,...txParts}},null,1))
};
['accounts','prices','cats','recur','goals'].forEach(k=>A['edit-'+k]=id=>openForm(k,byId(k,id)));
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(!b||b.getAttribute('aria-busy')==='true')return;A[b.dataset.act]?.(b.dataset.id,b)});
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
  addEventListener('store-state',e=>{const was=trouble;state=e.detail;trouble=state.ok?null:state.error;syncText();if(!was!==!trouble&&!ready)redraw()});
  addEventListener('prices',()=>{if(!document.querySelector('.line[data-k]'))redraw();keepSoon()});
  route();prices.refresh();
  for(;;){try{await store.pull();break}catch(e){redraw();await new Promise(r=>setTimeout(r,e.code==='offline'?5000:30000))}}
  ready=true;redraw();keepSoon();
  const d=await store.draft().catch(()=>null);if(d?.kind&&F[d.kind]&&!form)toast('You did not finish an entry.',null,{l:'Continue',f:()=>openForm(d.kind,d.rec,d)});
}

/* ---------- connecting this device ---------- */
let asking=false;
function gate(step,found){
  $('gate').hidden=false;$('app').hidden=true;
  const stay='<label class="tick"><input type="checkbox" id="g-stay" checked> Keep this device unlocked</label>',err='<p id="g-err" class="bad" role="alert"></p>',code=(l,id,k)=>`<label>${l}<input id="${id}" type="password" autocomplete="${k}" required></label>`;
  $('gate').innerHTML=`<form id="g-form" class="intro">`+({
   locked:()=>`<h2>Budget Tracker</h2>${code('Passcode','g-code','current-password')}${stay}${err}<div class="row"><button class="go">Open</button><button type="button" class="link bad" data-act="forget">Remove from this device</button></div>`,
   new:()=>`<h2>Connect your private storage</h2><p class="soft">Your budget is encrypted on this device, then saved in a private GitHub repository that only you can open.</p>
    <label>Private repository<input id="g-repo" placeholder="yourname/budget-data" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off" required></label>
    <label>GitHub key<input id="g-key" type="password" autocomplete="off" required></label>${err}<div class="row"><button class="go">Continue</button><button type="button" class="link" data-act="gateCode">I have a setup code</button></div>`,
   code:()=>`<h2>Use a setup code</h2><p class="soft">On the device that already works, open Settings (the gear) and press Copy setup code.</p><label>Setup code<input id="g-text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>${code('Passcode','g-code','current-password')}${stay}${err}<div class="row"><button class="go">Connect</button><button type="button" class="link" data-act="gateNew">Back</button></div>`,
   pass:()=>found==='existing'?`<h2>Enter your passcode</h2><p class="soft">This repository already holds your budget.</p>${code('Passcode','g-code','current-password')}${stay}${err}<div class="row"><button class="go">Open</button></div>`
    :`<h2>Choose a passcode</h2><p>Use at least 8 characters; a few words are best. <b>Nobody can reset it.</b> If you forget it, the saved budget cannot be opened, so write it down somewhere safe.</p>${code('Passcode','g-code','new-password')}${code('Type it again','g-again','new-password')}${stay}${err}<div class="row"><button class="go">Create my budget</button></div>`
  })[step]()+'</form>';
  $('g-form').onsubmit=e=>{e.preventDefault();if(asking)return;asking=true;const v=k=>$('g-'+k)?.value||'',b=$('g-form').querySelector('.go'),t=b.textContent;$('g-err').textContent='';b.textContent='One moment…';b.disabled=true;
   (async()=>{const s=$('g-stay')?.checked;
    if(step==='locked'){await store.unlock(v('code'),s);return start()}
    if(step==='new')return gate('pass',await store.look(v('repo'),v('key')));
    if(step==='code'){await store.useCode(v('text'),v('code'),s);return start()}
    if(found!=='existing')need(v('code')===v('again'),'The two passcodes are not the same.');
    await store.connect(v('code'),s);return start();
   })().catch(x=>{if($('g-err'))$('g-err').textContent=problem(x)}).finally(()=>{asking=false;b.textContent=t;b.disabled=false})};
}
A.gateCode=()=>gate('code');A.gateNew=()=>gate('new');
store.status().then(s=>s==='open'?start():gate(s),()=>gate('new'));
if('serviceWorker'in navigator&&isSecureContext)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
