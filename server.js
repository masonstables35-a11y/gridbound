// GRIDBOUND server: no dependencies. Run: node server.js  (then open http://localhost:3000)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000, DIR=process.env.DATA_DIR||process.env.RAILWAY_VOLUME_MOUNT_PATH||__dirname, FILE=path.join(DIR,'gridbound-data.json');
try{fs.mkdirSync(path.join(DIR,'thumbs'),{recursive:true})}catch(e){}
if(DIR===__dirname&&process.env.RAILWAY_ENVIRONMENT_NAME)console.warn('WARNING: no volume attached. Accounts and games will be erased on every deploy. Add a Railway volume (see README) to keep them.');
else console.log('Saving data to '+FILE);
let db={users:{},sessions:{},games:[],chats:{},reports:[],bans:{},mods:[],modlog:[],news:{text:'',at:0},nextId:1};
try{db=Object.assign(db,JSON.parse(fs.readFileSync(FILE,'utf8')))}catch(e){}
let t=null;const save=()=>{clearTimeout(t);t=setTimeout(()=>{try{fs.writeFileSync(FILE+'.tmp',JSON.stringify(db));fs.renameSync(FILE+'.tmp',FILE)}catch(e){console.error('save failed',e)}},300)};
// ---- Account IDs: every account gets the next number in order (1, 2, 3 ...). Existing accounts are numbered by sign-up date. ----
(function(){
 const us=Object.values(db.users).sort((a,b)=>(a.created||0)-(b.created||0));let top=Math.max(0,db.nextId-1),changed=false;
 for(const u of us)if(u.id>top)top=u.id;
 for(const u of us)if(!u.id){u.id=++top;changed=true}
 if(db.nextId!==top+1){db.nextId=top+1;changed=true}
 if(changed)save();
})();
const STATIC={'/':'index.html','/index.html':'index.html','/style.css':'style.css','/app.js':'app.js','/workshop.js':'workshop.js','/workshop.css':'workshop.css','/logo.png':'logo.png','/face.png':'face.png'};
const MIME={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',png:'image/png'};
const hits=new Map();
function limited(ip,key,max,ms){const k=ip+key,n=Date.now(),a=(hits.get(k)||[]).filter(x=>n-x<ms);a.push(n);hits.set(k,a);return a.length>max}
const hashPw=(p,s)=>crypto.scryptSync(p,s,64).toString('hex');
const send=(res,c,o,h={})=>{res.writeHead(c,Object.assign({'Content-Type':'application/json','X-Content-Type-Options':'nosniff'},h));res.end(JSON.stringify(o))};
const fail=(res,c,m)=>send(res,c,{error:m});
const cookie=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(s=>s.trim().split('=')).filter(x=>x[0]));
// ---- Roles: the Gridbound account is the owner. Mods (added by the owner) get the same panel and report log. ----
const OWNER='gridbound';
const isOwner=u=>!!u&&u.name.toLowerCase()===OWNER;
const isMod=u=>!!u&&db.mods.includes(u.name.toLowerCase());
const isStaff=u=>isOwner(u)||isMod(u);
// ---- Players under 13 can only talk with the chat wheel (fixed phrases chosen by us). Age comes from the birth year given at sign-up. ----
const isKid=u=>!!u&&new Date().getFullYear()-u.born<13;
const kidName=n=>isKid(db.users[String(n).toLowerCase()]);
const QUICK=['Hello!','Hi everyone!','Good game!','Nice one!','Well done!','Thank you!','You are welcome!','Please','Sorry!','Oops!','Wow!','Cool!','Ha ha!','Yes','No','Maybe','Follow me!','Wait for me!','Over here!','Help!','Can you help me?','I am new here','Let us play together!','Let us go!','Good luck!','That was fun!','See you later!','Bye!'];
const canManageGame=(u,g)=>!!u&&!!g&&(isStaff(u)||u.name===g.by);
// bans: until = timestamp, or 0 for permanent. Expired bans clean themselves up.
const getBan=(map,name)=>{const k=String(name).toLowerCase(),b=map&&map[k];if(!b)return null;if(b.until&&b.until<=Date.now()){delete map[k];save();return null}return b};
const siteBan=name=>getBan(db.bans,name);
const meRaw=req=>{const l=db.sessions[cookie(req).gb];return l&&db.users[l]?db.users[l]:null};
const me=req=>{const u=meRaw(req);return u&&!siteBan(u.name)?u:null}; // a banned account is treated as logged out
const self=u=>({name:u.name,id:u.id,joined:u.created,owner:isOwner(u),staff:isStaff(u),kid:isKid(u)});
const banText=b=>(b.until?'until '+new Date(b.until).toUTCString():'permanently')+(b.reason?'. Reason: '+b.reason:'');
function parseDur(s){s=String(s||'').toLowerCase().trim();if(s==='perm'||s==='permanent'||s==='forever')return 0;const m=s.match(/^(\d{1,4})([mhdw])$/);if(!m)return null;const ms=+m[1]*{m:60000,h:3600000,d:86400000,w:604800000}[m[2]];return ms>0?Date.now()+ms:null}
const logMod=(by,action,target,detail)=>{db.modlog.push({at:Date.now(),by,action,target:target||'',detail:detail||''});if(db.modlog.length>300)db.modlog.splice(0,db.modlog.length-300)};
const online=new Map(); // lowercase username -> last time we heard from them (any request or the page's 8-second stats ping)
const onlineCount=()=>{const n=Date.now();let c=0;for(const [k,t] of online){if(n-t<30000)c++;else online.delete(k)}return c};
const REASONS=['Inappropriate content','Harassment or bullying','Cheating or exploits','Scam or impersonation','Spam','Other'];
function addReport(r){r.id=crypto.randomBytes(4).toString('hex');r.at=Date.now();r.status='open';db.reports.push(r);if(db.reports.length>1000){const i=db.reports.findIndex(x=>x.status!=='open');db.reports.splice(i<0?0:i,1)}save()}
function kickClient(room,c,msg){wsSend(c,{type:'kicked',reason:c.kid?'You were removed from this server.':msg});room.clients.delete(c);for(const o of room.clients)wsSend(o,{type:'leave',player:c.name});if(!room.clients.size)room.empty=Date.now();wsClose(c)}
function kickEverywhere(name,msg,gameId){const k=name.toLowerCase();for(const r of rooms.values()){if(gameId&&r.gameId!==gameId)continue;for(const c of [...r.clients])if(c.name.toLowerCase()===k)kickClient(r,c,msg)}}
function siteBanUser(actor,name,until,reason){
 const t=db.users[String(name||'').trim().toLowerCase()];
 if(!t)return 'No user with that username.';
 if(t===actor)return 'You cannot ban yourself.';
 if(isOwner(t))return 'The owner cannot be banned.';
 if(isMod(t)&&!isOwner(actor))return 'Only the owner can ban a moderator.';
 const b=db.bans[t.name.toLowerCase()]={name:t.name,until,reason:String(reason||'').trim().slice(0,200),by:actor.name,at:Date.now()};
 kickEverywhere(t.name,'You have been banned from GRIDBOUND '+banText(b));
 logMod(actor.name,'ban',t.name,(until?'until '+new Date(until).toISOString():'permanent')+(b.reason?' - '+b.reason:''));
 save();return null;
}
function gameBanUser(actor,g,name,until,reason){
 const t=db.users[String(name||'').trim().toLowerCase()];
 if(!t)return 'No user with that username.';
 if(t===actor)return 'You cannot ban yourself.';
 if(t.name===g.by)return 'You cannot ban the creator of the game.';
 if(isStaff(t))return 'You cannot ban GRIDBOUND staff from a game.';
 g.bans=g.bans||{};
 const b=g.bans[t.name.toLowerCase()]={name:t.name,until,reason:String(reason||'').trim().slice(0,200),by:actor.name,at:Date.now()};
 kickEverywhere(t.name,'You were banned from this game '+banText(b),g.id);
 save();return null;
}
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
 if(u)online.set(u.name.toLowerCase(),Date.now());
 let b={};if(M==='POST'||M==='DELETE')try{b=await body(req)}catch(e){return fail(res,400,'Bad request.')}
 if(p==='me'){const raw=meRaw(req),bb=raw&&siteBan(raw.name);return send(res,200,{user:u?self(u):null,banned:bb?{until:bb.until,reason:bb.reason}:null})}
 if(p==='signup'&&M==='POST'){
  if(limited(ip,'su',5,3600000))return fail(res,429,'Too many sign-ups. Try again later.');
  if(b.agree!==true)return fail(res,400,'You need to agree to the Terms of Service to sign up.');
  const n=String(b.name||'').trim(),pw=String(b.password||''),yr=+b.born;
  if(!/^[A-Za-z0-9_]{3,20}$/.test(n))return fail(res,400,'Username must be 3-20 letters, numbers or underscores.');
  const ln=n.toLowerCase(),norm=ln.replace(/_/g,'').replace(/0/g,'o').replace(/[1!]/g,'i').replace(/3/g,'e');
  if(ln!==OWNER&&(norm.includes('gridbound')||/^(admin|administrator|moderator|staff|support|system|server|official)$/.test(ln)))return fail(res,400,'That username is reserved. Choose another.');
  if(db.users[ln])return fail(res,400,'That username is taken. Choose another.');
  if(!/^\S+@\S+\.\S+$/.test(b.email||''))return fail(res,400,'Enter a valid email address.');
  if(pw.length<8)return fail(res,400,'Password needs at least 8 characters.');
  if(!(yr>1900&&yr<=new Date().getFullYear()))return fail(res,400,'Enter a valid four-digit birth year.');
  const age=new Date().getFullYear()-yr;
  if(age<3)return fail(res,400,'You must be at least 3 to sign up.');
  if(age<13&&b.parent!==true)return fail(res,400,'Players under 13 need a parent or guardian to say it is OK. Ask them to tick the box.');
  const salt=crypto.randomBytes(16).toString('hex');
  // Account ID: taken and used in the same synchronous step, so two sign-ups can never get the same number.
  db.users[ln]={id:db.nextId++,name:n,email:b.email,salt,pw:hashPw(pw,salt),born:yr,friends:[],created:Date.now()};
  return startSession(req,res,n);
 }
 if(p==='login'&&M==='POST'){
  if(limited(ip,'li',10,600000))return fail(res,429,'Too many attempts. Try again in a few minutes.');
  const a=db.users[String(b.name||'').trim().toLowerCase()];
  if(!a||!crypto.timingSafeEqual(Buffer.from(hashPw(String(b.password||''),a.salt)),Buffer.from(a.pw)))return fail(res,401,'Username or password is incorrect.');
  const lb=siteBan(a.name);if(lb)return fail(res,403,'This account is banned '+banText(lb));
  return startSession(req,res,a.name);
 }
 if(p==='logout'&&M==='POST'){delete db.sessions[cookie(req).gb];save();return send(res,200,{ok:1},{'Set-Cookie':'gb=; Path=/; Max-Age=0'})}

 if(p==='stats'&&M==='GET')return send(res,200,{accounts:Object.keys(db.users).length,online:onlineCount(),news:{text:db.news.text,at:db.news.at},signedIn:!!u},{'Cache-Control':'no-store'});
 const um=p.match(/^users\/(\w+)(?:\/(report))?$/);
 if(um){
  const t=db.users[um[1].toLowerCase()];if(!t)return fail(res,404,'No user with that username.');
  if(um[2]==='report'&&M==='POST'){
   if(!u)return fail(res,401,'Log in to report a player.');
   if(limited(ip,'rp',10,3600000))return fail(res,429,'You are reporting too fast. Try again later.');
   if(t===u)return fail(res,400,'You cannot report yourself.');
   if(!REASONS.includes(b.reason))return fail(res,400,'Choose a reason for your report.');
   const details=String(b.details||'').trim().slice(0,300);if(b.reason==='Other'&&!details)return fail(res,400,'Add a few words about the problem.');
   if(db.reports.some(r=>r.status==='open'&&r.type==='player'&&r.by===u.name&&r.target===t.name))return fail(res,400,'You already reported this player. Staff will review it.');
   addReport({type:'player',target:t.name,by:u.name,reason:b.reason,details});return send(res,200,{ok:1});
  }
  if(!um[2]&&M==='GET')return send(res,200,{profile:{name:t.name,id:t.id,joined:t.created,role:isOwner(t)?'Owner':isMod(t)?'Moderator':'',games:db.games.filter(g=>g.by===t.name).slice().reverse().slice(0,24).map(pub)}});
 }
 if(p.startsWith('admin/')){ // everything here is checked on the server: hiding the panel in the page is not what protects it
  if(!isStaff(u))return fail(res,403,'Staff only.');
  if(p==='admin/overview'&&M==='GET'){
   const bans=Object.values(db.bans).filter(x=>getBan(db.bans,x.name)).sort((a,c)=>c.at-a.at),rs=db.reports.slice().reverse();
   return send(res,200,{open:rs.filter(r=>r.status==='open').slice(0,100),closed:rs.filter(r=>r.status!=='open').slice(0,20),bans,mods:db.mods.map(n=>db.users[n]?db.users[n].name:n),log:db.modlog.slice(-40).reverse()});
  }
  if(p==='admin/ban'&&M==='POST'){
   const until=parseDur(b.duration);if(until===null)return fail(res,400,'Choose how long the ban lasts.');
   const er=siteBanUser(u,b.name,until,b.reason);if(er)return fail(res,400,er);return send(res,200,{ok:1});
  }
  if(p==='admin/unban'&&M==='POST'){
   const k=String(b.name||'').trim().toLowerCase(),x=db.bans[k];if(!x)return fail(res,404,'That player is not banned.');
   delete db.bans[k];logMod(u.name,'unban',x.name);save();return send(res,200,{ok:1});
  }
  const rm=p.match(/^admin\/reports\/(\w+)$/);
  if(rm&&M==='POST'){
   const r=db.reports.find(x=>x.id===rm[1]);if(!r)return fail(res,404,'Report not found.');
   r.status=b.status==='dismissed'?'dismissed':'resolved';r.closedBy=u.name;r.closedAt=Date.now();logMod(u.name,r.status+' report',r.target,r.reason);save();return send(res,200,{ok:1});
  }
  if(p==='admin/mods'&&M==='POST'){
   if(!isOwner(u))return fail(res,403,'Only the owner can manage moderators.');
   const t=db.users[String(b.name||'').trim().toLowerCase()];if(!t)return fail(res,404,'No user with that username.');
   if(isOwner(t))return fail(res,400,'The owner already has full access.');
   const k=t.name.toLowerCase();
   if(b.add===false){db.mods=db.mods.filter(x=>x!==k);logMod(u.name,'removed moderator',t.name)}
   else{if(!db.mods.includes(k))db.mods.push(k);logMod(u.name,'added moderator',t.name)}
   save();return send(res,200,{ok:1});
  }
  if(p==='admin/news'&&M==='POST'){
   if(!isOwner(u))return fail(res,403,'Only the owner can update the news.');
   db.news={text:String(b.text||'').trim().slice(0,600),at:Date.now()};logMod(u.name,'updated news');save();return send(res,200,{news:db.news});
  }
  return fail(res,404,'Not found.');
 }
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
 let m=p.match(/^games\/(\w+)(?:\/(play|report|servers|ping|leaderboard|thumb|bans)(?:\/(\w+))?)?$/);
 if(m){
  const g=db.games.find(x=>x.id===m[1]);if(!g)return fail(res,404,'That game does not exist.');
  if(m[3]&&m[2]!=='bans')return fail(res,404,'Not found.');
  if(m[2]==='bans'){ // game bans: only the creator and GRIDBOUND staff
   if(!canManageGame(u,g))return fail(res,403,'Only the creator of this game can manage its bans.');
   if(M==='GET')return send(res,200,{bans:Object.values(g.bans||{}).filter(x=>getBan(g.bans,x.name))});
   if(M==='POST'){const until=parseDur(b.duration);if(until===null)return fail(res,400,'Choose how long the ban lasts.');const er=gameBanUser(u,g,b.name,until,b.reason);if(er)return fail(res,400,er);return send(res,200,{ok:1})}
   if(M==='DELETE'&&m[3]){const k=m[3].toLowerCase();if(!g.bans||!g.bans[k])return fail(res,404,'That player is not banned from this game.');delete g.bans[k];save();return send(res,200,{ok:1})}
  }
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
    if(getBan(g.bans,u.name))return fail(res,403,'You are banned from this game.');
    if(!(g.code||g.world))return fail(res,400,'This game has no playable content yet.');
    if([...rooms.values()].filter(r=>r.host===u.name).length>=2)return fail(res,400,'You already have 2 servers running.');
    if(rooms.size>=500)return fail(res,503,'Too many servers are running. Try again soon.');
    const r={id:crypto.randomBytes(5).toString('hex'),gameId:g.id,host:u.name,max:8,clients:new Set(),empty:Date.now()};
    rooms.set(r.id,r);return send(res,200,{id:r.id});
   }
  }
  if(!m[2]&&M==='GET'){
   const gb=u&&getBan(g.bans,u.name);
   if(gb)return send(res,200,{game:Object.assign(pub(g),{playable:false,banned:{until:gb.until,reason:gb.reason}})}); // banned players never receive the game's code or world
   return send(res,200,{game:Object.assign(pub(g),{code:g.code,world:g.world,mine:!!u&&u.name===g.by,canManage:canManageGame(u,g)})});
  }
  if(m[2]==='play'&&M==='POST'){if(u&&getBan(g.bans,u.name))return fail(res,403,'You are banned from this game.');g.plays++;save();return send(res,200,{plays:g.plays})}
  if(m[2]==='report'&&M==='POST'){
   if(!u)return fail(res,401,'Log in to report a game.');
   if(limited(ip,'rp',10,3600000))return fail(res,429,'You are reporting too fast. Try again later.');
   if(!REASONS.includes(b.reason))return fail(res,400,'Choose a reason for your report.');
   const details=String(b.details||'').trim().slice(0,300);if(b.reason==='Other'&&!details)return fail(res,400,'Add a few words about the problem.');
   if(db.reports.some(r=>r.status==='open'&&r.type==='game'&&r.by===u.name&&r.targetId===g.id))return fail(res,400,'You already reported this game. Staff will review it.');
   g.reports++;addReport({type:'game',targetId:g.id,target:g.name,owner:g.by,by:u.name,reason:b.reason,details});return send(res,200,{ok:1});
  }
  if(!m[2]&&M==='DELETE'){if(!u||(u.name!==g.by&&!isStaff(u)))return fail(res,403,'You can only delete your own games.');if(u.name!==g.by)logMod(u.name,'deleted game',g.name,'by '+g.by);db.games=db.games.filter(x=>x!==g);fs.unlink(thumbPath(g.id),()=>{});save();return send(res,200,{ok:1})}
 }
 if(p.startsWith('friends')||p.startsWith('chat')){
  if(!u)return fail(res,401,'Log in first.');
  if(p==='friends'&&M==='GET')return send(res,200,{friends:u.friends.map(n=>({name:n,mutual:mutual(u,n),kid:kidName(n)}))});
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
   if(isKid(u)||kidName(m[1]))return fail(res,403,'Direct messages are not available when a player is under 13. Use the chat wheel in games.');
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
 send(res,200,{user:self(db.users[name.toLowerCase()])},{'Set-Cookie':`gb=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${sec}`});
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
   if(c.kid){sysTo(c,'Use the chat wheel to talk. Press Enter to open it.');continue} // under-13s cannot type chat or commands
   if(t[0]==='/'){runCmd(c,room,t);continue} // commands are not part of the 6-per-10-seconds chat limit (the 40-per-second flood limit above still applies)
   c.ct=(c.ct||[]).filter(x=>now-x<10000); // at most 6 messages every 10 seconds
   if(c.ct.length>=6){wsSend(c,{type:'error',error:'You are sending messages too fast.'});continue}
   c.ct.push(now);
   const mu=room.muted&&room.muted.get(c.name.toLowerCase());if(mu!==undefined&&(mu===0||mu>now)){sysTo(c,'You are muted on this server.');continue}
   for(const o of room.clients)wsSend(o,{type:'chat',from:c.name,text:t}); // everyone sees typed chat, including under-13s (they just cannot type)
  }
  else if(m.type==='quick'){ // chat wheel: the client sends a number, the server turns it into one of our fixed phrases
   const ph=Number.isInteger(m.id)?QUICK[m.id]:undefined;if(ph===undefined)continue;
   c.ct=(c.ct||[]).filter(x=>now-x<10000);
   if(c.ct.length>=6){wsSend(c,{type:'error',error:'You are sending messages too fast.'});continue}
   c.ct.push(now);
   const mu=room.muted&&room.muted.get(c.name.toLowerCase());if(mu!==undefined&&(mu===0||mu>now)){sysTo(c,'You are muted on this server.');continue}
   for(const o of room.clients)wsSend(o,{type:'chat',from:c.name,text:ph,q:1});
  }
 }
}
// ---- In-game admin commands: typed into the server chat. Game creators are admins of their own game; GRIDBOUND staff are admins everywhere. ----
const sysTo=(c,t)=>wsSend(c,{type:'chat',from:'[SERVER]',text:t});
function runCmd(c,room,t){
 const u=db.users[c.name.toLowerCase()],g=db.games.find(x=>x.id===room.gameId),staff=isStaff(u);
 const say=x=>sysTo(c,x);
 if(!u||!(staff||(g&&g.by===u.name)))return say('Commands are only for this game\'s creator and GRIDBOUND staff.');
 const [cmd,...a]=t.slice(1).split(/\s+/),k=String(cmd||'').toLowerCase();
 const find=n=>[...room.clients].find(o=>o.name.toLowerCase()===String(n||'').toLowerCase());
 const dr=arr=>{const d=arr[0]?parseDur(arr[0]):null;return d!==null?{until:d,reason:arr.slice(1).join(' ')}:{until:0,reason:arr.join(' ')}}; // "/ban Bob 1d reason" or "/ban Bob reason" (permanent)
 const guard=o=>{const ou=db.users[o.name.toLowerCase()];return isOwner(ou)||(isStaff(ou)&&!staff)}; // nobody can touch the owner; only staff can touch staff
 if(k==='help')return say('Commands: /players, /kick name [reason], /ban name [30m|1h|1d|7d|perm] [reason], /unban name, /bans, /mute name [minutes], /unmute name, /respawn name|all, /announce message'+(staff?', /siteban name [duration] [reason], /siteunban name':''));
 if(k==='players')return say('Players ('+room.clients.size+'): '+[...room.clients].map(o=>o.name).join(', '));
 if(k==='announce'){const x=a.join(' ').trim();if(!x)return say('Usage: /announce message');for(const o of room.clients)sysTo(o,'ANNOUNCEMENT: '+x);return}
 if(k==='kick'){
  const o=find(a[0]);if(!o)return say('That player is not on this server. Usage: /kick name [reason]');
  if(o===c)return say('You cannot kick yourself.');if(guard(o))return say('You cannot kick '+o.name+'.');
  const why=a.slice(1).join(' ');kickClient(room,o,'You were kicked by '+c.name+(why?'. Reason: '+why:''));
  for(const x of room.clients)sysTo(x,o.name+' was kicked by '+c.name+'.');return;
 }
 if(k==='ban'){
  if(!g)return say('This game no longer exists.');
  const {until,reason}=dr(a.slice(1)),er=gameBanUser(u,g,a[0],until,reason);if(er)return say(er);
  for(const x of room.clients)sysTo(x,a[0]+' was banned from this game by '+c.name+'.');return;
 }
 if(k==='unban'){const key=String(a[0]||'').toLowerCase();if(!g||!g.bans||!g.bans[key])return say('That player is not banned from this game.');delete g.bans[key];save();return say(a[0]+' can play this game again.')}
 if(k==='bans'){const l=g?Object.values(g.bans||{}).filter(x=>getBan(g.bans,x.name)):[];return say(l.length?'Banned from this game: '+l.map(x=>x.name+' ('+(x.until?'until '+new Date(x.until).toUTCString():'permanent')+')').join(', '):'No one is banned from this game.')}
 if(k==='mute'){
  const o=find(a[0]);if(!o)return say('That player is not on this server. Usage: /mute name [minutes]');
  if(o===c||guard(o))return say('You cannot mute '+o.name+'.');
  const mins=Math.max(0,Math.min(1440,parseInt(a[1],10)||0));(room.muted=room.muted||new Map()).set(o.name.toLowerCase(),mins?Date.now()+mins*60000:0);
  for(const x of room.clients)sysTo(x,o.name+' was muted by '+c.name+(mins?' for '+mins+' minutes':'')+'.');return;
 }
 if(k==='unmute'){const o=find(a[0]);if(!o||!room.muted||!room.muted.has(o.name.toLowerCase()))return say('That player is not muted.');room.muted.delete(o.name.toLowerCase());return say(o.name+' can chat again.')}
 if(k==='respawn'){
  const l=String(a[0]||'').toLowerCase()==='all'?[...room.clients]:[find(a[0])].filter(Boolean);
  if(!l.length)return say('Usage: /respawn name|all');for(const o of l)wsSend(o,{type:'cmd',cmd:'respawn'});return say('Respawned '+l.map(o=>o.name).join(', ')+'.');
 }
 if(staff&&k==='siteban'){const {until,reason}=dr(a.slice(1)),er=siteBanUser(u,a[0],until,reason);return say(er||(a[0]+' is banned from GRIDBOUND.'))}
 if(staff&&k==='siteunban'){const key=String(a[0]||'').toLowerCase(),x=db.bans[key];if(!x)return say('That player is not banned.');delete db.bans[key];logMod(u.name,'unban',x.name);save();return say(x.name+' is unbanned.')}
 say('Unknown command. Type /help.');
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
 const c={socket,name:u.name,buf:Buffer.alloc(0),n:0,t:Date.now(),kid:isKid(u)};
 const room=rooms.get(url.searchParams.get('room'));
 if(!room){wsSend(c,{type:'error',error:'That server no longer exists.'});return wsClose(c)}
 const rg=db.games.find(x=>x.id===room.gameId);
 if(rg&&getBan(rg.bans,u.name)){wsSend(c,{type:'error',error:'You are banned from this game.'});return wsClose(c)}
 if(room.clients.size>=room.max){wsSend(c,{type:'error',error:'That server is full.'});return wsClose(c)}
 for(const o of [...room.clients])if(o.name===u.name){room.clients.delete(o);wsSend(o,{type:'error',error:'You joined from another tab.'});wsClose(o)}
 room.clients.add(c);room.empty=0;
 wsSend(c,{type:'init',you:u.name,players:[...room.clients].map(x=>x.name),quick:c.kid?QUICK:undefined});
 for(const o of room.clients)if(o!==c)wsSend(o,{type:'join',player:u.name});
 socket.on('data',d=>{c.buf=Buffer.concat([c.buf,d]);if(c.buf.length>10000)return wsClose(c);wsParse(c,room)});
 const gone=()=>{if(room.clients.delete(c)){for(const o of room.clients)wsSend(o,{type:'leave',player:u.name});if(!room.clients.size)room.empty=Date.now()}};
 socket.on('end',()=>socket.end());socket.on('close',gone);socket.on('error',gone);
});