// Works out today's cautious prices from the file GitHub Actions publishes, plus a live gold price read directly.
{
const OUNCE=31.1034768,DEDUCT={EUR:1,USD:1};
const site=/^([\w-]+)\.github\.io$/.exec(location.hostname)?.[1],page=location.pathname.split('/')[1];
const FILE=site?'https://raw.githubusercontent.com/'+site+'/'+page+'/prices/prices.json':'prices.json';
let file=null,gold=null,spare=null,checked=null,busy=null;
const json=async u=>{const r=await fetch(u,{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(r.status);return r.json()};
const good=q=>Array.isArray(q)&&q[0]>0?q:null; // [value, market time, source]
const younger=(a,b)=>!a?b:!b?a:a[1]>=b[1]?a:b;
const v=k=>good(file?.v?.[k]);
const usd=()=>{const s=spare&&good([spare.rates.EGP,new Date(spare.time_last_update_unix*1000).toISOString(),'ExchangeRate-API, once a day']),f=v('usd');return f&&Date.now()-new Date(file.at)<864e5?f:younger(f,s)};
function sources(u){
  const d=usd(),out=[];
  if(u==='G24'){const g=younger(gold,v('xau'));if(g&&d)out.push({k:'world',p:g[0]*d[0]/OUNCE,t:g[1],s:g[2]});const e=v('edBuy');if(e)out.push({k:'edahab',p:e[0],t:e[1],s:'eDahab, what shops pay'})}
  else{
    let w=u==='USD'?d:v(u.toLowerCase());
    if((!w||Date.now()-new Date(file?.at||0)>864e5)&&spare?.rates[u]&&u!=='USD')w=younger(w,good([spare.rates.EGP/spare.rates[u],new Date(spare.time_last_update_unix*1000).toISOString(),'ExchangeRate-API, once a day']));
    if(w)out.push({k:'world',p:w[0],t:w[1],s:w[2]});
    const e=v({EUR:'edEur',USD:'edUsd'}[u]);if(e)out.push({k:'edahab',p:e[0],t:e[1],s:'eDahab'});
  }
  // An answer more than four days old is not a price of today (four days covers long weekends).
  return out.filter(x=>Date.now()-new Date(x.t)<4*864e5);
}
window.prices={
  deduct:u=>DEDUCT[u]||0,
  // rule: {mode:'live'|'edahab'|'manual', deduct}. Returns the price to value things at, always the lowest unless told otherwise.
  quote(u,rule={}){
    const all=sources(u),cut=rule.deduct??DEDUCT[u]??0;if(!all.length)return null;
    const ps=all.map(x=>x.p),wide=Math.max(...ps)/Math.min(...ps)>1.05;
    const pick=rule.mode==='edahab'&&all.find(x=>x.k==='edahab')||all.reduce((a,b)=>b.p<a.p?b:a);
    return{price:pick.p-cut,raw:pick.p,cut,source:pick.s,time:pick.t,all,wide};
  },
  // What buying one unit costs: the highest price known, because shops and banks sell above the price they pay.
  buy(u){const s=u==='G24'&&v('edSell'),all=sources(u);return all.length?Math.max(...all.map(x=>x.p),s?s[0]:0):null},
  trend:()=>file?.trend||null,
  status:()=>({checked,published:file?.at||null}),
  refresh:()=>busy||=(async()=>{
    const[f,g]=await Promise.allSettled([json(FILE),json('https://api.gold-api.com/price/XAU')]);
    if(f.status==='fulfilled'&&f.value?.v)file=f.value;
    if(g.status==='fulfilled'&&g.value.price>0)gold=[g.value.price,g.value.updatedAt,'World gold price, live'];
    if(!file||Date.now()-new Date(file.at)>864e5)await json('https://open.er-api.com/v6/latest/USD').then(j=>{if(j.rates?.EGP)spare=j},()=>{});
    if(f.status==='fulfilled'||g.status==='fulfilled'||spare)checked=new Date().toISOString();
    dispatchEvent(new CustomEvent('prices'));
  })().finally(()=>busy=null)
};
setInterval(()=>{if(!document.hidden)prices.refresh()},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)prices.refresh()});
}
