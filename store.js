// Encrypted storage in a private GitHub repository. GitHub only ever receives scrambled files.
{
const API='https://api.github.com',te=new TextEncoder(),td=new TextDecoder();
const docs={},shas={},old={},subs=[];
let repo='',token='',key=null,keyfile=null,expires=null,chain=Promise.resolve(),timer=null;
const fail=(code,msg)=>Object.assign(Error(msg),{code});
const tell=(name,detail)=>dispatchEvent(new CustomEvent(name,{detail}));

/* ---------- this device: a small key-value store that can hold a locked CryptoKey ---------- */
const idb=new Promise((ok,no)=>{const r=indexedDB.open('budget-tracker',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const kv=async(mode,f)=>{const d=await idb;return new Promise((ok,no)=>{const t=d.transaction('kv',mode),q=f(t.objectStore('kv'));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)})};
const mem={get:k=>kv('readonly',s=>s.get(k)),set:(k,v)=>kv('readwrite',s=>s.put(v,k)),del:k=>kv('readwrite',s=>s.delete(k)),clear:()=>kv('readwrite',s=>s.clear())};

/* ---------- encryption ---------- */
const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)};
const unb64=s=>Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0));
const pipe=async(u,T,k)=>new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new T(k))).arrayBuffer());
const aes=(raw,uses=['encrypt','decrypt'])=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,uses);
async function seal(k,bytes,label){
  const iv=crypto.getRandomValues(new Uint8Array(12)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(label)},k,bytes));
  const out=new Uint8Array(12+c.length);out.set(iv);out.set(c,12);return out;
}
const open=async(k,b,label)=>new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(0,12),additionalData:te.encode(label)},k,b.subarray(12)));
const lockWith=async(code,salt,iter)=>crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:iter},await crypto.subtle.importKey('raw',te.encode(code.normalize('NFC')),'PBKDF2',false,['deriveKey']),{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
async function makeKeyfile(code){
  const raw=crypto.getRandomValues(new Uint8Array(32)),salt=crypto.getRandomValues(new Uint8Array(16)),iter=600000;
  return{v:1,iter,salt:b64(salt),key:b64(await seal(await lockWith(code,salt,iter),raw,'budget1/key'))};
}
async function unlockKey(kf,code){
  if(kf?.v!==1||!(kf.iter>=100000&&kf.iter<=5000000))throw fail('format','The lock file is damaged or from a newer version.');
  let raw;try{raw=await open(await lockWith(code,unb64(kf.salt),kf.iter),unb64(kf.key),'budget1/key')}catch{throw fail('passcode','Wrong passcode.')}
  return aes(raw);
}
const pack=async(col,recs)=>seal(key,await pipe(te.encode(JSON.stringify(recs)),CompressionStream,'gzip'),'budget1/'+col);
const unpack=async(col,b)=>JSON.parse(td.decode(await pipe(await open(key,b,'budget1/'+col),DecompressionStream,'gzip')));

/* ---------- GitHub ---------- */
async function gh(method,path,body){
  let r;
  try{r=await fetch(API+path,{method,cache:'no-store',signal:AbortSignal.timeout(20000),headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28'},body:body&&JSON.stringify(body)})}
  catch{throw fail('offline','GitHub is not answering. Check your internet connection, then try again.')}
  const ex=/^(\d{4}-\d\d-\d\d)/.exec(r.headers.get('github-authentication-token-expiration')||'');if(ex)expires=ex[1];
  if(r.ok)return r.json();
  if(r.status===401)throw fail('key','Your GitHub key was not accepted. It may have expired.');
  if(r.status===404)throw fail('missing','GitHub could not find that repository, or the key does not cover it.');
  if(r.status===409||r.status===422)throw fail('conflict','Another device saved at the same moment. Try again.');
  if(r.status===403||r.status===429)throw fail('denied',r.headers.get('x-ratelimit-remaining')==='0'?'GitHub asks for a pause. Try again in a few minutes.':'The key is not allowed to do that. It needs “Contents: Read and write”.');
  throw fail('server','GitHub had a problem ('+r.status+'). Try again.');
}
const at=p=>'/repos/'+repo+'/'+p;
async function checkRepo(){
  const r=await gh('GET','/repos/'+repo);
  if(r.private!==true)throw fail('public','That repository is public. Make it private before saving your budget in it.');
  return r;
}
async function listing(){
  try{return(await gh('GET',at('contents/data'))).filter(f=>f.type==='file')}
  catch(e){if(e.code!=='missing')throw e;await checkRepo();return[]} // a new repository has no data folder yet
}
const blob=async sha=>unb64((await gh('GET',at('git/blobs/'+sha))).content);
const put=(name,bytes,sha)=>gh('PUT',at('contents/data/'+name),{message:'Update '+name.split('.')[0],content:b64(bytes),...(sha?{sha}:{})});

const list=c=>Object.entries(docs[c]||{}).map(([id,b])=>({...b,_id:id}));
const notify=cols=>subs.forEach(f=>f(cols));
async function pullNow(){
  const files=await listing(),hit=[],have=new Set(files.map(f=>f.name));
  // Files never disappear in normal use, so a missing one is an alarm and not an empty budget.
  if(Object.keys(shas).some(c=>!have.has(c+'.bin')&&!old[c]?.fresh))throw fail('lost','Some saved files are missing on GitHub. Nothing on this device was changed.');
  await Promise.all(files.map(async f=>{
    const c=/^(\w+)\.bin$/.exec(f.name)?.[1];
    if(!c)return;
    if(f.sha===shas[c]){if(old[c])old[c].fresh=false;return}
    if(old[c]?.has(f.sha))return; // GitHub can answer with the version before our own last save
    const b=await blob(f.sha);let recs;
    try{recs=await unpack(c,b)}catch{throw fail('damaged','The file “'+c+'” could not be read. Restore an earlier version of it on GitHub.')}
    (old[c]||=new Set).add(shas[c]);docs[c]=recs;shas[c]=f.sha;hit.push(c);
    mem.set('f-'+c,{sha:f.sha,b}).catch(()=>{});
  }));
  tell('store-state',{ok:true,expires});
  if(hit.length)notify(hit);
}
const queue=f=>{const p=chain.then(f);chain=p.catch(()=>{});return p};
const pull=()=>queue(()=>pullNow()).catch(e=>{tell('store-state',{ok:false,error:e});throw e});

// Applies `change` to the newest copy of one collection and saves it. If another device was faster, it starts again from their version.
const write=(col,change)=>queue(async()=>{
  for(let n=0;;n++){
    const recs=structuredClone(docs[col]||{});
    if(change(recs)===false)return false;
    const bytes=await pack(col,recs);
    try{
      const j=await put(col+'.bin',bytes,shas[col]);
      (old[col]||=new Set).add(shas[col]);old[col].fresh=!shas[col]; // a file made just now may not be listed yet
      docs[col]=recs;shas[col]=j.content.sha;mem.set('f-'+col,{sha:j.content.sha,b:bytes}).catch(()=>{});
      tell('store-state',{ok:true,expires});notify([col]);return true;
    }catch(e){
      if(e.code!=='conflict'||n>5){if(e.code!=='conflict')tell('store-state',{ok:false,error:e});throw e}
      await new Promise(r=>setTimeout(r,250*2**n));await pullNow();
    }
  }
});

/* ---------- opening ---------- */
const tidyRepo=s=>{const m=/^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(s.trim());if(!m)throw fail('repo','Write the repository as yourname/budget-data.');return m[1]+'/'+m[2]};
async function keep(stay){
  await mem.set('device',{repo,keyfile,token:await seal(key,te.encode(token),'budget1/token')});
  if(stay)await mem.set('key',key);else await mem.del('key');
}
async function loadCached(){
  const names=await kv('readonly',s=>s.getAllKeys());
  await Promise.all(names.filter(n=>String(n).startsWith('f-')).map(async n=>{const c=n.slice(2),f=await mem.get(n);try{docs[c]=await unpack(c,f.b);shas[c]=f.sha}catch{await mem.del(n)}}));
}
async function begin(){
  await loadCached();notify(Object.keys(docs));
  if(!timer){timer=setInterval(()=>{if(!document.hidden)pull().catch(()=>{})},30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)pull().catch(()=>{})});addEventListener('online',()=>pull().catch(()=>{}))}
}
const good=c=>{if(c.length<8)throw fail('short','Use at least 8 characters for the passcode.')};
window.store={
  list,pull,write,on:f=>subs.push(f),
  info:()=>({repo,expires}),
  // 'open' if this device stays unlocked, 'locked' if it only needs the passcode, 'new' if it was never connected
  async status(){
    const d=await mem.get('device');if(!d)return'new';
    repo=d.repo;keyfile=d.keyfile;const k=await mem.get('key');if(!k)return'locked';
    key=k;token=td.decode(await open(key,d.token,'budget1/token'));await begin();return'open';
  },
  async unlock(code,stay){
    const d=await mem.get('device');key=await unlockKey(d.keyfile,code);repo=d.repo;keyfile=d.keyfile;
    token=td.decode(await open(key,d.token,'budget1/token'));await keep(stay);await begin();
  },
  // Looks at the repository first, so the page can say whether the passcode is new or already chosen.
  async look(r,t){
    repo=tidyRepo(r);token=t.trim();if(!token)throw fail('key','Paste your GitHub key.');
    const info=await checkRepo();if(info.permissions&&!info.permissions.push)throw fail('denied','The key can only read. It needs “Contents: Read and write”.');
    const files=await listing(),k=files.find(f=>f.name==='key.json');
    if(!k&&files.length)throw fail('lost','This repository has budget files but no lock file. Restore “data/key.json” on GitHub first.');
    keyfile=k?JSON.parse(td.decode(await blob(k.sha))):null;return keyfile?'existing':'empty';
  },
  async connect(code,stay){
    if(!keyfile){good(code);const kf=await makeKeyfile(code);await put('key.json',te.encode(JSON.stringify(kf)));keyfile=kf}
    key=await unlockKey(keyfile,code);await mem.clear();await keep(stay);await begin();
  },
  async code(){const d=await mem.get('device');return'BT1.'+b64(te.encode(JSON.stringify({r:d.repo,k:d.keyfile,t:b64(d.token)})))},
  async useCode(text,code,stay){
    let j;try{j=JSON.parse(td.decode(unb64(/^BT1\.([\w+/=\s]+)$/.exec(text.trim())[1])))}catch{throw fail('code','That setup code is not complete. Copy it again.')}
    key=await unlockKey(j.k,code);repo=tidyRepo(j.r);keyfile=j.k;token=td.decode(await open(key,unb64(j.t),'budget1/token'));
    await checkRepo();await mem.clear();await keep(stay);await begin();
  },
  async newToken(t){const was=token;token=t.trim();try{await checkRepo();await gh('GET',at('contents/data'))}catch(e){token=was;throw e}await keep(!!(await mem.get('key')));await pull()},
  // One unfinished form, encrypted like the budget and only on this device. draft(x) keeps it, draft(null) forgets it, draft() reads it.
  async draft(x){
    if(x===null)return mem.del('draft');
    if(x)return mem.set('draft',await seal(key,te.encode(JSON.stringify(x)),'budget1/draft'));
    const b=await mem.get('draft');return b?JSON.parse(td.decode(await open(key,b,'budget1/draft'))):null;
  },
  async lock(){await mem.del('key');location.reload()},
  async forget(){await mem.clear();location.reload()}
};
}
