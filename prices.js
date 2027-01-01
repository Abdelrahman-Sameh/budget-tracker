// Works out today's cautious prices: world gold and currencies read directly, Egyptian prices from a small reader on Cloudflare, or from the file GitHub Actions publishes.
{
const OUNCE=31.1034768,DEDUCT={EUR:1,USD:1};
const site=/^([\w-]+)\.github\.io$/.exec(location.hostname)?.[1],page=location.pathname.split('/')[1];
const FILE=site?'https://raw.githubusercontent.com/'+site+'/'+page+'/prices/prices.json':'prices.json';
const READER='https://egypt-prices.asameh.workers.dev/'; // the newest public prices of eDahab and the banks, at most about 10 minutes old
let file=null,egypt=null,gold=null,fx=null,spare=null,checked=null,busy=null;
const json=async(u,ms=12000)=>{const r=await fetch(u,{cache:'no-store',signal:AbortSignal.timeout(ms)});if(!r.ok)throw Error(r.status);return r.json()};
const good=q=>Array.isArray(q)&&q[0]>0?q:null; // [value, market time, source]
const younger=(a,b)=>!a?b:!b?a:a[1]>=b[1]?a:b;
const v=k=>younger(good(file?.v?.[k]),good(egypt?.v?.[k]));
const collected=()=>[file?.at,egypt&&!egypt.failed?.length?egypt.at:null].filter(Boolean).sort().at(-1)||null; // when Egyptian prices last arrived in full
const direct=u=>fx&&good([fx.rates.EGP/(u==='USD'?1:fx.rates[u]),fx.date,'World rate, live']);
const usd=()=>{const l=direct('USD');if(l&&Date.now()-new Date(l[1])<864e5)return l;const s=spare&&good([spare.rates.EGP,new Date(spare.time_last_update_unix*1000).toISOString(),'ExchangeRate-API, once a day']),f=v('usd');return f&&Date.now()-new Date(file.at)<864e5?f:younger(f,s)};
// An answer more than four days old is not a price of today (four days covers long weekends).
const fresh=x=>Date.now()-new Date(x.t)<4*864e5;
function sources(u,all){
  const d=usd(),out=[];
  if(u==='G24'){const g=younger(gold,v('xau'));if(g&&d)out.push({k:'world',p:g[0]*d[0]/OUNCE,t:g[1],s:g[2],rate:d[1]});const e=v('edBuy');if(e)out.push({k:'edahab',p:e[0],t:e[1],s:'eDahab, what shops pay'})}
  else{
    let w=u==='USD'?d:younger(direct(u),v(u.toLowerCase()));
    if((!w||Date.now()-new Date(file?.at||0)>864e5)&&spare?.rates[u]&&u!=='USD')w=younger(w,good([spare.rates.EGP/spare.rates[u],new Date(spare.time_last_update_unix*1000).toISOString(),'ExchangeRate-API, once a day']));
    if(w)out.push({k:'world',p:w[0],t:w[1],s:w[2]});
    const e=v({EUR:'bankEur',USD:'bankUsd'}[u]);if(e)out.push({k:'bank',p:e[0],t:e[1],s:'What banks pay, '+e[2]});
  }
  return all?out:out.filter(fresh);
}
// How far the sources may be apart. Gold in Egypt often costs several percent more than the world price: that is the market, not a mistake.
const WIDE={G24:1.15};
// The last answers, kept on this device, so a silent source or no internet still shows its last price, with its time. They are never used as today's cautious price.
const KEPT='bt-prices';let kept={};try{kept=JSON.parse(localStorage.getItem(KEPT))||{}}catch{}
const DAY=864e5,late=(t,ms)=>!t||Date.now()-new Date(t)>ms;
// What shops and banks charge, beside what they pay.
const ASK={G24:['edSell'],EUR:['bankSellEur','edEur'],USD:['bankSellUsd','edUsd']};
window.prices={
  deduct:u=>DEDUCT[u]||0,
  // rule: {mode:'live'|'edahab'|'bank'|'manual', deduct}. Returns the price to value things at, always the lowest unless told otherwise.
  quote(u,rule={}){
    const all=sources(u),cut=rule.deduct??DEDUCT[u]??0;if(!all.length)return null;
    const ps=all.map(x=>x.p),wide=Math.max(...ps)/Math.min(...ps)>(WIDE[u]||1.05);
    const pick=['edahab','bank'].includes(rule.mode)&&all.find(x=>x.k!=='world')||all.reduce((a,b)=>b.p<a.p?b:a);
    return{price:pick.p-cut,raw:pick.p,cut,source:pick.s,time:pick.t,all,wide};
  },
  // The highest announced price, without workmanship: what buying one unit costs, and the price used for zakat. Null when nothing answered.
  top(u){const all=sources(u);return all.length?[...all,...(ASK[u]||[]).map(v).filter(Boolean).map(q=>({p:q[0],t:q[1],s:q[2]})).filter(fresh)].reduce((a,b)=>b.p>a.p?b:a):null},
  // What gold shops or banks in Egypt pay for one unit, or null when it isn't known.
  egypt:u=>sources(u).find(x=>x.k!=='world')||null,
  // The global and the Egyptian price side by side, the newest known of each. old: more than a day old.
  both(u){
    const l=sources(u,true),one=(k,x)=>{const y=kept[u]?.[k],z=!x?y:!(y?.p>0)||x.t>=y.t?x:y;return z?.p>0?{...z,old:late(z.t,DAY)||!!z.rate&&late(z.rate,2*DAY)}:null}; // world gold also needs a recent dollar rate
    return{world:one('w',l.find(x=>x.k==='world')),egypt:one('e',l.find(x=>x.k!=='world'))};
  },
  // Whether each source still answers. Egyptian prices may be up to 12 hours old, because the file from GitHub comes late.
  health:()=>[['World gold',younger(gold,v('xau'))?.[1],DAY],['World currencies',usd()?.[1],DAY],['Gold shops in Egypt (eDahab)',v('edBuy')?.[1],DAY/2],['Banks in Egypt',v('bankEur')?.[1],DAY/2]].map(([n,t,ms])=>({n,t:t||null,ok:!late(t,ms)})),
  jobPage:site?'https://github.com/'+site+'/'+page+'/actions/workflows/prices.yml':null,
  trend:()=>file?.trend||null,
  status:()=>({checked,published:collected()}),
  refresh:()=>busy||=(async()=>{
    const old=!egypt||Date.now()-new Date(egypt.at)>6e5;
    const[f,g,c,e]=await Promise.allSettled([json(FILE),json('https://api.gold-api.com/price/XAU'),json('https://api.fxratesapi.com/latest?base=USD&currencies=AED,EGP,EUR,GBP,SAR'),old?json(READER,5e3):null]);
    if(c.status==='fulfilled'&&c.value.rates?.EGP>0&&c.value.date)fx=c.value;
    if(f.status==='fulfilled'&&f.value?.v)file=f.value;
    if(e.status==='fulfilled'&&e.value?.v)egypt=e.value;
    if(g.status==='fulfilled'&&g.value.price>0)gold=[g.value.price,g.value.updatedAt,'World gold price, live'];
    if(!file||Date.now()-new Date(file.at)>864e5)await json('https://open.er-api.com/v6/latest/USD').then(j=>{if(j.rates?.EGP)spare=j},()=>{});
    if(f.status==='fulfilled'||g.status==='fulfilled'||c.status==='fulfilled'||spare)checked=new Date().toISOString();
    for(const u of['G24','EUR','USD','GBP','SAR','AED']){const{world:w,egypt:e}=prices.both(u);kept[u]={w,e}}try{localStorage.setItem(KEPT,JSON.stringify(kept))}catch{}
    dispatchEvent(new CustomEvent('prices'));
  })().finally(()=>busy=null)
};
setInterval(()=>{if(!document.hidden)prices.refresh()},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)prices.refresh()});
}
