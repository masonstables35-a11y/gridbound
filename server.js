// GRIDBOUND server: no dependencies. Run: node server.js  (then open http://localhost:3000)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000, DIR=process.env.DATA_DIR||process.env.RAILWAY_VOLUME_MOUNT_PATH||__dirname, FILE=path.join(DIR,'gridbound-data.json');
try{fs.mkdirSync(path.join(DIR,'thumbs'),{recursive:true})}catch(e){}
try{fs.mkdirSync(path.join(DIR,'music'),{recursive:true})}catch(e){}
if(DIR===__dirname&&process.env.RAILWAY_ENVIRONMENT_NAME)console.warn('WARNING: no volume attached. Accounts and games will be erased on every deploy. Add a Railway volume (see README) to keep them.');
else console.log('Saving data to '+FILE);
let db={users:{},sessions:{},games:[],chats:{},gchat:[],reports:[],bans:{},mods:[],modlog:[],news:{text:'',at:0},nextId:1};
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
const STATIC={'/':'index.html','/index.html':'index.html','/style.css':'style.css','/app.js':'app.js','/workshop.js':'workshop.js','/workshop.css':'workshop.css','/logo.png':'logo.png','/face.png':'face.png','/walk.mp3':'walk.mp3','/sword-draw.mp3':'sword-draw.mp3','/sword-swing.mp3':'sword-swing.mp3','/gun.mp3':'gun.mp3','/jump.mp3':'jump.mp3','/death.mp3':'death.mp3'};
const MIME={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',png:'image/png',mp3:'audio/mpeg'};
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
// ---- Players under 13 get the strict chat filter below. Age comes from the birth year given at sign-up. ----
const isKid=u=>!!u&&new Date().getFullYear()-u.born<13;
const kidName=n=>isKid(db.users[String(n).toLowerCase()]);
const hasBlocked=(u,n)=>!!u&&(u.blocked||[]).some(x=>x.toLowerCase()===String(n).toLowerCase()); // has u blocked the player called n?
// ---- Chat filter bot. Players under 13 can type, but everything they send or receive passes through this strict filter on the server. ----
const FILTER_ALL=false; // false: only under-13s get the strict filter. true: strong profanity is also starred out for everyone else
const LEET={'0':'o','1':'i','!':'i','|':'i','3':'e','4':'a','@':'a','5':'s','$':'s','7':'t','8':'b','9':'g','v':'u'};
const HOMO={'\u0430':'a','\u0435':'e','\u043e':'o','\u0440':'p','\u0441':'c','\u0445':'x','\u0456':'i','\u0455':'s','\u0458':'j'};
const squash=x=>x.replace(/(.)\1+/g,'$1');
const mkLong=a=>a.map(w=>({w,q:squash(w).length>=4?squash(w):null}));
// "long" words are caught anywhere inside a word; "short" words only when they are the whole word (so "class" and "hello" are fine)
const CORE_LONG=['fuck','shit','bitch','bastard','cunt','pussy','slut','nigg','fagg','retard','asshole','arsehole','bollock','twat','dildo','blowjob','handjob','cocksuck','motherfuck','dickhead','asswipe','cumshot','jackoff','jerkoff'];
const CORE_SHORT=['ass','asses','arse','cock','cocks','dick','dicks','cum','cumming','fag','fags','wank','wanker','wanking','jizz','thot','whore','whores','tard'];
const KID_LONG=['porn','penis','vagina','titty','tits','boob','nude','naked','orgasm','horny','molest','paedo','pedophile','incest','killyourself','masturbat','sperm','erection','dumbass','jackass','discord','snapchat','instagram','tiktok','whatsapp','telegram','skype','facebook','gmail','hotmail','yahoo','outlook','icloud'];
const KID_SHORT=['sex','sexy','sexting','sext','porno','hentai','xxx','nsfw','onlyfans','erotic','tit','anal','rape','raped','raping','rapist','pedo','nazi','nazis','hitler','kys','kms','damn','damned','dammit','goddamn','hell','crap','piss','pissed','pissing','wtf','stfu','gtfo','idiot','idiots','stupid','dumb','moron','morons','loser','losers','ugly','fatty','cocaine','heroin','meth','lsd','kik','insta'];
const LONG_CORE=mkLong(CORE_LONG),LONG_ALL=mkLong(CORE_LONG.concat(KID_LONG));
const SHORT_CORE=new Set(CORE_SHORT),SHORT_ALL=new Set(CORE_SHORT.concat(KID_SHORT));
const SEV=['fuck','cunt','nigg','faggot','motherfuck']; // the worst words are caught even when spaced out: "f u c k" or "fu ck"
const KID_RES=[ // links, contact details, personal info and grooming-style phrases (under-13s only)
 /\b(?:https?:\/\/|www\.)\S+/gi,
 /[a-z0-9._%+-]+@[a-z0-9.-]+/gi,
 /[a-z0-9._%+-]+\s*(?:\(at\)|\[at\])\s*[a-z0-9.-]+/gi,
 /\b[a-z0-9-]+\.(?:com|net|org|io|gg|tv|xyz|app|ly|link|info|ru|cc)\b/gi,
 /\b[a-z0-9-]+\s*(?:\(dot\)|\[dot\]|\bdot\b)\s*(?:com|net|org|io|gg|tv|xyz|app|ly|link|info|ru|cc)\b/gi,
 /(?:\d[\s.\-_()]*){7,}/g,
 /\b(?:my|your)\s+(?:home\s+)?(?:address|phone|email|school)\b/gi,
 /\b(?:phone|cell|mobile)\s*(?:number|no)\b/gi,
 /\bi\s+live\s+(?:in|at|near|on)\b/gi,/\bwhere\s+do\s+you\s+live\b/gi,/\bhow\s+old\s+are\s+you\b/gi,/\bwhat\s+school\b/gi,
 /\b(?:send|show)\s+(?:me\s+)?(?:a\s+)?(?:pic|pics|picture|pictures|photo|photos|selfie|selfies|nudes?)\b/gi,
 /\b(?:dm|pm|text|call|snap|message)\s+me\b/gi,/\bmeet\s+(?:me|up)\b/gi,/\bcome\s+over\b/gi,/\bhome\s+alone\b/gi,/\bare\s+you\s+alone\b/gi,
 /\bkill\s*your\s*self\b/gi,/\bgo\s+die\b/gi
];
function skel(text){ // keeps only letters, after undoing leetspeak, look-alike letters and accents; map[] points back into the original text
 const s=[],map=[];
 for(let i=0;i<text.length;i++){
  let ch=(text[i].normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase())[0]||'';
  ch=HOMO[ch]||LEET[ch]||ch;
  if(ch>='a'&&ch<='z'){s.push(ch);map.push(i)}
 }
 return {s:s.join(''),map};
}
function filterChat(text,kid){
 text=String(text);const L=text.length,mk=new Uint8Array(L),SH=kid?SHORT_ALL:SHORT_CORE,LG=kid?LONG_ALL:LONG_CORE;
 const mark=(a,b)=>{for(let i=a;i<=b&&i<L;i++)mk[i]=1};
 if(kid)for(const re of KID_RES)for(const m of text.matchAll(re))mark(m.index,m.index+m[0].length-1);
 const all=skel(text);
 for(const w of SEV){let i=all.s.indexOf(w);while(i>=0){mark(all.map[i],all.map[i+w.length-1]);i=all.s.indexOf(w,i+1)}}
 const raw=[...text.matchAll(/[^\s'\u2019]+/g)].map(m=>({i:m.index,e:m.index+m[0].length})),toks=[];
 const one=t=>t.e-t.i===1&&/[a-z0-9@$!|]/i.test(text[t.i]);
 for(let k=0;k<raw.length;){let j=k;if(one(raw[k]))while(j+1<raw.length&&one(raw[j+1]))j++;toks.push(j>k?{i:raw[k].i,e:raw[j].e}:raw[k]);k=j+1} // "s h i t" counts as one word
 for(const a of toks){
  const t=text.slice(a.i,a.e);
  if(kid&&/\w\*+\w/.test(t)){mark(a.i,a.e-1);continue} // f*ck, sh*t
  const {s:x}=skel(t);if(!x)continue;
  const v=[x,x.replace(/(.)\1{2,}/g,'$1$1'),x.replace(/(.)\1{2,}/g,'$1')],sq=squash(x); // also catches fuuuuck, shiiit
  if(v.some(y=>SH.has(y))||LG.some(o=>v.some(y=>y.includes(o.w))||(o.q&&sq.includes(o.q))))mark(a.i,a.e-1);
 }
 let out='';for(let i=0;i<L;i++)out+=mk[i]&&!/\s/.test(text[i])?'*':text[i];
 return out;
}
// ---- end chat filter bot ----
const canManageGame=(u,g)=>!!u&&!!g&&(isStaff(u)||u.name===g.by);
// bans: until = timestamp, or 0 for permanent. Expired bans clean themselves up.
const getBan=(map,name)=>{const k=String(name).toLowerCase(),b=map&&map[k];if(!b)return null;if(b.until&&b.until<=Date.now()){delete map[k];save();return null}return b};
const siteBan=name=>getBan(db.bans,name);
const meRaw=req=>{const l=db.sessions[cookie(req).gb];return l&&db.users[l]?db.users[l]:null};
const me=req=>{const u=meRaw(req);return u&&!siteBan(u.name)?u:null}; // a banned account is treated as logged out
const FOUNDER_BEFORE=Date.UTC(2027,0,1); // accounts made before 1 Jan 2027 (UTC) are Founders
const isFounder=u=>!!u&&(u.created||0)<FOUNDER_BEFORE;
const self=u=>({name:u.name,id:u.id,joined:u.created,owner:isOwner(u),staff:isStaff(u),kid:isKid(u),keyz:u.keyz||0,tier:u.keystone||'',founder:isFounder(u)});
// ---- Keyz (free currency) and the Keystone Society (one-time hats bought with Keyz) ----
const KEYZ_DAILY=15,KEYZ_GAMES=3,KEYZ_SECS=300; // 15 Keyz a day for playing 3 different games for 5 minutes each
const KEYSTONE={bronze:{price:150,mult:1.5,games:3},silver:{price:500,mult:2,games:2},gold:{price:1000,mult:3,games:1}}; // mult: times the daily Keyz. games: different games needed for the full daily amount. The Gold price is a guess: change it here
const TIERS=Object.keys(KEYSTONE),cap=x=>x[0].toUpperCase()+x.slice(1);
const utcDay=()=>new Date().toISOString().slice(0,10);
const keyzDaily=u=>Math.floor(KEYZ_DAILY*((KEYSTONE[u.keystone]||{}).mult||1)); // no hat 15, Bronze 22, Silver 30, Gold 45
const keyzNeed=u=>(KEYSTONE[u.keystone]||{}).games||KEYZ_GAMES; // games needed today: 3, or 3 / 2 / 1 with a Bronze / Silver / Gold hat
function keyzToday(u){const d=utcDay();if(!u.kz||u.kz.day!==d)u.kz={day:d,secs:{},paid:false};return u.kz}
const keyzInfo=u=>{const kz=keyzToday(u);return {keyz:u.keyz||0,tier:u.keystone||'',daily:keyzDaily(u),games:Math.min(keyzNeed(u),Object.values(kz.secs).filter(x=>x>=KEYZ_SECS).length),need:keyzNeed(u),base:KEYZ_GAMES,mins:KEYZ_SECS/60,paid:kz.paid,shop:KEYSTONE}};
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
const pub=g=>({id:g.id,name:g.name,by:g.by,genre:g.genre,desc:g.desc,plays:g.plays,playable:!!g.world,kind:g.world?'workshop':'html',thumb:!!g.thumb,tv:g.thumbAt||0,music:!!g.music,mv:g.musicAt||0,mvol:g.musicVol||50});
const ckey=(a,b)=>[a.toLowerCase(),b.toLowerCase()].sort().join('|');
const mutual=(u,n)=>{const o=db.users[n.toLowerCase()];return !!o&&u.friends.includes(o.name)&&o.friends.includes(u.name)};
function body(req,max){max=max||600000;return new Promise((ok,no)=>{let d='',n=0;req.on('data',c=>{n+=c.length;if(n>max){no(new Error('too big'));req.destroy()}else d+=c});req.on('end',()=>{try{ok(d?JSON.parse(d):{})}catch(e){no(e)}});req.on('error',no)})}

const WMATS=['Plastic','Metal','Matte','Neon','Glass','Ice','Chrome'],WTYPES=['block','sphere','cylinder','wedge'];
const n3=(a,d,lo,hi)=>Array.isArray(a)&&a.length===3?a.map(v=>{v=+v;return isFinite(v)?Math.min(hi,Math.max(lo,v)):d}):[d,d,d];
const thumbPath=id=>path.join(DIR,'thumbs',id+'.jpg');
const musicPath=id=>path.join(DIR,'music',id+'.mp3');
function musicBuf(s){ // background music: an MP3 sent as a data URL, 3 MB at most
 if(typeof s!=='string'||s.length>4300000)return null;
 const m=s.match(/^data:audio\/(?:mpeg|mp3);base64,([A-Za-z0-9+\/=]+)$/);if(!m)return null;
 const b=Buffer.from(m[1],'base64');
 if(b.length<1000||b.length>3145728)return null;
 const id3=b[0]===0x49&&b[1]===0x44&&b[2]===0x33,sync=b[0]===0xFF&&(b[1]&0xE0)===0xE0; // real MP3s start with an ID3 tag or an MPEG frame
 return id3||sync?b:null;
}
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
  alpha:Math.min(1,Math.max(0,+p.alpha||0)),anchored:!!p.anchored,collide:p.collide!==false,spawn:!!p.spawn,group:String(p.group||'').slice(0,12),
  act:['reset','check','jump','coin','points','tele','msg','win','give','heal','target'].includes(p.act)?p.act:'',arg:String(p.arg||'').slice(0,60),
  anim:['spin','bob','slide'].includes(p.anim)?p.anim:'',aspd:Math.min(20,Math.max(.2,+p.aspd||2)),adist:Math.min(200,Math.max(.5,+p.adist||8)),aax:p.aax==='z'?'z':'x'}));
 const out={v:1,parts};
 if(w.src&&typeof w.src==='object'){ // the Workshop's own source (buttons, your code, team setup) so the game can be opened in the Workshop again
  const s=w.src,POS=['tl','tc','tr','ml','mc','mr','bl','bc','br'],BA=['msg','tele','respawn','points','jump','toggle','color','none'],str=(v,n)=>String(v==null?'':v).slice(0,n),col=(v,d)=>/^#[0-9a-f]{6}$/i.test(v)?v:d;
  const ui=(Array.isArray(s.ui)?s.ui:[]).slice(0,12).map(e=>{e=e||{};const t=e.team!==''&&e.team!=null&&isFinite(+e.team)?Math.min(3,Math.max(0,Math.round(+e.team))):'';return{kind:['button','text','score'].includes(e.kind)?e.kind:'text',text:str(e.text,40),pos:POS.includes(e.pos)?e.pos:'tc',size:Math.min(2,Math.max(0,Math.round(+e.size||0))),color:col(e.color,'#ffffff'),act:BA.includes(e.act)?e.act:'msg',v:str(e.v,60),c:col(e.c,'#ff4d4d'),team:t}});
  const cd=s.code&&typeof s.code==='object'?s.code:{};out.src={ui,code:{script:str(cd.script,50000),html:str(cd.html,20000),css:str(cd.css,20000)}};
  if(s.teams&&typeof s.teams==='object'&&Array.isArray(s.teams.list)){const l=s.teams.list.slice(0,4).map(t=>({name:str(t&&t.name,12)||'Team',color:col(t&&t.color,'#ffffff')}));if(l.length>=2)out.src.teams={on:s.teams.on===true,friendly:s.teams.friendly===true,list:l}}
 }
 if(w.settings&&typeof w.settings==='object'){const s=w.settings,c=(v,a,b,d)=>Math.min(b,Math.max(a,isFinite(+v)&&v!==''&&v!==null?+v:d));out.settings={sky:/^#[0-9a-f]{6}$/i.test(s.sky)?s.sky:'#a9cdf5',speed:c(s.speed,4,60,16),jump:c(s.jump,10,150,50),gravity:c(s.gravity,20,600,196),
   loadout:(Array.isArray(s.loadout)?s.loadout:[]).filter((x,i,a)=>['sword','pistol','rifle','shotgun'].includes(x)&&a.indexOf(x)===i)}}
 if(w.teams&&Array.isArray(w.teams.list)){const l=w.teams.list.slice(0,4).map(t=>({name:String(t&&t.name||'Team').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,12)||'Team',color:/^#[0-9a-f]{6}$/i.test(t&&t.color)?t.color:'#ffffff'}));if(l.length>=2)out.teams={list:l,friendly:w.teams.friendly===true}}
 if(w.script){if(String(w.script).length>50000)return null;out.script=String(w.script)}for(const k of ['html','css'])if(w[k]){if(String(w[k]).length>20000)return null;out[k]=String(w[k])}return JSON.stringify(out).length>250000?null:out;
}

async function api(req,res,p,url){
 const ip=req.headers['x-forwarded-for']?.split(',')[0].trim()||req.socket.remoteAddress, M=req.method, u=me(req);
 if(u)online.set(u.name.toLowerCase(),Date.now());
 let b={};if(M==='POST'||M==='DELETE')try{b=await body(req,/^games\/\w+\/music$/.test(p)?4500000:0)}catch(e){return fail(res,400,'Bad request.')}
 if(p==='me'){const raw=meRaw(req),bb=raw&&siteBan(raw.name);return send(res,200,{user:u?self(u):null,banned:bb?{until:bb.until,reason:bb.reason}:null})}
 if(p==='signup'&&M==='POST'){
  if(limited(ip,'su',5,3600000))return fail(res,429,'Too many sign-ups. Try again later.');
  if(b.agree!==true)return fail(res,400,'You need to agree to the Terms of Service to sign up.');
  const n=String(b.name||'').trim(),pw=String(b.password||''),yr=+b.born;
  if(!/^[A-Za-z0-9_]{3,20}$/.test(n))return fail(res,400,'Username must be 3-20 letters, numbers or underscores.');
  const ln=n.toLowerCase(),norm=ln.replace(/_/g,'').replace(/0/g,'o').replace(/[1!]/g,'i').replace(/3/g,'e');
  if(ln!==OWNER&&(norm.includes('gridbound')||/^(admin|administrator|moderator|staff|support|system|server|official)$/.test(ln)))return fail(res,400,'That username is reserved. Choose another.');
  if(ln==='automod')return fail(res,400,'That username is not allowed. Choose another.');
  if(ln!==OWNER&&filterChat(n,true)!==n)return fail(res,400,'That username is not allowed. Choose another.');
  if(db.users[ln])return fail(res,400,'That username is taken. Choose another.');
  if(pw.length<8)return fail(res,400,'Password needs at least 8 characters.');
  if(!(yr>1900&&yr<=new Date().getFullYear()))return fail(res,400,'Enter a valid four-digit birth year.');
  const age=new Date().getFullYear()-yr;
  if(age<3)return fail(res,400,'You must be at least 3 to sign up.');
  if(age<13&&b.parent!==true)return fail(res,400,'Players under 13 need a parent or guardian to say it is OK. Ask them to tick the box.');
  const salt=crypto.randomBytes(16).toString('hex');
  // Account ID: taken and used in the same synchronous step, so two sign-ups can never get the same number.
  db.users[ln]={id:db.nextId++,name:n,salt,pw:hashPw(pw,salt),born:yr,friends:[],created:Date.now()};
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
 if(p==='keyz'&&M==='GET')return send(res,200,u?keyzInfo(u):{shop:KEYSTONE},{'Cache-Control':'no-store'});
 if(p==='keystone/buy'&&M==='POST'){ // one-time purchase; buying a higher hat later only costs the difference
  if(!u)return fail(res,401,'Log in first.');
  const t=String(b.tier||'').toLowerCase(),T=KEYSTONE[t];if(!T)return fail(res,400,'Choose the Bronze, Silver or Gold hat.');
  const have=u.keystone?TIERS.indexOf(u.keystone):-1,want=TIERS.indexOf(t);
  if(want<=have)return fail(res,400,want===have?'You already own the '+cap(t)+' Hat.':'You already own a better hat.');
  const cost=T.price-(have>=0?KEYSTONE[u.keystone].price:0);
  if((u.keyz||0)<cost)return fail(res,400,'You need '+cost+' Keyz for this and you have '+(u.keyz||0)+'.');
  u.keyz=(u.keyz||0)-cost;u.keystone=t;u.keystoneAt=Date.now();save();
  return send(res,200,{user:self(u),cost});
 }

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
  if(!um[2]&&M==='GET')return send(res,200,{profile:{name:t.name,id:t.id,joined:t.created,role:isOwner(t)?'Owner':isMod(t)?'Moderator':'',tier:t.keystone||'',founder:isFounder(t),games:db.games.filter(g=>g.by===t.name).slice().reverse().slice(0,24).map(pub)}});
 }
 if(p.startsWith('admin/')){ // everything here is checked on the server: hiding the panel in the page is not what protects it
  if(!isStaff(u))return fail(res,403,'Staff only.');
  if(p==='admin/overview'&&M==='GET'){
   const bans=Object.values(db.bans).filter(x=>getBan(db.bans,x.name)).sort((a,c)=>c.at-a.at),rs=db.reports.slice().reverse();
   return send(res,200,{open:rs.filter(r=>r.status==='open').slice(0,100),closed:rs.filter(r=>r.status!=='open').slice(0,20),bans,mods:db.mods.map(n=>db.users[n]?db.users[n].name:n),log:db.modlog.slice(-40).reverse()});
  }
  { const pm=p.match(/^admin\/player\/(\w+)(\/messages)?$/); // everything about one player (staff). Private DMs: owner only, and every look is written to the mod log.
   if(pm&&M==='GET'){
    const t=db.users[pm[1].toLowerCase()];if(!t)return fail(res,404,'No player with that username.');
    const k=t.name.toLowerCase();
    if(pm[2]){
     if(!isOwner(u))return fail(res,403,'Only the owner can read private messages.');
     const chats=Object.keys(db.chats||{}).filter(x=>x.split('|').includes(k)).map(x=>{const l=db.chats[x]||[];return{with:x.split('|').find(n=>n!==k)||k,count:l.length,last:l.length?l[l.length-1].at:0,messages:l.slice(-30)}}).sort((a,c)=>c.last-a.last).slice(0,25);
     logMod(u.name,'Read private messages',t.name,chats.length+' conversation(s)');save();
     return send(res,200,{chats},{'Cache-Control':'no-store'});
    }
    const kz=t.kz&&t.kz.day===utcDay()?t.kz:null,ban=getBan(db.bans,t.name),ls=online.get(k)||0;
    const played=db.games.map(g=>{const e=g.board&&g.board[k];return e?{id:g.id,name:g.name,by:g.by,secs:Math.round(e.secs||0),last:e.last||0}:null}).filter(Boolean).sort((a,c)=>c.last-a.last).slice(0,60);
    const reports=db.reports.filter(r=>String(r.type==='game'?r.owner:r.target).toLowerCase()===k).slice(-15).reverse().map(r=>({type:r.type,about:r.type==='game'?r.target:'',by:r.by,reason:r.reason,details:r.details,status:r.status,at:r.at}));
    const history=db.modlog.filter(l=>String(l.target).toLowerCase()===k).slice(-30).reverse();
    return send(res,200,{player:{name:t.name,id:t.id,joined:t.created,born:t.born,kid:isKid(t),role:isOwner(t)?'Owner':isMod(t)?'Moderator':'',online:Date.now()-ls<30000,lastSeen:ls,
     keyz:t.keyz||0,tier:t.keystone||'',tierAt:t.keystoneAt||0,daily:keyzDaily(t),today:{games:kz?Object.values(kz.secs).filter(x=>x>=KEYZ_SECS).length:0,need:keyzNeed(t),paid:!!(kz&&kz.paid)},
     friends:t.friends||[],ban:ban?{reason:ban.reason||'',until:ban.until||0,by:ban.by||''}:null,
     created:db.games.filter(g=>g.by===t.name).map(g=>({id:g.id,name:g.name,plays:g.plays||0})),
     played,reports,history,chat:(db.gchat||[]).filter(x=>x.from.toLowerCase()===k).slice(-100).reverse()}},{'Cache-Control':'no-store'});
   }
  }
  if(p==='admin/automod/scan'&&M==='POST'){ // check every game that the bot has not looked at yet (b.all rechecks all of them)
   let scanned=0,filed=0;for(const g of db.games){if(!b.all&&g.am!==undefined)continue;scanned++;filed+=autoModScan(g)}
   save();return send(res,200,{scanned,filed});
  }
  if(p==='admin/players'&&M==='GET'){ // every registered username, for the Players tab. Only public-ish fields: never passwords, salts or birth years.
   const players=Object.values(db.users).sort((a,c)=>a.id-c.id).map(x=>({name:x.name,id:x.id,joined:x.created,role:isOwner(x)?'Owner':isMod(x)?'Moderator':'',banned:!!getBan(db.bans,x.name)}));
   return send(res,200,{players,total:players.length},{'Cache-Control':'no-store'});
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
  if(p==='admin/keyz'&&M==='POST'){
   if(!isOwner(u))return fail(res,403,'Only the owner can give Keyz.');
   const t=db.users[String(b.name||'').trim().toLowerCase()];if(!t)return fail(res,404,'No user with that username.');
   const n=Math.trunc(+b.amount);if(!isFinite(n)||n===0||Math.abs(n)>100000)return fail(res,400,'Enter a whole number of Keyz that is not 0.');
   t.keyz=Math.max(0,(t.keyz||0)+n);logMod(u.name,n>0?'gave Keyz':'took Keyz',t.name,String(Math.abs(n)));save();return send(res,200,{ok:1,keyz:t.keyz});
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
  const name=String(b.name||'').trim().slice(0,30),world=b.world?cleanWorld(b.world):null,code='';
  if(!world)return fail(res,400,'That Workshop game is invalid or too large (250 KB max).');
  if(!name)return fail(res,400,'Give your game a name.');
   let tb=null;if(b.thumb){tb=thumbBuf(b.thumb);if(!tb)return fail(res,400,'That thumbnail image is not valid.')}
  const g={id:crypto.randomBytes(6).toString('hex'),name,by:u.name,genre:String(b.genre||'Adventure').slice(0,20),desc:String(b.desc||'').trim().slice(0,140)||'No description yet.',plays:0,code,world,reports:0,created:Date.now()};
  if(tb){try{fs.writeFileSync(thumbPath(g.id),tb);g.thumb=true;g.thumbAt=Date.now()}catch(e){console.error('thumb save failed',e)}}
  db.games.push(g);autoModScan(g);save();return send(res,200,{game:pub(g)});
 }
 let m=p.match(/^games\/(\w+)(?:\/(play|report|servers|ping|leaderboard|thumb|bans|edit|music)(?:\/(\w+))?)?$/);
 if(m){
  const g=db.games.find(x=>x.id===m[1]);if(!g)return fail(res,404,'That game does not exist.');
  if(m[3]&&m[2]!=='bans')return fail(res,404,'Not found.');
  if(m[2]==='bans'){ // game bans: only the creator and GRIDBOUND staff
   if(!canManageGame(u,g))return fail(res,403,'Only the creator of this game can manage its bans.');
   if(M==='GET')return send(res,200,{bans:Object.values(g.bans||{}).filter(x=>getBan(g.bans,x.name))});
   if(M==='POST'){const until=parseDur(b.duration);if(until===null)return fail(res,400,'Choose how long the ban lasts.');const er=gameBanUser(u,g,b.name,until,b.reason);if(er)return fail(res,400,er);return send(res,200,{ok:1})}
   if(M==='DELETE'&&m[3]){const k=m[3].toLowerCase();if(!g.bans||!g.bans[k])return fail(res,404,'That player is not banned from this game.');delete g.bans[k];save();return send(res,200,{ok:1})}
  }
 if(m[2]==='music'&&M==='GET'){
   if(!g.music)return fail(res,404,'No music.');
   return fs.readFile(musicPath(g.id),(e,d)=>{if(e){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':'audio/mpeg','Content-Length':d.length,'Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});res.end(d)});
  }
  if(m[2]==='music'&&M==='POST'){ // the creator adds, replaces or removes the game's background music; GRIDBOUND staff can remove it
   if(!u)return fail(res,401,'Log in first.');
   const own=u.name===g.by;
   if(b.remove){if(!own&&!isStaff(u))return fail(res,403,'Only the creator can change the music.');if(!own)logMod(u.name,'removed game music',g.name,'by '+g.by);fs.unlink(musicPath(g.id),()=>{});g.music=false;g.musicAt=Date.now();save();return send(res,200,{ok:1,game:pub(g)})}
   if(!own)return fail(res,403,'Only the creator can change the music.');
   if(limited(u.name,'gmusic',20,3600000))return fail(res,429,'You are changing music too fast. Try again later.');
   if(b.audio){const mb=musicBuf(b.audio);if(!mb)return fail(res,400,'That music file is not valid. Use an MP3 up to 3 MB.');try{fs.writeFileSync(musicPath(g.id),mb)}catch(e){return fail(res,500,'Could not save the music.')}g.music=true;g.musicAt=Date.now()}
   if(b.vol!==undefined){const v=+b.vol;if(isFinite(v))g.musicVol=Math.min(100,Math.max(5,Math.round(v)))}
   save();return send(res,200,{ok:1,game:pub(g)});
  }
  if(m[2]==='thumb'&&M==='GET'){
   if(!g.thumb)return fail(res,404,'No thumbnail.');
   return fs.readFile(thumbPath(g.id),(e,d)=>{if(e){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});res.end(d)});
  }
  if(m[2]==='thumb'&&M==='POST'){
   if(!u||u.name!==g.by)return fail(res,403,'Only the creator can change the thumbnail.');
   const tb=thumbBuf(b.thumb);if(!tb)return fail(res,400,'That thumbnail image is not valid.');
   try{fs.writeFileSync(thumbPath(g.id),tb)}catch(e){return fail(res,500,'Could not save the thumbnail.')}
   g.thumb=true;g.thumbAt=Date.now();autoModScan(g);save();return send(res,200,{ok:1});
  }
  if(m[2]==='edit'&&M==='POST'){ // the creator changes their own published game. Plays, leaderboard and game bans are kept.
   if(!u||u.name!==g.by)return fail(res,403,'Only the creator can edit this game.');
   if(limited(u.name,'gedit',60,3600000))return fail(res,429,'You are saving too fast. Try again later.');
   const name=String(b.name||'').trim().slice(0,30);if(!name)return fail(res,400,'Give your game a name.');
   const old=g.world||{},parts=Array.isArray(b.parts)&&b.parts.length?b.parts:old.parts;
   const world=b.world&&typeof b.world==='object'?cleanWorld(b.world):cleanWorld({parts,script:b.script,html:b.html,css:b.css,settings:old.settings,teams:old.teams});
   if(!world)return fail(res,400,'Those changes are invalid or too large (250 KB max).');
   if(!world.parts.length)return fail(res,400,'A game needs at least one part.');
   let tb=null;if(b.thumb){tb=thumbBuf(b.thumb);if(!tb)return fail(res,400,'That thumbnail image is not valid.')}
   g.name=name;g.genre=String(b.genre||g.genre||'Adventure').slice(0,20);g.desc=String(b.desc||'').trim().slice(0,140)||'No description yet.';g.world=world;g.edited=Date.now();
   if(tb){try{fs.writeFileSync(thumbPath(g.id),tb);g.thumb=true;g.thumbAt=Date.now()}catch(e){console.error('thumb save failed',e)}}
   autoModScan(g);save();return send(res,200,{game:pub(g)});
  }
  if(m[2]==='leaderboard'&&M==='GET'){
   const l=Object.values(g.board||{}).sort((a,c)=>c.secs-a.secs).slice(0,10).map(x=>({name:x.name,secs:Math.round(x.secs)}));
   const times={};for(const n of String(url.searchParams.get('names')||'').split(',').slice(0,30)){const e=(g.board||{})[n.trim().toLowerCase()];if(e)times[e.name]=Math.round(e.secs)} // time played for the players currently on screen
   return send(res,200,{board:l,times});
  }
  if(m[2]==='ping'&&M==='POST'){ // time played: counted by the server from the gaps between pings, so it can't be faked
   if(!u)return fail(res,401,'Log in to be on the leaderboard.');
   if(limited(u.name,'ping'+g.id,6,60000))return fail(res,429,'Slow down.');
   g.board=g.board||{};const k=u.name.toLowerCase(),e=g.board[k]||(g.board[k]={name:u.name,secs:0,last:0}),n=Date.now();
   const gap=e.last?(n-e.last)/1000:0;if(gap>=5)e.secs+=Math.min(gap,35);e.last=n;
   let earned=0;
   if(gap>=5&&gap<=45&&g.by!==u.name){const kz=keyzToday(u);kz.secs[g.id]=(kz.secs[g.id]||0)+gap;
    if(!kz.paid&&Object.values(kz.secs).filter(x=>x>=KEYZ_SECS).length>=keyzNeed(u)){kz.paid=true;earned=keyzDaily(u);u.keyz=(u.keyz||0)+earned}}
   save();
   return send(res,200,{ok:1,earned,keyz:u.keyz||0});
  }
  if(m[2]==='servers'){
   if(M==='GET')return send(res,200,{servers:[...rooms.values()].filter(r=>r.gameId===g.id&&!r.priv).map(r=>({id:r.id,host:r.host,players:r.clients.size,max:r.max,names:[...r.clients].map(c=>c.name)}))});
   if(M==='POST'){
    if(!u)return fail(res,401,'Log in to start a server.');
    if(getBan(g.bans,u.name))return fail(res,403,'You are banned from this game.');
    if(!g.world)return fail(res,400,'This game has no playable content yet.');
    if(b.code){ // join a private room with its code
     if(limited(u.name,'rcode',15,600000))return fail(res,429,'Too many tries. Wait a few minutes and try again.');
     const cd=String(b.code).toUpperCase().replace(/[^A-Z0-9]/g,''),r=[...rooms.values()].find(x=>x.priv&&x.code===cd&&x.gameId===g.id);
     if(!r)return fail(res,404,'No private room has that code.');
     return send(res,200,{id:r.id,code:r.code});
    }
    if([...rooms.values()].filter(r=>r.host===u.name).length>=2)return fail(res,400,'You already have 2 servers running.');
    if(rooms.size>=500)return fail(res,503,'Too many servers are running. Try again soon.');
    const r={id:crypto.randomBytes(5).toString('hex'),gameId:g.id,host:u.name,max:8,clients:new Set(),empty:Date.now(),priv:b.private===true};
    if(r.priv){do{r.code=roomCode()}while([...rooms.values()].some(x=>x.code===r.code))}
    rooms.set(r.id,r);return send(res,200,{id:r.id,code:r.code||''});
   }
  }
  if(!m[2]&&M==='GET'){
   const gb=u&&getBan(g.bans,u.name);
   if(gb)return send(res,200,{game:Object.assign(pub(g),{playable:false,banned:{until:gb.until,reason:gb.reason}})}); // banned players never receive the game's code or world
   return send(res,200,{game:Object.assign(pub(g),{world:g.world,mine:!!u&&u.name===g.by,canManage:canManageGame(u,g)})});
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
  if(!m[2]&&M==='DELETE'){if(!u||(u.name!==g.by&&!isStaff(u)))return fail(res,403,'You can only delete your own games.');if(u.name!==g.by)logMod(u.name,'deleted game',g.name,'by '+g.by);db.games=db.games.filter(x=>x!==g);fs.unlink(thumbPath(g.id),()=>{});fs.unlink(musicPath(g.id),()=>{});save();return send(res,200,{ok:1})}
 }
 if(p.startsWith('friends')||p.startsWith('chat')||p.startsWith('blocks')){
  if(!u)return fail(res,401,'Log in first.');
  if(p==='friends'&&M==='GET')return send(res,200,{friends:u.friends.map(n=>({name:n,mutual:mutual(u,n),kid:kidName(n)}))});
  if(p==='friends'&&M==='POST'){
   const o=db.users[String(b.name||'').trim().toLowerCase()];
   if(!o)return fail(res,404,'No user with that username.');
   if(o===u)return fail(res,400,'You cannot add yourself.');
   if(hasBlocked(o,u.name))return fail(res,400,'You cannot add that player.');
   if(hasBlocked(u,o.name))return fail(res,400,'You have blocked that player. Unblock them in Settings first.');
   if(u.friends.includes(o.name))return fail(res,400,'Already in your friends list.');
   u.friends.push(o.name);save();return send(res,200,{ok:1});
  }
  if(p==='blocks'&&M==='GET')return send(res,200,{blocked:(u.blocked||[]).slice()});
  if(p==='blocks'&&M==='POST'){ // block a player: you no longer see their game chat, and you are no longer friends
   const o=db.users[String(b.name||'').trim().toLowerCase()];
   if(!o)return fail(res,404,'No user with that username.');
   if(o===u)return fail(res,400,'You cannot block yourself.');
   if(isStaff(o))return fail(res,400,'You cannot block GRIDBOUND staff. Use Report if there is a problem.');
   u.blocked=u.blocked||[];if(!hasBlocked(u,o.name))u.blocked.push(o.name);
   u.friends=u.friends.filter(n=>n.toLowerCase()!==o.name.toLowerCase());o.friends=(o.friends||[]).filter(n=>n.toLowerCase()!==u.name.toLowerCase());
   save();return send(res,200,{ok:1});
  }
  m=p.match(/^blocks\/(\w+)$/);
  if(m&&M==='DELETE'){u.blocked=(u.blocked||[]).filter(n=>n.toLowerCase()!==m[1].toLowerCase());save();return send(res,200,{ok:1})}
  m=p.match(/^friends\/(\w+)$/);
  if(m&&M==='DELETE'){u.friends=u.friends.filter(n=>n.toLowerCase()!==m[1].toLowerCase());save();return send(res,200,{ok:1})}
  m=p.match(/^chat\/(\w+)$/);
  if(m){
   if(isKid(u)||kidName(m[1]))return fail(res,403,'Direct messages are not available when a player is under 13. Use the game chat instead.');
   if(hasBlocked(u,m[1])||hasBlocked(db.users[m[1].toLowerCase()],u.name))return fail(res,403,'You cannot message that player.');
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
const rooms=new Map(); // id -> {id,gameId,host,max,clients:Set,empty,priv,code}
const roomCode=()=>{const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let s='';for(const x of crypto.randomBytes(6))s+=A[x%32];return s}; // 6 letters and numbers, no look-alikes
// ---- AutoMod bot: reads new and edited games and in-game chat, and files reports for staff to act on. It never bans, hides or deletes anything by itself. ----
const AM_BRANDS=/\b(roblox|minecraft|mojang|fortnite|among\s*us|pok[eé]mon|pikachu|nintendo|super\s*mario|mario\s*kart|zelda|sonic\s+the\s+hedgehog|disney|marvel|pixar|spongebob|hello\s*kitty|legos?|five\s+nights\s+at\s+freddy'?s|fnaf|poppy\s+playtime|call\s+of\s+duty|grand\s+theft\s+auto|gta|geometry\s+dash|subway\s+surfers|temple\s+run|angry\s+birds|clash\s+royale|brawl\s+stars|genshin)\b/gi;
function amFlagged(text,kid){ // the words the chat filter would hide in this text
 text=String(text||'');const out=filterChat(text,kid);if(out===text)return[];
 const w=new Set();for(const m of text.matchAll(/\S+/g)){for(let i=m.index;i<m.index+m[0].length;i++)if(out[i]!==text[i]){w.add(m[0].slice(0,30));break}}
 return[...w].slice(0,6)}
function amChunks(code){ // quoted strings and comments only, so ordinary code is never read as words
 const a=[];for(const m of String(code||'').matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n]){3,200}?)\1|\/\/[^\n]{3,200}|\/\*[\s\S]{3,400}?\*\//g)){a.push(m[2]||m[0]);if(a.length>=2000)break}return a}
const amSigs=new Map(); // game id + edit time -> set of part fingerprints
function amParts(g){const key=g.id+':'+(g.edited||g.created),c=amSigs.get(key);if(c)return c;
 const s=new Set(((g.world&&g.world.parts)||[]).map(x=>[x.type,(x.pos||[]).map(n=>Math.round(n)).join(','),(x.size||[]).map(n=>Math.round(n)).join(','),x.color].join('|')));amSigs.set(key,s);return s}
function amThumb(g){if(!g.thumb)return'';if(g.th&&g.th.at===g.thumbAt)return g.th.h;try{const h=crypto.createHash('sha1').update(fs.readFileSync(thumbPath(g.id))).digest('hex');g.th={at:g.thumbAt,h};return h}catch(e){return''}}
function autoModScan(g){ // returns how many new reports it filed
 const w=g.world||{},off=[],ip=[],dup=[];
 const addOff=(where,words)=>{if(words.length)off.push(where+': '+words.join(', '))};
 addOff('name',amFlagged(g.name,true));addOff('description',amFlagged(g.desc,true));
 for(const p of (w.parts||[]).slice(0,500))if(p.name)addOff('part "'+String(p.name).slice(0,20)+'"',amFlagged(p.name,true));
 const hud=String(w.html||'').replace(/<[^>]*>/g,'\n').split('\n').map(x=>x.trim()).filter(x=>x.length>2).slice(0,500);
 for(const t of hud)addOff('HUD text',amFlagged(t,false));
 for(const t of ((w.teams&&w.teams.list)||[]))addOff('team name',amFlagged(t.name,true));
 for(const t of amChunks(w.script))addOff('script text',amFlagged(t,false));
 for(const t of amChunks(w.css))addOff('CSS text',amFlagged(t,false));
 const seen=new Set();for(const [where,txt] of [['name',g.name],['description',g.desc],['HUD text',hud.join(' ')],...(w.parts||[]).slice(0,500).filter(p=>p.name).map(p=>['part name',p.name])]){for(const m of String(txt||'').matchAll(AM_BRANDS)){const b=m[0].toLowerCase();if(!seen.has(b)){seen.add(b);ip.push(m[0]+' (in '+where+')')}}}
 const mine=amParts(g),script=String(w.script||'').replace(/\s+/g,''),th=amThumb(g);
 for(const o of db.games){ // only games that existed first and belong to someone else, so the original is never flagged
  if(o.id===g.id||o.by===g.by||!(o.created<g.created))continue;
  const ow=o.world||{};
  if(script.length>=200&&script===String(ow.script||'').replace(/\s+/g,'')){dup.push('Gameplay script is identical to "'+o.name+'" by '+o.by);continue}
  if(mine.size>=8){const os=amParts(o);if(os.size>=8){let hit=0;for(const x of mine)if(os.has(x))hit++;const j=hit/(mine.size+os.size-hit);if(j>=0.85){dup.push(Math.round(j*100)+'% of the map matches "'+o.name+'" by '+o.by);continue}}}
  if(th&&th===amThumb(o))dup.push('Same thumbnail image as "'+o.name+'" by '+o.by)
 }
 const sig=[off.length?off.join('|'):'',ip.join('|'),dup.join('|')].join('##');
 if(g.am===sig)return 0; // nothing new since last time (including anything staff already dealt with)
 g.am=sig;let n=0;
 const file=(reason,list)=>{if(!list.length)return;addReport({type:'game',targetId:g.id,target:g.name,owner:g.by,by:'AutoMod',reason,details:list.slice(0,6).join(' \u00b7 ').slice(0,300)});n++};
 file('Offensive content',off);file('Possible copied brand or character',ip);file('Possible stolen content',dup);
 return n}
function autoModChat(c,room,text){ // strong language in game chat becomes one report per player per hour
 const hits=amFlagged(text,false);if(!hits.length)return;
 const k=c.name.toLowerCase(),now=Date.now();if(isStaff(db.users[k]))return;
 if(db.reports.some(r=>r.by==='AutoMod'&&r.type==='player'&&String(r.target).toLowerCase()===k&&r.status==='open'&&now-r.at<36e5))return;
 const g=db.games.find(x=>x.id===room.gameId);
 addReport({type:'player',target:c.name,by:'AutoMod',reason:'Offensive language in chat',details:('In "'+(g?g.name:'a game')+'": '+text).slice(0,300)})}
const GCHAT_MAX=5000,GCHAT_DAYS=30; // recent in-game chat kept for moderation: newest 5,000 messages, nothing older than 30 days
function logGameChat(c,room,text){
 const g=db.games.find(x=>x.id===room.gameId),a=db.gchat=db.gchat||[],now=Date.now();
 a.push({at:now,from:c.name,gid:room.gameId,game:g?g.name:'(deleted game)',text,kid:!!c.kid});
 if(a.length>GCHAT_MAX)a.splice(0,a.length-GCHAT_MAX);
 if(a.length&&now-a[0].at>GCHAT_DAYS*864e5){const i=a.findIndex(x=>now-x.at<=GCHAT_DAYS*864e5);a.splice(0,i<0?a.length:i)}
 save()
}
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
  if(m.type==='send'){if(JSON.stringify(m.data===undefined?null:m.data).length>2000)continue;
   if(m.data&&typeof m.data==='object'&&m.data.team!==undefined){ // a player changed team (a team button was pressed)
    const gg=db.games.find(x=>x.id===room.gameId),tl=gg&&gg.world&&gg.world.teams&&gg.world.teams.list,ti=m.data.team;
    if(!tl||!Number.isInteger(ti)||!(ti>=0&&ti<tl.length)||now-(c.tchg||0)<700)continue;c.tchg=now;c.team=ti;m.data={team:ti};
   }
   if(m.data&&typeof m.data==='object'&&m.data.hit!==undefined){ // a weapon hit: the target must be in this room, damage is capped, and nobody can send more than 12 a second
    const v=String(m.data.hit),dm=Math.min(60,Math.round(+m.data.d||0));
    if(dm<1||!room.clients.size||![...room.clients].some(o=>o!==c&&o.name===v))continue;
    c.hits=(c.hits||[]).filter(x=>now-x<1000);if(c.hits.length>=12)continue;c.hits.push(now);
    m.data={hit:v,d:dm,w:String(m.data.w||'').slice(0,10)};
   }for(const o of room.clients)if(o!==c)wsSend(o,{type:'msg',from:c.name,data:m.data})}
  else if(m.type==='chat'){
   const t=String(m.text||'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,200);if(!t)continue;
   if(c.kid&&t[0]==='/'){sysTo(c,'Commands are not available for players under 13.');continue}
   if(t[0]==='/'){runCmd(c,room,t);continue} // commands are not part of the 6-per-10-seconds chat limit (the 40-per-second flood limit above still applies)
   c.ct=(c.ct||[]).filter(x=>now-x<10000); // at most 6 messages every 10 seconds
   if(c.ct.length>=6){wsSend(c,{type:'error',error:'You are sending messages too fast.'});continue}
   c.ct.push(now);
   const mu=room.muted&&room.muted.get(c.name.toLowerCase());if(mu!==undefined&&(mu===0||mu>now)){sysTo(c,'You are muted on this server.');continue}
   const kidTxt=filterChat(t,true),stdTxt=FILTER_ALL?filterChat(t,false):t; // under-13s always get the strict version, whoever wrote the message
   if(c.kid&&kidTxt!==t&&!/[a-z0-9]/i.test(kidTxt)){sysTo(c,'That message was hidden by the chat filter.');continue}
   if(c.kid&&kidTxt!==t)sysTo(c,'Some words were hidden by the chat filter.');
   logGameChat(c,room,t); // staff can review recent game chat in the admin panel
   autoModChat(c,room,t);
   for(const o of room.clients){if(hasBlocked(db.users[String(o.name).toLowerCase()],c.name))continue;wsSend(o,{type:'chat',from:c.name,text:c.kid||o.kid?kidTxt:stdTxt})} // players you blocked never reach you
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
 if(k==='announce'){const x=a.join(' ').trim();if(!x)return say('Usage: /announce message');for(const o of room.clients)sysTo(o,'ANNOUNCEMENT: '+(o.kid?filterChat(x,true):x));return}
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
 const c={socket,name:u.name,buf:Buffer.alloc(0),n:0,t:Date.now(),kid:isKid(u),tier:u.keystone||'',founder:isFounder(u)};
 const room=rooms.get(url.searchParams.get('room'));
 if(!room){wsSend(c,{type:'error',error:'That server no longer exists.'});return wsClose(c)}
 const rg=db.games.find(x=>x.id===room.gameId);
 if(rg&&getBan(rg.bans,u.name)){wsSend(c,{type:'error',error:'You are banned from this game.'});return wsClose(c)}
 if(room.clients.size>=room.max){wsSend(c,{type:'error',error:'That server is full.'});return wsClose(c)}
 for(const o of [...room.clients])if(o.name===u.name){room.clients.delete(o);wsSend(o,{type:'error',error:'You joined from another tab.'});wsClose(o)}
 { const tl=rg&&rg.world&&rg.world.teams&&rg.world.teams.list; // games with teams put each new player on the smallest team
  if(tl&&tl.length){const cnt=tl.map(()=>0);for(const o of room.clients)if(o.team!=null&&cnt[o.team]!=null)cnt[o.team]++;c.team=cnt.indexOf(Math.min(...cnt))}
 }
 room.clients.add(c);room.empty=0;
 wsSend(c,{type:'init',team:c.team,teams:Object.fromEntries([...room.clients].filter(x=>x.team!=null).map(x=>[x.name,x.team])),you:u.name,players:[...room.clients].map(x=>x.name),kid:c.kid,founders:[...room.clients].filter(x=>x.founder).map(x=>x.name),tiers:Object.fromEntries([...room.clients].filter(x=>x.tier).map(x=>[x.name,x.tier]))});
 for(const o of room.clients)if(o!==c)wsSend(o,{type:'join',player:u.name,tier:c.tier,founder:c.founder,team:c.team});
 socket.on('data',d=>{c.buf=Buffer.concat([c.buf,d]);if(c.buf.length>10000)return wsClose(c);wsParse(c,room)});
 const gone=()=>{if(room.clients.delete(c)){for(const o of room.clients)wsSend(o,{type:'leave',player:u.name});if(!room.clients.size)room.empty=Date.now()}};
 socket.on('end',()=>socket.end());socket.on('close',gone);socket.on('error',gone);
});