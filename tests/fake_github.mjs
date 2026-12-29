// A pretend GitHub plus the app itself, for testing on this PC. Run: node tests/fake_github.mjs [port] [prices.json]
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
const root=path.join(import.meta.dirname,'..');
export const TOKEN='test-key';
export function start(port=0,prices){
  const s={files:{},blobs:{},priv:true,down:false,token:TOKEN,beforePut:null,puts:[],stale:null,site:null,bare:false,clock:0,egypt:null,egyptAsked:0};
  const sha=b=>crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
  const listing=()=>Object.entries(s.files).map(([n,h])=>({name:n,sha:h,type:'file'}));
  const srv=http.createServer(async(q,r)=>{
    const u=new URL(q.url,'http://x'),me='http://localhost:'+srv.address()?.port; // a late request can arrive while it closes
    const send=(c,b,t='application/json')=>{r.writeHead(c,{'Content-Type':t,'Cache-Control':'no-store'});r.end(typeof b==='string'||Buffer.isBuffer(b)?b:JSON.stringify(b))};
    if(u.pathname.startsWith('/gh/')){
      if(s.down)return q.socket.destroy();
      const p=u.pathname.slice(3);let body='';for await(const c of q)body+=c;
      if(q.headers.authorization!=='Bearer '+s.token)return send(401,{});
      if(p==='/repos/me/data')return send(200,{private:s.priv,permissions:{push:true}});
      if(!p.startsWith('/repos/me/data/'))return send(404,{});
      const rest=p.slice(15);
      if(rest==='contents/data'&&q.method==='GET'){if(s.stale){const x=s.stale;s.stale=null;return send(200,x)}return Object.keys(s.files).length?send(200,listing()):send(404,{})}
      if(rest.startsWith('git/blobs/')){const b=s.blobs[rest.slice(10)];return b?send(200,{content:b.toString('base64').replace(/.{60}/g,'$&\n')}):send(404,{})}
      if(rest.startsWith('contents/data/')&&q.method==='PUT'){
        const n=rest.slice(14),j=JSON.parse(body);if(s.beforePut){const f=s.beforePut;s.beforePut=null;await f(n)}
        if(s.files[n]&&!j.sha)return send(422,{});if(j.sha&&s.files[n]!==j.sha)return send(409,{});
        const b=Buffer.from(j.content,'base64'),h=sha(b);s.puts.push([n,j.message]);s.blobs[h]=b;s.files[n]=h;return send(200,{content:{sha:h}});
      }
      return send(404,{});
    }
    // A test can slow down, break or change the website's own files: site=path=>({wait,status,down,edit}).
    const odd=s.site?.(u.pathname)||{};if(odd.wait)await new Promise(r=>setTimeout(r,odd.wait));if(odd.down)return q.socket.destroy();if(odd.status)return send(odd.status,'broken','text/plain');
    const f=path.join(root,u.pathname==='/'?'index.html':u.pathname.slice(1));
    // World prices stand still during a test, at the values in the prices file.
    // The reader of Egyptian prices answers only when a test sets egypt.
    if(u.pathname==='/live/'){s.egyptAsked++;return s.egypt?send(200,s.egypt):send(404,{})}
    if(u.pathname.startsWith('/live/')){const v=prices&&JSON.parse(fs.readFileSync(prices)).v,now=new Date(Date.now()+s.clock).toISOString();return!v?send(404,{}):send(200,u.pathname.includes('XAU')?{price:v.xau[0],updatedAt:now}:{date:now,rates:{EGP:v.usd[0],...Object.fromEntries(['eur','gbp','sar','aed'].map(k=>[k.toUpperCase(),v.usd[0]/v[k][0]]))}})}
    // clock: the app lives this many milliseconds ahead, and its prices with it. In the page, CLOCK_MORE moves it further.
    if(s.clock&&prices&&u.pathname==='/prices.json'){const j=JSON.parse(fs.readFileSync(prices));j.at=new Date(Date.now()+s.clock).toISOString();for(const k in j.v)j.v[k][1]=j.at;return send(200,j)}
    if(u.pathname==='/prices.json')return prices?send(200,fs.readFileSync(prices)):send(404,{});
    if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory())return send(404,'no','text/plain');
    const t={'.html':'text/html','.js':'text/javascript','.json':'application/json','.png':'image/png','.woff2':'font/woff2'}[path.extname(f)]||'text/plain';
    // bare: the app's code without its outer { }, so a test can call its functions.
    let b=fs.readFileSync(f);if(s.bare&&u.pathname==='/app.js')b=Buffer.from(b.toString().trim().slice(1,-1));if(/\.(html|js)$/.test(f))b=b.toString().replaceAll('https://api.github.com',f.endsWith('.html')?me:me+'/gh').replace(/https:\/\/(api\.(gold-api|fxratesapi)\.com|egypt-prices\.asameh\.workers\.dev)/g,f.endsWith('.html')?me:me+'/live');
    if(s.clock&&u.pathname==='/theme.js')b=`{const R=Date,off=()=>${s.clock}+(window.CLOCK_MORE||0);window.Date=class extends R{constructor(...a){a.length?super(...a):super(R.now()+off())}static now(){return R.now()+off()}}}\n`+b;
    if(odd.edit)b=odd.edit(b.toString());send(200,b,t);
  });
  // Browsers refuse some port numbers up to 10080, so a random port is drawn again until it is above them.
  return new Promise(ok=>{const go=()=>srv.listen(port,'127.0.0.1',()=>!port&&srv.address().port<10081?srv.close(go):ok(Object.assign(s,{url:'http://localhost:'+srv.address().port+'/',close:()=>srv.close()})));go()});
}
if(process.argv[1]===import.meta.filename){const s=await start(+(process.argv[2]||8790),process.argv[3]);console.log(s.url,'repository me/data, key',TOKEN)}
