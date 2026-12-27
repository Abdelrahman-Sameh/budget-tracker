// Drives the real app in Edge as two separate devices against the pretend GitHub.
// Run: node web/tests/app.test.mjs PRICES.json IMPORT.json [folder for screenshots]
import{spawn}from'node:child_process';import fs from'node:fs';import os from'node:os';import path from'node:path';import{start}from'./fake_github.mjs';
const[,,pricesFile,importFile,shots]=process.argv,wait=ms=>new Promise(r=>setTimeout(r,ms));
const prof=fs.mkdtempSync(path.join(os.tmpdir(),'bt-'));
const edge=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--remote-debugging-port=0','--user-data-dir='+prof,'--no-first-run','about:blank'],{stdio:'ignore'});
const gh=await start(0,pricesFile);let bad=0,ws;
const ok=(n,c,x='')=>{if(!c)bad++;console.log(c?'ok  ':'FAIL',n,c?'':x)};
const until=async(f,n,ms=8000)=>{const e=Date.now()+ms;for(;;){let v;try{v=await f()}catch{}if(v)return v;if(Date.now()>e)throw Error('timeout: '+n);await wait(80)}};
try{
  const pf=path.join(prof,'DevToolsActivePort'),[port,p]=(await until(()=>fs.existsSync(pf)&&fs.readFileSync(pf,'utf8').includes('/')&&fs.readFileSync(pf,'utf8'),'edge')).split('\n');
  ws=new WebSocket('ws://127.0.0.1:'+port+p.trim());await new Promise(r=>ws.onopen=r);
  let n=0;const waiting={},errors=[];
  ws.onmessage=m=>{const j=JSON.parse(m.data);if(j.id){waiting[j.id]?.(j);delete waiting[j.id]}else if(j.method==='Runtime.exceptionThrown')errors.push(j.params.exceptionDetails.exception?.description||j.params.exceptionDetails.text);else if(j.method==='Log.entryAdded'&&/Content Security|Refused/.test(j.params.entry.text))errors.push(j.params.entry.text)};
  const cmd=(method,params={},sessionId)=>new Promise((r,no)=>{const id=++n;waiting[id]=j=>j.error?no(Error(method+': '+j.error.message)):r(j.result);ws.send(JSON.stringify({id,method,params,sessionId}))});
  async function device(name,w,h,mobile){
    const{browserContextId}=await cmd('Target.createBrowserContext'),{targetId}=await cmd('Target.createTarget',{url:'about:blank',browserContextId}),{sessionId:s}=await cmd('Target.attachToTarget',{targetId,flatten:true});
    const c=(m,p)=>cmd(m,p,s);await c('Runtime.enable');await c('Log.enable');await c('Page.enable');
    await c('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:mobile?2:1,mobile});if(mobile)await c('Emulation.setUserAgentOverride',{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'});
    await c('Page.navigate',{url:gh.url});
    const d={js:async e=>{const r=await c('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description);return r.result.value},
      see:(t,ms)=>until(()=>d.js(`document.body.innerText.includes(${JSON.stringify(t)})`),name+' shows '+t,ms).then(()=>true,async e=>{throw Error(e.message+'\n'+(await d.js('document.body.innerText')).slice(0,900))}),
      fill:o=>d.js(`for(const[k,v]of Object.entries(${JSON.stringify(o)})){const e=document.getElementById(k);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}`),
      click:q=>d.js(`(()=>{const e=[...document.querySelectorAll('button,a')].find(x=>x.offsetParent&&(x.matches(${JSON.stringify(/^[.#[]/.test(q)?q:'nope')})||x.textContent.trim()===${JSON.stringify(q)}));if(!e)throw Error('no button '+${JSON.stringify(q)});e.click()})()`),
      save:async()=>{await d.click('Save');await until(()=>d.js(`!document.getElementById('dlg').open`),'dialog closes').catch(async e=>{throw Error(e.message+': '+await d.js(`document.getElementById('err').textContent`))})},
      go:async v=>{await d.js(`location.hash=${JSON.stringify(v)}`);await wait(250)},reload:()=>c('Page.reload'),pull:()=>d.js('store.pull().catch(()=>{})'),
      shot:async f=>{if(!shots)return;const h2=await d.js('document.documentElement.scrollHeight');await c('Emulation.setDeviceMetricsOverride',{width:w,height:f.includes('dlg')?h:Math.min(h2,2600),deviceScaleFactor:1,mobile});await wait(250);const r=await c('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(shots,f+'.png'),Buffer.from(r.data,'base64'));await c('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:mobile?2:1,mobile})}};
    return d;
  }
  const pc=await device('PC',1280,900,false),ph=await device('iPhone',390,844,true);
  // connecting
  await pc.see('Connect your private storage');await pc.shot('1-connect');
  gh.priv=false;await pc.fill({'g-repo':'me/data','g-key':'test-key'});await pc.click('Continue');ok('refuses a public repository',await pc.see('That repository is public'));gh.priv=true;
  await pc.fill({'g-key':'wrong'});await pc.click('Continue');ok('explains a wrong key',await pc.see('key was not accepted'));
  await pc.fill({'g-key':'test-key'});await pc.click('Continue');await pc.see('Choose a passcode');
  await pc.fill({'g-code':'blue river 42','g-again':'blue river 43'});await pc.click('Create my budget');ok('catches a mistyped passcode',await pc.see('not the same'));
  await pc.fill({'g-again':'blue river 42'});await pc.click('Create my budget');await pc.see('Add what you own');await pc.see('Synced');
  // import
  const imp=fs.readFileSync(importFile,'utf8');
  await pc.js(`(()=>{const i=document.querySelector('.pick'),d=new DataTransfer();d.items.add(new File([${JSON.stringify(imp)}],'x.json'));i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await pc.see('records imported');await pc.see('Net worth');
  const P=JSON.parse(fs.readFileSync(pricesFile)).v,num=s=>Number(s.replace(/[^\d.-]/g,''));
  const total=d=>d.js(`document.querySelector('.worth').textContent`).then(num);
  await wait(1200);
  const q=await pc.js(`({g:prices.quote('G24').price,e:prices.quote('EUR').price,all:prices.quote('G24').all.map(x=>x.p),b:prices.buy('G24')})`);
  ok('gold uses the lowest source',q.g===Math.min(...q.all)&&q.all.length===2,JSON.stringify(q));
  const E=await pc.js(`({all:prices.quote('EUR').all,b:prices.buy('EUR')})`);
  ok('euro is the lowest of the live world rate and the banks, minus 1',E.all.length===2&&E.all[0].s==='World rate, live'&&E.all[1].p===P.bankEur[0]&&Math.abs(q.e-(Math.min(...E.all.map(x=>x.p))-1))<1e-9,JSON.stringify([q.e,E]));
  ok('buying a euro costs what banks charge or more',E.b>=P.bankSellEur[0],E.b);
  const R=JSON.parse(imp).records,held={EGP:0,EUR:0,G24:0};for(const[k,v]of Object.entries(R))if(k.startsWith('tx'))for(const t of v)held[R.accounts.find(x=>x._id===t.acct).unit]+=t.amount; // the import file must hold opening entries only
  const want=held.G24*q.g+held.EUR*q.e+held.EGP;ok('total matches the imported file',Math.abs(await total(pc)-want)<1.5,[await total(pc),want]);console.log('     total',Math.round(want));
  const eg=held.G24*P.edBuy[0]+held.EUR*P.bankEur[0]+held.EGP;ok('Egyptian value is right',Math.abs(await pc.js(`document.querySelector('.egypt b').textContent`).then(num)-eg)<1.5,eg);console.log('     at Egyptian prices',Math.round(eg));
  ok('dollar is shown but not counted',await(async()=>{await pc.go('accounts');return pc.see('US dollar (USD)')})());
  // encrypted at GitHub
  const raw=Object.values(gh.blobs).map(b=>b.toString('latin1')).join('');
  ok('GitHub sees only scrambled data',![...R.accounts.map(x=>x.name),String(held.EGP),'amount','test-key','blue river'].some(x=>raw.includes(x))&&gh.puts.every(x=>/^Update \w+$/.test(x[1])),JSON.stringify(gh.puts));
  // second device by setup code
  const code=await pc.js('store.code()');ok('setup code hides the key',!Buffer.from(code.slice(4),'base64').toString().includes('test-key'));
  await ph.see('Connect your private storage');await ph.click('I have a setup code');await ph.fill({'g-text':code,'g-code':'wrong pass 1'});await ph.click('Connect');ok('wrong passcode is refused',await ph.see('Wrong passcode'));
  await ph.fill({'g-code':'blue river 42'});await ph.click('Connect');await ph.see('Net worth');await ph.see('Synced');await wait(1200);
  ok('iPhone shows the same total',Math.abs(await total(ph)-want)<1.5,await total(ph));
  ok('no sideways scrolling on iPhone',await ph.js('document.documentElement.scrollWidth<=390'));
  // buy gold on the phone
  await ph.go('overview');await ph.click('Buy');await ph.fill({'i-amount':'50,000'});
  ok('preview of a purchase',Math.abs(num((await ph.js(`document.querySelector('#pre b').textContent`)).replace('24K',''))-50000/q.b)<0.002,await ph.js(`document.getElementById('pre').innerText`));
  await ph.fill({'i-toAmount':'7.60'});await ph.see('6,578.95');await ph.shot('2-dlg-buy');await ph.save();
  await ph.go('invest');const loss=7.6*q.g-50000;await ph.see('7.6 g 24K for 50,000 EGP');
  ok('gain is right',(await ph.js(`document.getElementById('v-invest').innerText`)).includes(Math.abs(Math.round(loss)).toLocaleString('en-US')),loss);
  await pc.pull();await pc.go('invest');ok('PC receives it',await pc.see('7.6 g 24K for 50,000 EGP'));
  // expense, trace, category total
  await pc.go('overview');await pc.click('Expense');await pc.fill({'i-amount':'750','i-payee':'Fuel station'});
  await pc.js(`(()=>{const s=document.getElementById('i-catE');s.value=[...s.options].find(o=>o.text==='Gas').value})()`);await pc.save();
  await pc.go('activity');await pc.js(`(()=>{const s=document.getElementById('f-cat');s.value=[...s.options].find(o=>o.text==='Gas').value;s.dispatchEvent(new Event('input'))})()`);ok('spending on gas is added up',await pc.see('1 entry, 750 EGP spent'));
  // both devices save at the same moment
  const both=(d,x)=>d.js(`store.write('tx'+new Date().getFullYear(),r=>{r['${x}']={type:'expense',amount:10,acct:'x-acct-8',date:'${new Date().toLocaleDateString('en-CA')}',cat:null,payee:'${x}',note:'',log:[]}})`);
  await Promise.all([both(pc,'race-a'),both(ph,'race-b')]);await pc.pull();await ph.pull();
  const has=d=>d.js(`['race-a','race-b'].every(i=>store.list('tx'+new Date().getFullYear()).some(x=>x._id===i))`);ok('saving at the same moment loses nothing',await has(pc)&&await has(ph));
  // an old answer from GitHub must not bring back old data
  const before=Object.entries(gh.files).map(([name,sha])=>({name,sha,type:'file'}));await both(pc,'newest');gh.stale=before;await pc.pull();ok('ignores an outdated answer',await pc.js(`store.list('tx'+new Date().getFullYear()).some(x=>x._id==='newest')`));
  // two devices edit different fields of one record
  await ph.pull();await pc.go('accounts');await pc.js(`document.querySelector('[data-act=edit-accounts]').click()`);
  await ph.go('accounts');await ph.js(`document.querySelector('[data-act=edit-accounts]').click()`);await ph.fill({'i-note':'home safe'});await ph.save();
  await pc.pull();await pc.fill({'i-name':'My gold'});await pc.save();
  const acc=await pc.js(`store.list('accounts').find(x=>x.name==='My gold')`);ok('edits of different fields both survive',acc?.note==='home safe',JSON.stringify(acc));
  // offline
  gh.down=true;const had=await pc.js(`store.list('accounts').length`);await pc.go('overview');await pc.click('Income');await pc.fill({'i-amount':'99'});await pc.click('Save');
  ok('offline save says so and keeps the form',await pc.see('GitHub is not answering')&&await pc.js(`document.getElementById('dlg').open`));await pc.shot('3-dlg-offline');
  gh.down=false;await pc.save();ok('and works when back online',await pc.js(`store.list('tx'+new Date().getFullYear()).filter(x=>x.amount===99).length===1`));
  // missing files are an alarm, not an empty budget
  const keepFiles={...gh.files};delete gh.files['accounts.bin'];await pc.pull();ok('a missing file raises an alarm',await pc.see('files are missing')&&await pc.js(`store.list('accounts').length`)===had);gh.files=keepFiles;await pc.pull();
  // expired key
  gh.token='new-key';await pc.pull();ok('explains an expired key',await pc.see('may have expired'));await pc.go('accounts');await pc.click('Replace GitHub key');await pc.fill({'i-key':'new-key'});await pc.save();ok('accepts a new key',await pc.see('New key saved'));gh.token='test-key';await pc.js(`store.newToken('test-key')`);
  // plan
  await pc.go('plan');await pc.js(`document.querySelector('[data-act=moves]').click()`);await pc.fill({'i-acct':'x-acct-7','i-to':'x-acct-8','i-amount':'1000','i-want':'10'});await pc.save();ok('planned move says the price is reached',await pc.see('Your price of 10 EGP is reached'));
  await pc.js(`document.querySelector('[data-act=shares]').click()`);await pc.fill({'i-gold':'50','i-fx':'20','i-cash':'20'});await pc.click('Save');ok('shares must add up to 100',await pc.see('must add up to 100'));await pc.fill({'i-cash':'30'});await pc.save();ok('shows what is short',await pc.see('closes the gap'));
  await pc.click('Do it');await pc.fill({'i-toAmount':'56500'});await pc.save();ok('doing a move marks it done',await pc.see('Done on'));
  // undo
  await pc.go('trace');const t0=await pc.js(`store.list('plan')[0].log.length`);await pc.js(`[...document.querySelectorAll('#trace li')].find(l=>l.innerText.includes('division of money')).querySelector('[data-act=undo]').click()`);await pc.see('Undone');ok('undo is recorded too',await pc.js(`store.list('plan')[0].log.length`)===t0+1);
  // reload, lock
  await pc.reload();await pc.see('Net worth').catch(()=>{});await pc.go('overview');ok('reopens without asking again',await pc.see('Net worth'));
  await pc.go('accounts');await pc.click('Lock now');await pc.see('Keep this device unlocked');ok('locking hides everything',!(await pc.js('document.body.innerText')).includes('EGP'));
  await pc.fill({'g-code':'blue river 42'});await pc.click('Open');await pc.see('Synced');
  if(shots){for(const v of['overview','invest','plan','accounts','activity','trace']){await pc.go(v);await wait(300);await pc.shot('pc-'+v);if(v!=='activity'){await ph.pull();await ph.go(v);await wait(300);await ph.shot('ph-'+v)}}}
  ok('no page errors',!errors.length,errors.join('\n'));
}catch(e){bad++;console.log('FAIL',e.message)}
finally{gh.close();try{ws?.send(JSON.stringify({id:1e6,method:'Browser.close'}))}catch{}await wait(700);edge.kill();await wait(300);try{fs.rmSync(prof,{recursive:true,force:true,maxRetries:5,retryDelay:200})}catch{}}
console.log(bad?bad+' FAILED':'ALL OK');process.exit(bad?1:0);
