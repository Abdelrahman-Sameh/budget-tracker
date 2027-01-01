// Starts Edge and a pretend GitHub, and gives each test its own separate devices.
import fs from'node:fs';import path from'node:path';import{openEdge}from'./edge.mjs';import{start}from'./fake_github.mjs';
export const wait=ms=>new Promise(r=>setTimeout(r,ms));
export async function lab(pricesFile,shots,test,bare=false,clock=0){
const edge=openEdge('bt-');
const pageErrors=[];const gh=await start(0,pricesFile);gh.bare=bare;gh.clock=clock;let bad=0,ws;
const ok=(n,c,x='')=>{if(!c)bad++;console.log(c?'ok  ':'FAIL',n,c?'':x)};
const until=async(f,n,ms=8000)=>{const e=Date.now()+ms;for(;;){let v;try{v=await f()}catch{}if(v)return v;if(Date.now()>e)throw Error('timeout: '+n);await wait(80)}};
try{
  const pf=path.join(edge.dir,'DevToolsActivePort'),[port,p]=(await until(()=>fs.existsSync(pf)&&fs.readFileSync(pf,'utf8').includes('/')&&fs.readFileSync(pf,'utf8'),'edge')).split('\n');
  ws=new WebSocket('ws://127.0.0.1:'+port+p.trim());await new Promise(r=>ws.onopen=r);
  let n=0;const waiting={},errors=pageErrors;
  ws.onmessage=m=>{const j=JSON.parse(m.data);if(j.id){waiting[j.id]?.(j);delete waiting[j.id]}else if(j.method==='Runtime.exceptionThrown')errors.push(j.params.exceptionDetails.exception?.description||j.params.exceptionDetails.text);else if(j.method==='Log.entryAdded'&&/Content Security|Refused/.test(j.params.entry.text))errors.push(j.params.entry.text)};
  const cmd=(method,params={},sessionId)=>new Promise((r,no)=>{const id=++n;waiting[id]=j=>j.error?no(Error(method+': '+j.error.message)):r(j.result);ws.send(JSON.stringify({id,method,params,sessionId}))});
  async function device(name,w,h,mobile){
    const{browserContextId}=await cmd('Target.createBrowserContext'),{targetId}=await cmd('Target.createTarget',{url:'about:blank',browserContextId}),{sessionId:s}=await cmd('Target.attachToTarget',{targetId,flatten:true});
    const c=(m,p)=>cmd(m,p,s);await c('Runtime.enable');await c('Log.enable');await c('Page.enable');
    await c('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:mobile?2:1,mobile});if(mobile)await c('Emulation.setUserAgentOverride',{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'});
    await c('Page.navigate',{url:gh.url});
    const d={raw:c,js:async e=>{const r=await c('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description);return r.result.value},
      see:(t,ms)=>until(()=>d.js(`document.body.innerText.includes(${JSON.stringify(t)})`),name+' shows '+t,ms).then(()=>true,async e=>{throw Error(e.message+'\n'+(await d.js('document.body.innerText')).slice(0,900))}),
      fill:o=>d.js(`for(const[k,v]of Object.entries(${JSON.stringify(o)})){const e=document.getElementById(k);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}`),
      click:q=>d.js(`(()=>{const e=[...document.querySelectorAll('button,a')].find(x=>x.offsetParent&&(x.matches(${JSON.stringify(/^[.#[]/.test(q)?q:'nope')})||x.textContent.trim()===${JSON.stringify(q)}));if(!e)throw Error('no button '+${JSON.stringify(q)});e.click()})()`),
      save:async()=>{await d.click('Save');await until(()=>d.js(`!document.getElementById('dlg').open`),'dialog closes').catch(async e=>{throw Error(e.message+': '+await d.js(`document.getElementById('err').textContent`))})},
      // Waits until the app has finished saving and has drawn the result, however busy the PC is.
      idle:async()=>{await wait(150);await until(()=>d.js(`document.getElementById('sync').textContent!=='Saving…'`),name+' finishes saving',15000);await d.js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')},
      go:async v=>{await d.js(`location.hash=${JSON.stringify(v)}`);await wait(250)},reload:()=>c('Page.reload'),pull:()=>d.js('store.pull().catch(()=>{})'),
      shot:async f=>{if(!shots)return;const h2=await d.js('document.documentElement.scrollHeight');await c('Emulation.setDeviceMetricsOverride',{width:w,height:f.includes('dlg')?h:Math.min(h2,2600),deviceScaleFactor:1,mobile});await wait(250);const r=await c('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(shots,f+'.png'),Buffer.from(r.data,'base64'));await c('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:mobile?2:1,mobile})}};
    return d;
  }
  await test({device,gh,ok,until,errors});
}catch(e){bad++;console.log('FAIL',e.stack.slice(0,1200),'\nPage errors:',pageErrors.join(' | '))}
finally{gh.close();try{ws?.send(JSON.stringify({id:1e6,method:'Browser.close'}))}catch{}await wait(700);edge.kill();await wait(300)}
console.log(bad?bad+' FAILED':'ALL OK');process.exit(bad?1:0);
}
