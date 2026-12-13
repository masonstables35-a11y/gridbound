// GRIDBOUND server: no dependencies. Run: node server.js  (then open http://localhost:3000)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000, DIR=process.env.DATA_DIR||process.env.RAILWAY_VOLUME_MOUNT_PATH||__dirname, FILE=path.join(DIR,'gridbound-data.json');
try{fs.mkdirSync(path.join(DIR,'thumbs'),{recursive:true})}catch(e){}
if(DIR===__dirname&&process.env.RAILWAY_ENVIRONMENT_NAME)console.warn('WARNING: no volume attached. Accounts and games will be erased on every deploy. Add a Railway volume (see README) to keep them.');
else console.log('Saving data to '+FILE);
let db={users:{},sessions:{},games:[],chats:{}};
try{db=Object.assign(db,JSON.parse(fs.readFileSync(FILE,'utf8')))}catch(e){}
let t=null;const save=()=>{clearTimeout(t);t=setTimeout(()=>{try{fs.writeFileSync(FILE+'.tmp',JSON.stringify(db));fs.renameSync(FILE+'.tmp',FILE)}catch(e){console.error('save failed',e)}},300)};
const STATIC={'/':'index.html','/index.html':'index.html','/style.css':'style.css','/app.js':'app.js','/workshop.js':'workshop.js','/workshop.css':'workshop.css','/logo.png':'logo.png'};
const MIME={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',png:'image/png'};
const hits=new Map();
function limited(ip,key,max,ms){const k=ip+key,n=Date.now(),a=(hits.get(k)||[]).filter(x=>n-x<ms);a.push(n);hits.set(k,a);return a.length>max}
const hashPw=(p,s)=>crypto.scryptSync(p,s,64).toString('hex');
const send=(res,c,o,h={})=>{res.writeHead(c,Object.assign({'Content-Type':'application/json','X-Content-Type-Options':'nosniff'},h));res.end(JSON.stringify(o))};
const fail=(res,c,m)=>send(res,c,{error:m});
const cookie=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(s=>s.trim().split('=')).filter(x=>x[0]));
const me=req=>{const l=db.sessions[cookie(req).gb];return l&&db.users[l]?db.users[l]:null};
const pub=g=>({id:g.id,name:g.name,by:g.by,genre:g.genre,desc:g.desc,plays:g.plays,playable:!!(g.code||g.world),kind:g.world?'workshop':'html',thumb:!!g.thumb,tv:g.thumbAt||0});
const ckey=(a,b)=>[a.toLowerCase(),b.toLowerCase()].sort().join('|');
const mutual=(u,n)=>{const o=db.users[n.toLowerCase()];return !!o&&u.friends.includes(o.name)&&o.friends.includes(u.name)};
function body(req){return new Promise((ok,no)=>{let d='',n=0;req.on('data',c=>{n+=c.length;if(n>600000){no(new Error('too big'));req.destroy()}else d+=c});req.on('end',()=>{try{ok(d?JSON.parse(d):{})}catch(e){no(e)}});req.on('error',no)})}

const WMATS=['Plastic','Metal','Matte','Neon'],WTYPES=['block','sphere','cylinder','wedge'];
const n3=(a,d,lo,hi)=>Array.isArray(a)&&a.length===3?a.map(v=>{v=+v;return isFinite(v)?Math.min(hi,Math.max(lo,v)):d}):[d,d,d];
const thumbPath=id=>path.join(DIR,'thumbs',id+'.jpg');
function thumbBuf(s){ // accepts a JPEG data URL (the browser always converts uploads to a small JPEG)
 if(typeof s!=='string'||s.length>150000)return null;
 const m=s.match(/^data:image\/jpeg;base64,([A-Za-z0-9+\/=]+)$/);if(!m)return null;
 const b=Buffer.from(m[1],'base64');
 return b.length>100&&b.length<110000&&b[0]===0xFF&&b[1]===0xD8&&b[2]===0xFF?b:null;
}
function cleanWorld(w){
 if(!w||!Array.isArray(w.parts))return null;
 const parts=w.parts.slice(0,1000).map((p,i)=>({id:'p'+(i+1),name:String(p&&p.name||'Part').slice(0,40),type:WTYPES.includes(p&&p.type)?p.type:'block',
  pos:n3(p.pos,0,-5000,5000),size:n3(p.size,4,.1,2048),rot:n3(p.rot,0,-720,720),
  color:/^#[0-9a-f]{6}$/i.test(p.color)?p.color:'#a3a2a5',mat:WMATS.includes(p.mat)?p.mat:'Plastic',
  alpha:Math.min(1,Math.max(0,+p.alpha||0)),anchored:!!p.anchored,collide:p.collide!==false,spawn:!!p.spawn,group:String(p.group||'').slice(0,12)}));
 const out={v:1,parts};return JSON.stringify(out).length>250000?null:out;
}

async function api(req,res,p,url){
 const ip=req.headers['x-forwarded-for']?.split(',')[0].trim()||req.socket.remoteAddress, M=req.method, u=me(req);
 let b={};if(M==='POST'||M==='DELETE')try{b=await body(req)}catch(e){return fail(res,400,'Bad request.')}
 if(p==='me')return send(res,200,{user:u?{name:u.name}:null});
 if(p==='signup'&&M==='POST'){
  if(limited(ip,'su',5,3600000))return fail(res,429,'Too many sign-ups. Try again later.');
  const n=String(b.name||'').trim(),pw=String(b.password||''),yr=+b.born;
  if(!/^[A-Za-z0-9_]{3,20}$/.test(n))return fail(res,400,'Username must be 3-20 letters, numbers or underscores.');
  if(db.users[n.toLowerCase()])return fail(res,400,'That username is taken. Choose another.');
  if(!/^\S+@\S+\.\S+$/.test(b.email||''))return fail(res,400,'Enter a valid email address.');
  if(pw.length<8)return fail(res,400,'Password needs at least 8 characters.');
  if(!(yr>1900&&yr<=new Date().getFullYear()))return fail(res,400,'Enter a valid four-digit birth year.');
  if(new Date().getFullYear()-yr<13)return fail(res,400,'You must be at least 13 to sign up.');
  const salt=crypto.randomBytes(16).toString('hex');
  db.users[n.toLowerCase()]={name:n,email:b.email,salt,pw:hashPw(pw,salt),born:yr,friends:[],created:Date.now()};
  return startSession(req,res,n);
 }
 if(p==='login'&&M==='POST'){
  if(limited(ip,'li',10,600000))return fail(res,429,'Too many attempts. Try again in a few minutes.');
  const a=db.users[String(b.name||'').trim().toLowerCase()];
  if(!a||!crypto.timingSafeEqual(Buffer.from(hashPw(String(b.password||''),a.salt)),Buffer.from(a.pw)))return fail(res,401,'Username or password is incorrect.');
  return startSession(req,res,a.name);
 }
 if(p==='logout'&&M==='POST'){delete db.sessions[cookie(req).gb];save();return send(res,200,{ok:1},{'Set-Cookie':'gb=; Path=/; Max-Age=0'})}

 if(p==='games'&&M==='GET'){
  const q=(url.searchParams.get('q')||'').toLowerCase(),by=url.searchParams.get('by');
  let l=db.games.filter(g=>!by||g.by===by).filter(g=>(g.name+g.genre+g.by).toLowerCase().includes(q));
  l=url.searchParams.get('sort')==='popular'?l.slice().sort((a,c)=>c.plays-a.plays):l.slice().reverse();
  return send(res,200,{games:l.slice(0,60).map(pub)});
 }
 if(p==='games'&&M==='POST'){
  if(!u)return fail(res,401,'Log in first.');
  if(limited(ip,'gm',10,3600000))return fail(res,429,'You are publishing too fast. Try again later.');
  const name=String(b.name||'').trim().slice(0,30),world=b.world?cleanWorld(b.world):null,code=world?'':String(b.code||'');
  if(b.world&&!world)return fail(res,400,'That Workshop game is invalid or too large (250 KB max).');
  if(!name)return fail(res,400,'Give your game a name.');
  if(code.length>200000)return fail(res,400,'Game code is too large (200 KB max).');
  let tb=null;if(b.thumb){tb=thumbBuf(b.thumb);if(!tb)return fail(res,400,'That thumbnail image is not valid.')}
  const g={id:crypto.randomBytes(6).toString('hex'),name,by:u.name,genre:String(b.genre||'Adventure').slice(0,20),desc:String(b.desc||'').trim().slice(0,140)||'No description yet.',plays:0,code,world,reports:0,created:Date.now()};
  if(tb){try{fs.writeFileSync(thumbPath(g.id),tb);g.thumb=true;g.thumbAt=Date.now()}catch(e){console.error('thumb save failed',e)}}
  db.games.push(g);save();return send(res,200,{game:pub(g)});
 }
 let m=p.match(/^games\/(\w+)(?:\/(play|report|servers|ping|leaderboard|thumb))?$/);
 if(m){
  const g=db.games.find(x=>x.id===m[1]);if(!g)return fail(res,404,'That game does not exist.');
 if(m[2]==='thumb'&&M==='GET'){
   if(!g.thumb)return fail(res,404,'No thumbnail.');
   return fs.readFile(thumbPath(g.id),(e,d)=>{if(e){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});res.end(d)});
  }
  if(m[2]==='thumb'&&M==='POST'){
   if(!u||u.name!==g.by)return fail(res,403,'Only the creator can change the thumbnail.');
   const tb=thumbBuf(b.thumb);if(!tb)return fail(res,400,'That thumbnail image is not valid.');
   try{fs.writeFileSync(thumbPath(g.id),tb)}catch(e){return fail(res,500,'Could not save the thumbnail.')}
   g.thumb=true;g.thumbAt=Date.now();save();return send(res,200,{ok:1});
  }
  if(m[2]==='leaderboard'&&M==='GET'){
   const l=Object.values(g.board||{}).sort((a,c)=>c.secs-a.secs).slice(0,10).map(x=>({name:x.name,secs:Math.round(x.secs)}));
   return send(res,200,{board:l});
  }
  if(m[2]==='ping'&&M==='POST'){ // time played: counted by the server from the gaps between pings, so it can't be faked
   if(!u)return fail(res,401,'Log in to be on the leaderboard.');
   if(limited(u.name,'ping'+g.id,6,60000))return fail(res,429,'Slow down.');
   g.board=g.board||{};const k=u.name.toLowerCase(),e=g.board[k]||(g.board[k]={name:u.name,secs:0,last:0}),n=Date.now();
   const gap=e.last?(n-e.last)/1000:0;if(gap>=5)e.secs+=Math.min(gap,35);e.last=n;save();
   return send(res,200,{ok:1});
  }
  if(m[2]==='servers'){
   if(M==='GET')return send(res,200,{servers:[...rooms.values()].filter(r=>r.gameId===g.id).map(r=>({id:r.id,host:r.host,players:r.clients.size,max:r.max,names:[...r.clients].map(c=>c.name)}))});
   if(M==='POST'){
    if(!u)return fail(res,401,'Log in to start a server.');
    if(!(g.code||g.world))return fail(res,400,'This game has no playable content yet.');
    if([...rooms.values()].filter(r=>r.host===u.name).length>=2)return fail(res,400,'You already have 2 servers running.');
    if(rooms.size>=500)return fail(res,503,'Too many servers are running. Try again soon.');
    const r={id:crypto.randomBytes(5).toString('hex'),gameId:g.id,host:u.name,max:8,clients:new Set(),empty:Date.now()};
    rooms.set(r.id,r);return send(res,200,{id:r.id});
   }
  }
  if(!m[2]&&M==='GET')return send(res,200,{game:Object.assign(pub(g),{code:g.code,world:g.world,mine:!!u&&u.name===g.by})});
  if(m[2]==='play'&&M==='POST'){g.plays++;save();return send(res,200,{plays:g.plays})}
  if(m[2]==='report'&&M==='POST'){if(!u)return fail(res,401,'Log in to report a game.');g.reports++;save();return send(res,200,{ok:1})}
  if(!m[2]&&M==='DELETE'){if(!u||u.name!==g.by)return fail(res,403,'You can only delete your own games.');db.games=db.games.filter(x=>x!==g);fs.unlink(thumbPath(g.id),()=>{});save();return send(res,200,{ok:1})}
 }
 if(p.startsWith('friends')||p.startsWith('chat')){
  if(!u)return fail(res,401,'Log in first.');
  if(p==='friends'&&M==='GET')return send(res,200,{friends:u.friends.map(n=>({name:n,mutual:mutual(u,n)}))});
  if(p==='friends'&&M==='POST'){
   const o=db.users[String(b.name||'').trim().toLowerCase()];
   if(!o)return fail(res,404,'No user with that username.');
   if(o===u)return fail(res,400,'You cannot add yourself.');
   if(u.friends.includes(o.name))return fail(res,400,'Already in your friends list.');
   u.friends.push(o.name);save();return send(res,200,{ok:1});
  }
  m=p.match(/^friends\/(\w+)$/);
  if(m&&M==='DELETE'){u.friends=u.friends.filter(n=>n.toLowerCase()!==m[1].toLowerCase());save();return send(res,200,{ok:1})}
  m=p.match(/^chat\/(\w+)$/);
  if(m){
   if(!mutual(u,m[1]))return fail(res,403,'You can chat once you have both added each other.');
   const k=ckey(u.name,m[1]),l=db.chats[k]=db.chats[k]||[];
   if(M==='GET')return send(res,200,{messages:l.slice(-50)});
   if(M==='POST'){const t=String(b.text||'').trim().slice(0,200);if(!t)return fail(res,400,'Empty message.');
    if(limited(ip,'ch',30,60000))return fail(res,429,'Slow down.');
    l.push({from:u.name,text:t,at:Date.now()});if(l.length>200)l.shift();save();return send(res,200,{ok:1})}
  }
 }
 return fail(res,404,'Not found.');
}
function startSession(req,res,name){
 const tok=crypto.randomBytes(24).toString('hex');db.sessions[tok]=name.toLowerCase();save();
 const sec=(req.headers['x-forwarded-proto']==='https')?'; Secure':'';
 send(res,200,{user:{name}},{'Set-Cookie':`gb=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${sec}`});
}

// ---- Multiplayer: rooms + a small built-in WebSocket implementation (no packages needed) ----
const rooms=new Map(); // id -> {id,gameId,host,max,clients:Set,empty}
const GUID='258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
function wsFrame(str){const p=Buffer.from(str),n=p.length;let h;if(n<126)h=Buffer.from([0x81,n]);else{h=Buffer.alloc(4);h[0]=0x81;h[1]=126;h.writeUInt16BE(n,2)}return Buffer.concat([h,p])}
const wsSend=(c,o)=>{try{c.socket.write(wsFrame(JSON.stringify(o)))}catch(e){}};
const wsClose=c=>{try{c.socket.write(Buffer.from([0x88,0]));c.socket.end()}catch(e){}};
function wsParse(c,room){
 for(;;){
  const b=c.buf;if(b.length<2)return;
  const op=b[0]&15,masked=b[1]&128;let len=b[1]&127,off=2;
  if(!masked||len===127){wsClose(c);return}
  if(len===126){if(b.length<4)return;len=b.readUInt16BE(2);off=4}
  if(len>4096){wsClose(c);return}
  if(b.length<off+4+len)return;
  const mask=b.subarray(off,off+4),pl=Buffer.from(b.subarray(off+4,off+4+len));
  for(let i=0;i<len;i++)pl[i]^=mask[i&3];
  c.buf=b.subarray(off+4+len);
  if(op===8){wsClose(c);return}
  if(op===9){c.socket.write(Buffer.concat([Buffer.from([0x8A,len]),pl]));continue}
  if(op!==1)continue;
  const now=Date.now();if(now-c.t>1000){c.t=now;c.n=0}if(++c.n>40)continue;
  let m;try{m=JSON.parse(pl.toString())}catch(e){continue}
  if(m.type==='send'){if(JSON.stringify(m.data===undefined?null:m.data).length>2000)continue;for(const o of room.clients)if(o!==c)wsSend(o,{type:'msg',from:c.name,data:m.data})}
  else if(m.type==='chat'){
   const t=String(m.text||'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,200);if(!t)continue;
   c.ct=(c.ct||[]).filter(x=>now-x<10000); // at most 6 messages every 10 seconds
   if(c.ct.length>=6){wsSend(c,{type:'error',error:'You are sending messages too fast.'});continue}
   c.ct.push(now);for(const o of room.clients)wsSend(o,{type:'chat',from:c.name,text:t});
  }
 }
}
setInterval(()=>{ // keep connections alive through proxies, and tidy up empty servers
 for(const r of rooms.values()){
  if(!r.clients.size&&Date.now()-r.empty>60000){rooms.delete(r.id);continue}
  for(const c of r.clients){try{c.socket.write(Buffer.from([0x89,0]))}catch(e){}}
 }
},25000);

const srv=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://x');
 if(url.pathname.startsWith('/api/'))return api(req,res,url.pathname.slice(5).replace(/\/$/,''),url).catch(e=>{console.error(e);fail(res,500,'Server error.')});
 const f=STATIC[url.pathname];
 if(!f){res.writeHead(404);return res.end('Not found')}
 fs.readFile(path.join(__dirname,f),(e,d)=>{if(e){res.writeHead(404);return res.end('Missing '+f)}res.writeHead(200,{'Content-Type':MIME[f.split('.').pop()],'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'});res.end(d)});
}).listen(PORT,()=>console.log('GRIDBOUND running on port '+PORT));

srv.on('upgrade',(req,socket)=>{
 const url=new URL(req.url,'http://x'),key=req.headers['sec-websocket-key'];
 if(url.pathname!=='/ws'||!key){socket.destroy();return}
 const u=me(req);
 if(!u){socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');socket.destroy();return}
 socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+crypto.createHash('sha1').update(key+GUID).digest('base64')+'\r\n\r\n');
 const c={socket,name:u.name,buf:Buffer.alloc(0),n:0,t:Date.now()};
 const room=rooms.get(url.searchParams.get('room'));
 if(!room){wsSend(c,{type:'error',error:'That server no longer exists.'});return wsClose(c)}
 if(room.clients.size>=room.max){wsSend(c,{type:'error',error:'That server is full.'});return wsClose(c)}
 for(const o of [...room.clients])if(o.name===u.name){room.clients.delete(o);wsSend(o,{type:'error',error:'You joined from another tab.'});wsClose(o)}
 room.clients.add(c);room.empty=0;
 wsSend(c,{type:'init',you:u.name,players:[...room.clients].map(x=>x.name)});
 for(const o of room.clients)if(o!==c)wsSend(o,{type:'join',player:u.name});
 socket.on('data',d=>{c.buf=Buffer.concat([c.buf,d]);if(c.buf.length>10000)return wsClose(c);wsParse(c,room)});
 const gone=()=>{if(room.clients.delete(c)){for(const o of room.clients)wsSend(o,{type:'leave',player:u.name});if(!room.clients.size)room.empty=Date.now()}};
 socket.on('end',()=>socket.end());socket.on('close',gone);socket.on('error',gone);
});