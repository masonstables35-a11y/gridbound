(function(){
const $=s=>document.querySelector(s), view=$('#view');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let user=null,q='',chatWith=null,poll=null,cur=null;
async function api(m,u,b){
 const r=await fetch('/api/'+u,{method:m,headers:{'Content-Type':'application/json'},body:b?JSON.stringify(b):undefined});
 const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Something went wrong.');return j}
function toast(m,ms){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('show'),ms||2600)}
const panel=(t,b,l)=>`<section class="panel"><h2>${t}${l||''}</h2><div class="body">${b}</div></section>`;
const plays=n=>`${n} ${n===1?'play':'plays'}`;
const thumb=g=>g.thumb?`<div class="thumb"><img src="/api/games/${g.id}/thumb?v=${g.tv}" alt="" loading="lazy"></div>`:`<div class="thumb">${esc(g.name[0])}</div>`;
const gcard=g=>`<div class="card" tabindex="0" role="link" data-game="${g.id}">${thumb(g)}<b>${esc(g.name)}</b><small>${plays(g.plays)}</small></div>`;
const none=t=>`<p class="empty">${t}</p>`;
const needLogin=()=>panel('Log in required',`<p>Log in or create an account to use this page.</p><a class="btn" href="#signup">Sign up</a> <a class="btn" href="#login">Log in</a>`);
const srvHtml=l=>l.length?l.map(s=>`<div class="row"><div class="grow"><b>${esc(s.host)}'s server</b><br><small>${s.players} of ${s.max} players${s.names&&s.names.length?': '+s.names.map(esc).join(', '):''}</small></div>${s.players>=s.max?'<span>Full</span>':`<button class="btn small" data-join="${esc(s.id)}">Join</button>`}</div>`).join(''):none('No servers are running right now. Press PLAY to start one and other players can join you.');
const BUILD='2026-12-19 workshop-edit-teambuttons';
const serversPanel=(g,sv,err)=>g.playable?panel('More ways to play',
 `<p class="note" style="margin:0 0 8px">The big green PLAY button puts you in a live server with other players (up to 8 per server).</p>`+
 (user?'':`<p class="note">Log in to play with other people. <a href="#login">Log in</a> or <a href="#signup">sign up</a>. Until then, PLAY lets you try the game on your own.</p>`)+
 `<p><button class="btn" data-private="1">Start a private room</button> <button class="btn" data-solo="1">Play alone</button></p>
 <form class="adminform" id="codeform"><input type="text" id="roomcode" maxlength="8" placeholder="Room code" aria-label="Private room code" autocomplete="off" style="text-transform:uppercase"><button class="btn small">Join with a code</button></form>
 <p class="err" id="srvmsg">${err?esc(err):''}</p><p class="note" id="roomnote"></p><h3 class="srvh">Pick a server</h3><div id="srv">${srvHtml(sv)}</div><p><button class="btn small" data-host="1">Start a new public server</button></p><p class="note"><small>Site build ${BUILD}</small></p>`):'';
const num=n=>Number(n||0).toLocaleString();
const when=t=>new Date(t).toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'});
const ago=t=>{const s=Math.max(1,Math.round((Date.now()-t)/1000));return s<60?s+'s ago':s<3600?Math.round(s/60)+'m ago':s<86400?Math.round(s/3600)+'h ago':Math.round(s/86400)+'d ago'};
const untilTxt=b=>b.until?'until '+new Date(b.until).toLocaleString():'permanently';
const roleOf=u=>u.owner?'Owner':u.staff?'Moderator':'';
const badge=r=>r?` <span class="badge">${esc(r)}</span>`:'';
const founderBadge=f=>f?' <span class="badge founder" title="Joined before the 2027 release">Founder</span>':'';
const cap=x=>x?x[0].toUpperCase()+x.slice(1):'';
const TIERCOL={bronze:['#cd7f32','#6b3d12'],silver:['#dfe5ee','#5f6b7c'],gold:['#ffd23f','#9a6a00']};
const keySym=(t,big)=>TIERCOL[t]?`<svg class="ksym${big?' big':''}" viewBox="0 0 20 20" role="img" aria-label="${cap(t)} Keystone Society member"><title>${cap(t)} Keystone Society</title><path d="M3 2.5h14L14 17.5H6z" fill="${TIERCOL[t][0]}" stroke="${TIERCOL[t][1]}" stroke-width="1.5" stroke-linejoin="round"/>${t==='gold'?'<path d="M10 4.6l1.2 2.5 2.7.4-2 1.9.5 2.7L10 10.8 7.6 12.1l.5-2.7-2-1.9 2.7-.4z" fill="#fff6c8" stroke="#9a6a00" stroke-width=".7" stroke-linejoin="round"/>':`<circle cx="10" cy="8" r="1.7" fill="${TIERCOL[t][1]}"/><path d="M9.2 9h1.6l.5 4H8.7z" fill="${TIERCOL[t][1]}"/>`}</svg>`:'';
const REASONS=['Inappropriate content','Harassment or bullying','Cheating or exploits','Scam or impersonation','Spam','Other'];
const DUR='<option value="1h">1 hour</option><option value="1d">1 day</option><option value="7d">7 days</option><option value="30d">30 days</option><option value="perm">Permanent</option>';
const statBar=s=>`<section class="statbar" aria-label="Site stats"><div>Total Number of Registered Accounts: <b id="cntReg">${num(s.accounts)}</b></div><div><span class="live" aria-hidden="true"></span>Players Online: <b id="cntOn">${num(s.online)}</b></div></section>`;
const newsPanel=n=>panel('GRIDBOUND News',`<p id="newsBody" class="newsText${n.text?'':' empty'}">${n.text?esc(n.text):'No news yet.'}</p>`+(user&&user.owner?`<form id="nf" class="form"><label for="nt">Update the news</label><textarea id="nt" rows="3" maxlength="600">${esc(n.text||'')}</textarea><p class="err" id="nerr"></p><button class="btn small green">Post news</button></form>`:''));
const banRow=(b,attr)=>`<div class="row"><div class="grow"><b>${esc(b.name)}</b> <small>banned ${untilTxt(b)}${b.by?' by '+esc(b.by):''}</small>${b.reason?`<br><small>${esc(b.reason)}</small>`:''}</div><button class="btn small" ${attr}="${esc(b.name)}">Unban</button></div>`;
const repRow=(r,open)=>{
 const tgt=r.type==='game'?`<a href="#game/${esc(r.targetId)}">${esc(r.target)}</a> <small>by ${esc(r.owner)}</small>`:`<a href="#profile/${esc(r.target)}">${esc(r.target)}</a>`,who=r.type==='game'?r.owner:r.target;
 return `<div class="row rep"><div class="grow"><span class="pill">${r.type==='game'?'Game':'Player'}</span> <b>${tgt}</b><br>Reason: <b>${esc(r.reason)}</b>${r.details?`<br><small>&ldquo;${esc(r.details)}&rdquo;</small>`:''}<br><small>Reported by ${esc(r.by)}${r.by==='AutoMod'?' <span class="badge">Bot</span>':''} &middot; ${ago(r.at)}${open?'':' &middot; '+esc(r.status)+(r.closedBy?' by '+esc(r.closedBy):'')}</small></div>`+
 (open?`<div class="acts"><button class="btn small" data-prefill="${esc(who)}">Ban ${r.type==='game'?'creator':'player'}</button>${r.type==='game'?`<button class="btn small" data-del="${esc(r.targetId)}" data-stay="1">Delete game</button>`:''}<button class="btn small green" data-rs="resolved" data-rid="${esc(r.id)}">Resolve</button><button class="btn small" data-rs="dismissed" data-rid="${esc(r.id)}">Dismiss</button></div>`:'')+`</div>`};
const dtm=t=>t?new Date(t).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'}):'never';
const dur=s=>s<60?s+' sec':s<3600?Math.round(s/60)+' min':(s/3600).toFixed(1)+' hours';
async function openPlayer(name){
 $('#plform').hidden=true;$('#plist').hidden=true;const d=$('#pdetail');d.hidden=false;d.innerHTML=none('Loading '+esc(name)+'...');
 let p;try{p=(await api('GET','admin/player/'+encodeURIComponent(name))).player}catch(e){d.innerHTML=`<p class="err">${esc(e.message)}</p><button class="btn small" data-pback="1">Back to players</button>`;return}
 const sec=(t,b)=>`<h3 class="srvh">${t}</h3>${b}`,list=(a,f,e)=>a.length?a.map(f).join(''):none(e);
 d.innerHTML=`<p><button class="btn small" data-pback="1">&larr; Back to players</button> <a class="btn small" href="#profile/${esc(p.name)}">Public profile</a> ${p.ban?'':`<button class="btn small" data-pban="${esc(p.name)}">Ban this player</button>`}</p>
 <h3 class="srvh" style="font-size:22px;margin-top:6px">${esc(p.name)}${badge(p.role)} ${p.online?'<span class="pill">Online now</span>':''} ${p.kid?'<span class="pill">Under 13</span>':''} ${p.ban?'<span class="pill">Banned</span>':''}</h3>
 <div class="row"><span class="grow">Account ID</span><b>${p.id}</b></div>
 <div class="row"><span class="grow">Joined</span><b>${when(p.joined)}</b></div>
 <div class="row"><span class="grow">Birth year (private)</span><b>${esc(p.born)}</b></div>
 <div class="row"><span class="grow">Last seen</span><b>${p.online?'now':p.lastSeen?dtm(p.lastSeen):'not since the server last restarted'}</b></div>
 ${sec('Keyz and membership',`<div class="row"><span class="grow">Keyz balance</span><b>${num(p.keyz)}</b></div>
 <div class="row"><span class="grow">Keystone Society hat</span><b>${p.tier?esc(p.tier[0].toUpperCase()+p.tier.slice(1))+' (since '+when(p.tierAt)+')':'None'}</b></div>
 <div class="row"><span class="grow">Daily Keyz reward</span><b>${p.daily} a day</b></div>
 <div class="row"><span class="grow">Today</span><b>${p.today.paid?'Daily Keyz already collected':p.today.games+' of '+p.today.need+' games played for 5 min'}</b></div>`)}
 ${p.ban?sec('Current ban',`<p>${esc(p.ban.reason||'No reason given')}<br><small>By ${esc(p.ban.by)} &middot; ${p.ban.until?'until '+dtm(p.ban.until):'permanent'}</small></p>`):''}
 ${sec('Games played ('+p.played.length+')',list(p.played,g=>`<div class="row"><span class="grow"><a href="#game/${esc(g.id)}">${esc(g.name)}</a> <small>by ${esc(g.by)}</small></span><small>${dur(g.secs)} &middot; last played ${dtm(g.last)}</small></div>`,'No play time recorded on any game.'))}
 ${sec('Games they made ('+p.created.length+')',list(p.created,g=>`<div class="row"><span class="grow"><a href="#game/${esc(g.id)}">${esc(g.name)}</a></span><small>${num(g.plays)} plays</small></div>`,'Has not published any games.'))}
 ${sec('Friends ('+p.friends.length+')',p.friends.length?`<p>${p.friends.map(f=>`<button class="linkbtn" data-pview="${esc(f)}">${esc(f)}</button>`).join(', ')}</p>`:none('No friends added.'))}
 ${sec('Recent game chat',`<p class="note">Game chat is recorded as typed, for the newest 5,000 messages or 30 days, whichever is less. Only messages sent after this update went live appear.</p>`+list(p.chat,c=>`<div class="row"><span class="grow">${esc(c.text)}${c.kid?' <span class="pill">under 13</span>':''}</span><small>${esc(c.game)} &middot; ${dtm(c.at)}</small></div>`,'No recorded game chat.'))}
 ${sec('Reports about them ('+p.reports.length+')',list(p.reports,r=>`<div class="row"><span class="grow"><b>${esc(r.reason||'')}</b>${r.about?' on game '+esc(r.about):''}<br><small>${esc(r.details||'')}</small></span><small>${esc(r.status)} &middot; from ${esc(r.by)} &middot; ${dtm(r.at)}</small></div>`,'No reports.'))}
 ${sec('Staff actions on them',list(p.history,l=>`<div class="row"><span class="grow">${esc(l.action)}${l.detail?': '+esc(l.detail):''}</span><small>by ${esc(l.by)} &middot; ${dtm(l.at)}</small></div>`,'None.'))}
 ${user.owner?sec('Private messages',`<p class="note">Direct messages between friends. Opening them is recorded in the mod log.</p><div id="pdm"><button class="btn small" data-pdm="${esc(p.name)}">Read private messages</button></div>`):''}`}
async function loadDMs(name){
 const box=$('#pdm');if(!box)return;box.innerHTML=none('Loading...');
 try{const r=await api('GET','admin/player/'+encodeURIComponent(name)+'/messages');
  box.innerHTML=r.chats.length?r.chats.map(c=>`<details class="modlog"><summary>With ${esc(c.with)} (${c.count} messages, last ${dtm(c.last)})</summary>${c.messages.map(m=>`<div class="row"><span class="grow"><b>${esc(m.from)}:</b> ${esc(m.text)}</span><small>${dtm(m.at)}</small></div>`).join('')}</details>`).join(''):none('No private messages.')}
 catch(e){box.innerHTML=`<p class="err">${esc(e.message)}</p>`}}
let adminTab='mod',plAll=null;
function showAdminTab(t){adminTab=t;const m=$('#admMod'),p=$('#admPl');if(!m||!p)return;m.hidden=t!=='mod';p.hidden=t!=='players';document.querySelectorAll('.admtab').forEach(b=>{const on=b.dataset.atab===t;b.classList.toggle('on',on);b.setAttribute('aria-selected',on)});if(t==='players')loadPlayers()}
async function loadPlayers(){const box=$('#plist');if(!box)return;box.innerHTML=none('Loading players...');try{plAll=(await api('GET','admin/players')).players}catch(e){box.innerHTML=`<p class="err">${esc(e.message)}</p>`;return}drawPlayers()}
function drawPlayers(){const box=$('#plist');if(!box||!plAll)return;const f=($('#plq').value||'').trim().toLowerCase(),l=plAll.filter(p=>!f||p.name.toLowerCase().includes(f));$('#plcount').textContent=f?l.length+' of '+num(plAll.length)+' players':num(plAll.length)+' registered players';
 box.innerHTML=l.length?`<div class="replog">${l.slice(0,500).map(p=>`<div class="row"><span class="grow"><button class="linkbtn" data-pview="${esc(p.name)}"><b>${esc(p.name)}</b></button>${badge(p.role)}${p.banned?' <span class="pill">Banned</span>':''}</span><small>Account ID ${p.id} &middot; joined ${when(p.joined)} &middot; click for everything</small></div>`).join('')}</div>${l.length>500?`<p class="note">Showing the first 500. Search to narrow the list.</p>`:''}`:none('No players match that search.')}
function adminHtml(ad){
 if(ad.error)return panel('Admin Panel',`<p class="err">${esc(ad.error)}</p>`);
 const own=user.owner;
 return `<div class="admtabs" role="tablist" aria-label="Admin sections"><button class="admtab${adminTab==='mod'?' on':''}" role="tab" data-atab="mod">Moderation</button><button class="admtab${adminTab==='players'?' on':''}" role="tab" data-atab="players">Players</button></div><div id="admMod"${adminTab==='mod'?'':' hidden'}>`+panel('AutoMod Bot',`<p class="note" style="margin:0 0 8px">The bot checks every new or edited game and all game chat. Anything suspicious shows up in the Report Log below as a report from AutoMod. It never bans or deletes anything itself, so every decision is yours.</p><button class="btn small" data-amscan="">Scan games the bot hasn't checked yet</button> <button class="btn small" data-amscan="all">Re-scan every game</button>`)+panel('Admin Panel',`<h3 class="srvh">Ban a player</h3><form class="adminform" id="bf"><input type="text" id="bn" maxlength="20" placeholder="Username" aria-label="Username to ban" required><select id="bd" aria-label="Ban length">${DUR}</select><input type="text" id="br" maxlength="200" placeholder="Reason" aria-label="Ban reason"><button class="btn">Ban</button></form><p class="err" id="be"></p>
 <h3 class="srvh">Active bans (${ad.bans.length})</h3>${ad.bans.length?ad.bans.map(b=>banRow(b,'data-unban')).join(''):none('No one is banned right now.')}`+
 (own?`<h3 class="srvh">Moderators</h3><p class="note">Moderators get this same admin panel and report log, and admin commands in every game. Only you can add or remove them, post news, or ban a moderator.</p>${ad.mods.length?ad.mods.map(n=>`<div class="row"><span class="grow"><b>${esc(n)}</b></span><button class="btn small" data-rmmod="${esc(n)}">Remove</button></div>`).join(''):none('No moderators yet.')}<form class="adminform" id="modf"><input type="text" id="modn" maxlength="20" placeholder="Username to make a moderator" aria-label="Username to make a moderator" required><button class="btn green">Add moderator</button></form><p class="err" id="moderr"></p><h3 class="srvh">Give Keyz</h3><form class="adminform" id="kf"><input type="text" id="kn" maxlength="20" placeholder="Username" aria-label="Username to give Keyz to" required><input type="text" id="ka" inputmode="numeric" maxlength="7" placeholder="Amount (negative takes away)" aria-label="Amount of Keyz" required><button class="btn green">Give Keyz</button></form><p class="err" id="kerr"></p>`:'')+
 `<details class="modlog"><summary>Recent staff actions</summary>${ad.log.length?ad.log.map(l=>`<div class="row"><small class="grow"><b>${esc(l.by)}</b> ${esc(l.action)}${l.target?' <b>'+esc(l.target)+'</b>':''}${l.detail?' &ndash; '+esc(l.detail):''}</small><small>${ago(l.at)}</small></div>`).join(''):none('Nothing yet.')}</details>`)+
 panel('Report Log',(ad.open.length?`<div class="replog">${ad.open.map(r=>repRow(r,true)).join('')}</div>`:none('No open reports. Nice and quiet.'))+(ad.closed.length?`<details class="modlog"><summary>Recently closed (${ad.closed.length})</summary>${ad.closed.map(r=>repRow(r,false)).join('')}</details>`:''),`<span>${ad.open.length} open</span>`)+`</div><div id="admPl"${adminTab==='players'?'':' hidden'}>`+panel('Registered Players',`<form class="adminform" id="plform" onsubmit="return false"><input type="text" id="plq" maxlength="20" placeholder="Search usernames..." aria-label="Search usernames" autocomplete="off"><small id="plcount"></small></form><div id="plist"></div><div id="pdetail" hidden></div>`)+`</div>`}
function manageHtml(g,bans){
 return panel('Manage players',`<p class="note">You are an admin of this game. In a live server, type <b>/help</b> in the chat to see your admin commands (kick, ban, mute, announce and more).</p><form class="adminform" id="gbf"><input type="text" id="gbn" maxlength="20" placeholder="Username" aria-label="Username to ban from this game" required><select id="gbd" aria-label="Ban length">${DUR}</select><input type="text" id="gbr" maxlength="200" placeholder="Reason" aria-label="Ban reason"><button class="btn">Ban from this game</button></form><p class="err" id="gbe"></p>`+(bans.length?bans.map(b=>banRow(b,'data-gunban')).join(''):none('No one is banned from this game.')))}
function reportDialog(title,send){
 if(!user){toast('Log in to send a report.');return go('login')}
 const m=document.createElement('div');m.className='ws-modal';
 m.innerHTML=`<div class="ws-dlg" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3><div class="ws-row"><label for="rr">Reason</label><select id="rr">${REASONS.map(r=>`<option>${esc(r)}</option>`).join('')}</select></div><div class="ws-row"><label for="rd">Details (optional)</label><textarea id="rd" rows="3" maxlength="300"></textarea></div><p class="err" id="rerr"></p><div class="ws-acts"><button class="btn green" id="rsend">Send report</button><button class="btn" id="rcancel" type="button">Cancel</button></div></div>`;
 document.body.appendChild(m);const close=()=>{m.remove();document.removeEventListener('keydown',esc2)},esc2=e=>{if(e.key==='Escape')close()};
 document.addEventListener('keydown',esc2);m.addEventListener('click',e=>{if(e.target===m)close()});
 m.querySelector('#rcancel').onclick=close;m.querySelector('#rr').focus();
 m.querySelector('#rsend').onclick=async()=>{try{await send(m.querySelector('#rr').value,m.querySelector('#rd').value);close()}catch(x){m.querySelector('#rerr').textContent=x.message}};
}
const grid=l=>`<div class="grid">${l.map(gcard).join('')}</div>`;

const R={
async home(){
 const [gr,fr,st,ad]=await Promise.all([api('GET','games?sort=popular'),user?api('GET','friends').then(r=>r.friends):[],api('GET','stats').catch(()=>({accounts:0,online:0,news:{text:''}})),user&&user.staff?api('GET','admin/overview').catch(e=>({error:e.message})):null]);
 const gs=gr.games,f=gs[0];
 return statBar(st)+(ad?adminHtml(ad):'')+panel('Featured Game',f?`<div class="feat">${thumb(f)}<div class="info"><h3>${esc(f.name)}</h3><p>${esc(f.desc)}</p><div class="stats"><span>${plays(f.plays)}</span></div></div><button class="play" data-game="${f.id}">PLAY</button></div>`
  :none('No games yet. The first game published will be featured here.')+`<p><a class="btn green" href="${user?'#create':'#signup'}">${user?'Create a game':'Sign up to create a game'}</a></p>`)+
 panel('Popular Games',gs.length?grid(gs.slice(0,4)):none('Popular games will show up here.'),'<a href="#discover">See more &rarr;</a>')+
 `<div class="three">`+
 panel('Friends',!user?none('Log in to see your friends.'):fr.length?fr.slice(0,3).map(x=>`<div class="row"><div class="av"></div><span class="grow">${esc(x.name)}</span></div>`).join('')+`<p><a href="#friends">View all friends &rarr;</a></p>`:none('No friends added yet.')+`<p><a href="#friends">Find friends &rarr;</a></p>`)+
 panel('Account',user?`<div class="row"><div class="av"></div><div class="grow">${keySym(user.tier)}<b>${esc(user.name)}</b>${badge(roleOf(user))}${founderBadge(user.founder)}<br>Account ID ${user.id}<br>Keyz: <b>${num(user.keyz)}</b></div></div><p><a href="#account">My Games</a> &middot; <a href="#settings">Settings</a></p>`:`<div class="row"><div class="av"></div><div><b>Guest</b><br>Level 1</div></div><p><a class="btn small" href="#signup">Sign up</a> <a class="btn small" href="#login">Log in</a></p>`)+
 newsPanel(st.news)+`</div>`},
async discover(){
 const l=(await api('GET','games?q='+encodeURIComponent(q))).games;
 return panel('Discover'+(q?` &ndash; "${esc(q)}"`:''),l.length?grid(l):none(q?'No games match your search.':'No games have been published yet.'))},
async game(id){
 let g;try{g=cur=(await api('GET','games/'+id)).game}catch(e){return panel('Not found',none(esc(e.message)))}
 if(g.banned)return panel(esc(g.name),none('You are banned from this game '+untilTxt(g.banned)+'.'+(g.banned.reason?' Reason: '+esc(g.banned.reason):'')));
 let gb=[];if(g.canManage)try{gb=(await api('GET','games/'+id+'/bans')).bans}catch(e){}
 let sv=[],svErr='';if(g.playable)try{sv=(await api('GET','games/'+id+'/servers')).servers}catch(e){svErr='Could not load the server list: '+e.message}
 return panel(esc(g.name),`<div class="feat">${thumb(g)}<div class="info"><p>${esc(g.desc)}</p><p>By <a href="#profile/${esc(g.by)}">${esc(g.by)}</a> &middot; ${esc(g.genre)}</p><div class="stats"><span>${plays(g.plays)}</span></div></div><button class="play" data-play="1">PLAY</button></div><div id="stage"></div>
 <p>${g.mine?'<a class="btn small green" href="#edit/'+g.id+'">Edit my game</a> <label class="btn small">Change thumbnail<input type="file" accept="image/*" data-thumbfile hidden></label> <button class="btn small" data-del="'+g.id+'">Delete my game</button> ':(user&&user.staff?'<button class="btn small" data-del="'+g.id+'">Delete game (staff)</button> ':'')}<button class="btn small" data-report="${g.id}">Report this game</button></p>`)+serversPanel(g,sv,svErr)+(g.canManage?manageHtml(g,gb):'')},
async create(){
 if(!user)return needLogin();
 const mine=(await api('GET','games?by='+encodeURIComponent(user.name))).games;
 return panel('Build your game',`<div class="openws"><a class="bubble" href="#workshop">Open Workshop</a><p class="createlead">No coding needed! Place parts, drop in premade structures, press <b>Play</b> to try it out, then <b>Publish</b> when you are happy.</p></div>`)+
 `<details class="panel altscripts"><summary>Alternatively, use scripts to build your game</summary><div class="body"><p class="note" style="margin:0 0 6px">Already write code? Paste or drop your map, gameplay, HUD and CSS here instead of using the Workshop.</p><form class="form" id="cf"><label for="gn">Game name</label><input type="text" id="gn" maxlength="30" required>
 <label for="gg">Genre</label><select id="gg"><option>Adventure</option><option>Action</option><option>Racing</option><option>Puzzle</option><option>Simulation</option><option>Social</option></select>
 <label for="gt">Thumbnail (optional image from your computer)</label><input type="file" id="gt" accept="image/*">
 <label for="gd">Description</label><textarea id="gd" rows="2" maxlength="140"></textarea>
 <label class="drop" for="gf">Drop your HTML, JS and CSS files here, or click to choose<input id="gf" type="file" multiple accept=".html,.js,.css"></label>
 <label for="gm">Map script</label><textarea id="gm" rows="6" required></textarea>
 <label for="gc">Gameplay script</label><textarea id="gc" rows="6" ></textarea>
 <label for="gh">HUD (HTML)</label><textarea id="gh" rows="6" ></textarea>
 <label for="gs">HUD style (CSS)</label><textarea id="gs" rows="6" ></textarea>
 <p class="err" id="ce"></p><button class="btn green">Publish game</button></form></div></details>`+
 panel('Your games',mine.length?grid(mine):none('You have not published a game yet.'))},
async edit(id){
 if(!user)return needLogin();
 let g;try{g=(await api('GET','games/'+id)).game}catch(e){return panel('Not found',none(esc(e.message)))}
 if(!g.mine)return panel('Edit game',none('Only the creator can edit this game.'));
 const w=g.world||{},GEN=['Adventure','Action','Racing','Puzzle','Simulation','Social'];
 return panel('Edit '+esc(g.name),`<p><a class="btn green big" href="#workshop/${esc(g.id)}">Open in Workshop</a></p><p class="note" style="margin:0 0 10px">Change the map, game pieces, buttons, teams and settings visually. Or edit the scripts and details below.</p><form class="form" id="ef" data-id="${esc(g.id)}"><label for="gn">Game name</label><input type="text" id="gn" maxlength="30" required value="${esc(g.name)}">
 <label for="gg">Genre</label><select id="gg">${GEN.map(x=>`<option${x===g.genre?' selected':''}>${x}</option>`).join('')}</select>
 <label for="gt">New thumbnail (leave empty to keep the current one)</label><input type="file" id="gt" accept="image/*">
 <label for="gd">Description</label><textarea id="gd" rows="2" maxlength="140">${esc(g.desc==='No description yet.'?'':g.desc)}</textarea>
 <label class="drop" for="gf">Drop updated HTML, JS and CSS files here, or click to choose<input id="gf" type="file" multiple accept=".html,.js,.css"></label>
 <label for="gm">New map script (leave empty to keep the current map)</label><textarea id="gm" rows="6"></textarea>
 <p class="note">Your game currently has ${num((w.parts||[]).length)} parts. A new map script replaces all of them.</p>
 <label for="gc">Gameplay script</label><textarea id="gc" rows="8">${esc(w.script||'')}</textarea>
 <label for="gh">HUD (HTML)</label><textarea id="gh" rows="6">${esc(w.html||'')}</textarea>
 <label for="gs">HUD style (CSS)</label><textarea id="gs" rows="6">${esc(w.css||'')}</textarea>
 <p class="err" id="ee2"></p><button class="btn green">Save changes</button> <a class="btn" href="#game/${esc(g.id)}">Cancel</a></form>`)},
async workshop(id){
 wsEdit=null;
 if(id){ // open one of your published games in the Workshop
  if(!user)return needLogin();
  let g;try{g=(await api('GET','games/'+id)).game}catch(e){return panel('Workshop',none(esc(e.message)))}
  if(!g.mine)return panel('Workshop',none('Only the creator can edit this game.'));
  wsEdit=g;return panel('Editing: '+esc(g.name),'<div id="ws-host"></div>');
 }
 return panel('Workshop','<div id="ws-host"></div>')},
async shop(){
 let k=null;try{k=await api('GET','keyz')}catch(e){}
 if(!k||!k.shop)return panel('Shop',none('The shop could not load. Check your connection and refresh the page.'));
 const order=['bronze','silver','gold'],own=user?user.tier:'',have=order.indexOf(own);
 const kp=user?`<p>You have <b>${num(k.keyz)}</b> Keyz.</p><p>Earn <b>${k.daily}</b> Keyz every day by playing <b>${k.need}</b> different games made by other players for <b>${k.mins}</b> minutes each. Today: <b>${k.games} of ${k.need}</b> games done${k.paid?' &ndash; today&rsquo;s Keyz are collected!':'.'}</p><p class="note"><small>A new day starts at midnight UTC. Keep the game window open and click into it while you play.</small></p>`
  :none('Log in to earn Keyz and join the Keystone Society.')+`<p><a class="btn small" href="#login">Log in</a> <a class="btn small" href="#signup">Sign up</a></p>`;
 const cards=order.map((t,i)=>{
  const T=k.shop[t],price=T.price-(have>=0?k.shop[own].price:0),sym='a '+t+' keystone symbol next to your name on your profile and in games';
  const perks=[t==='gold'?'A gold star keystone symbol, different from the others in games':cap(t)+' keystone symbol next to your name on your profile and in games'].concat([T.mult+'x Keyz every day'],T.games<(k.base||3)?['Full daily reward after only '+T.games+(T.games===1?' game':' games')]:[]);
  let act;
  if(!user)act='<a class="btn small" href="#login">Log in to buy</a>';
  else if(i===have)act='<b>You own this hat</b>';
  else if(i<have)act='<small>You own a better hat</small>';
  else act=`<button class="btn green" data-buy="${t}" data-cost="${price}">Buy for ${num(price)} Keyz</button>`+(have>=0?`<p class="note"><small>Upgrade price: you already own the ${cap(own)} Hat.</small></p>`:'');
  return `<div class="tier ${t}">${keySym(t,1)}<h3>${cap(t)} Hat</h3><div class="price">${num(T.price)} Keyz</div><ul>${perks.map(x=>`<li>${x}</li>`).join('')}</ul>${act}</div>`}).join('');
 return panel('Keyz',kp)+panel('Keystone Society',`<p>Buy a hat once and keep it forever. Each hat includes everything the hat before it has.</p><div class="tiers">${cards}</div>`)},
async friends(){
 if(!user)return needLogin();
 const fr=(await api('GET','friends')).friends;
 return panel('Friends',`<form class="chatform" id="af"><input type="text" id="fn" placeholder="Add a friend by username" aria-label="Friend username"><button class="btn small">Add</button></form><p class="err" id="fe"></p>${user.kid?'<p class="note">Direct messages are switched off for players under 13. You can chat in games, where chat is filtered.</p>':''}`+
  (fr.length?fr.map(x=>`<div class="row"><div class="av"></div><span class="grow">${esc(x.name)}${x.mutual?'':' <small>(waiting for them to add you)</small>'}</span>${x.mutual&&!x.kid&&!user.kid?`<button class="btn small" data-chat="${esc(x.name)}">Chat</button>`:''}<button class="btn small" data-unf="${esc(x.name)}">Remove</button></div>`).join(''):none('You have not added any friends yet.')))+
  (chatWith?panel('Chat with '+esc(chatWith),`<div class="chat" id="cl"></div><form class="chatform" id="mf"><input type="text" id="mt" maxlength="200" aria-label="Message" autocomplete="off"><button class="btn small">Send</button></form>`):'')},
async settings(){
 if(!user)return needLogin();
 const bl=((await api('GET','blocks').catch(()=>({blocked:[]}))).blocked)||[];
 return panel('Settings',`<p>Signed in as <b>${esc(user.name)}</b>.</p><button class="btn" id="out">Log out</button>`)+
 panel('Blocked players',bl.length?bl.map(n=>`<div class="row"><span class="grow">${esc(n)}</span><button class="btn small" data-unblock="${esc(n)}">Unblock</button></div>`).join(''):none('You have not blocked anyone. In a game, click a player in the Players list to block them.'))+
 panel('Sound',`<div class="form"><div class="wsm-sl"><label for="snMusic">Music</label><span class="wsm-pc" id="snMusicV"></span><input type="range" id="snMusic" min="0" max="100" step="5"></div><div class="wsm-sl"><label for="snSfx">Sound effects (like walking)</label><span class="wsm-pc" id="snSfxV"></span><input type="range" id="snSfx" min="0" max="100" step="5"></div><p class="note">Slide to 0 to turn it off. You can also change this in a game: press Esc to open the menu.</p></div>`)},
async account(){
 if(!user)return needLogin();
 const mine=(await api('GET','games?by='+encodeURIComponent(user.name))).games;
 return panel(esc(user.name),`<div class="row"><div class="av"></div><div class="grow">${keySym(user.tier)}<b>${esc(user.name)}</b>${badge(roleOf(user))}${founderBadge(user.founder)}<br>Account ID ${user.id}<br>Keyz: <b>${num(user.keyz)}</b> &middot; <a href="#shop">Keystone Society</a><br><small>Joined ${when(user.joined)}</small></div><a class="btn small" href="#profile/${esc(user.name)}">Public profile</a></div>`)+
 panel('My Games',mine.length?grid(mine):none('No games yet.')+`<p><a href="#create">Create one</a></p>`)},
async profile(name){
 name=name||(user&&user.name);if(!name)return needLogin();
 let p;try{p=(await api('GET','users/'+encodeURIComponent(name))).profile}catch(e){return panel('Not found',none(esc(e.message)))}
 const mine=!!user&&user.name===p.name;
 return panel(esc(p.name),`<div class="row"><div class="av"></div><div class="grow">${keySym(p.tier)}<b>${esc(p.name)}</b>${badge(p.role)}${founderBadge(p.founder)}<br>Account ID ${p.id}<br><small>Joined ${when(p.joined)}</small></div>${user&&!mine?`<button class="btn small" data-reportu="${esc(p.name)}">Report player</button>`:''}</div>`)+
 panel(mine?'My Games':esc(p.name)+'&rsquo;s Games',p.games.length?grid(p.games):none('No games published yet.'))},
async terms(){
 return panel('Terms of Service',`<div class="tos"><p><small>Last updated December 15, 2026</small></p>
 <p>Welcome to GRIDBOUND. By creating an account or using the site, you agree to these terms. If you do not agree, please do not use GRIDBOUND.</p>
 <h3>1. Who can use GRIDBOUND</h3><p>You must be at least 3 years old. Players under 13 need a parent or guardian&rsquo;s permission, and a parent or guardian is responsible for supervising them. You are responsible for your account and for everything done with it, so keep your password private. One person may not run accounts to get around a ban.</p>
 <h3>2. Your account</h3><p>Give accurate sign-up details. Usernames that impersonate GRIDBOUND, its staff or other people are not allowed, and we may change or remove them.</p>
 <h3>3. Your games and content</h3><p>You keep ownership of the games, thumbnails, chat messages and other content you post. By publishing it, you give GRIDBOUND permission to host, display and run it so other players can find and play it. Only publish things you have the right to share. You are responsible for what you publish, including game code.</p>
 <h3>4. Rules of conduct</h3><p>Do not use GRIDBOUND to:</p><ul><li>harass, threaten, bully or discriminate against anyone;</li><li>post sexual, violent, hateful or otherwise inappropriate content, or content that exploits or endangers minors;</li><li>cheat, exploit bugs, or interfere with the site, its servers or other players&rsquo; games;</li><li>scam, spam, advertise, or impersonate others;</li><li>post malicious code, or try to access accounts, data or admin tools that are not yours;</li><li>share other people&rsquo;s private information.</li></ul>
 <h3>5. Reports and moderation</h3><p>Anyone logged in can report a game or a player. GRIDBOUND staff review reports and may remove games, issue warnings, or ban accounts for a set time or permanently, with or without notice. Game creators may also remove players from their own games. Moderation decisions are made at our discretion.</p>
 <h3>6. Multiplayer and chat</h3><p>Chat and game messages on live servers are visible to other players there. Chat is filtered automatically. Players under 13 can chat in games, but everything they send or receive goes through a strict filter that hides inappropriate words, links, phone numbers, email addresses and some personal information. No filter is perfect, so please report anything that slips through. Players under 13 cannot send or receive direct messages. Server admins may mute, kick or ban players.</p>
 <h3>7. Your information</h3><p>We store the details you give us, such as your username, a scrambled copy of your password, birth year and the content you create, in order to run the site. Your birth year is not shown on your public profile. Your username, Account ID, join date and published games are public.</p>
 <h3>8. The service is provided as is</h3><p>GRIDBOUND is a work in progress. It is provided &ldquo;as is&rdquo;, without promises that it will always be available, error-free, or that data will never be lost. To the extent the law allows, GRIDBOUND and its owner are not liable for losses from using the site.</p>
 <h3>9. Ending your access</h3><p>You can stop using GRIDBOUND at any time. We may suspend or end access for anyone who breaks these terms or puts the site or its players at risk.</p>
 <h3>10. Keyz and the Keystone Society</h3><p>Keyz and Keystone Society hats are virtual items for use on GRIDBOUND only. They have no cash value, cannot be sold, traded or exchanged for money, and may be changed, rebalanced or reset as the site grows.</p>
 <h3>11. Changes</h3><p>We may update these terms. If you keep using GRIDBOUND after a change, you accept the updated terms.</p></div>`)},
async signup(){
 return panel('Create your account',`<form class="form" id="su"><label for="u1">Username</label><input type="text" id="u1" maxlength="20" autocomplete="username" required>
  <label for="p1">Password (8+ characters)</label><input type="password" id="p1" autocomplete="new-password" required>
 <label for="b1">Birth year</label><input type="text" id="b1" inputmode="numeric" maxlength="4" required>
 <label class="agree"><input type="checkbox" id="ag" required> <span>I agree to the <a href="#terms" target="_blank" rel="noopener">Terms of Service</a></span></label>
 <label class="agree" id="pw" hidden><input type="checkbox" id="pc"> <span>My parent or guardian says it is OK for me to have an account. (Chat for players under 13 is filtered.)</span></label>
 <p class="err" id="ee"></p><button class="btn green">Sign up</button> <a href="#login">I already have an account</a></form>`)},
async login(){
 return panel('Log in',`<form class="form" id="li"><label for="lu">Username</label><input type="text" id="lu" autocomplete="username" required>
 <label for="lp">Password</label><input type="password" id="lp" autocomplete="current-password" required><p class="err" id="le"></p>
 <button class="btn">Log in</button> <a href="#signup">Create an account</a></form>`)}
};

let ws=null,net=null,state={you:'Guest',players:[]};
function leave(){net=null;if(ws){const s=ws;ws=null;try{s.close()}catch(e){}}}
const noPlay=()=>cur.kind==='html'?'This game used the old player. Its creator needs to upload it again as a map script.':'This game has no playable content yet.';
function solo(){
 if(!cur.playable)return $('#stage').innerHTML=none(noPlay());
 leave();$('#stage').innerHTML='<div class="wsplay" id="wsplay"></div>';
 Workshop.play($('#wsplay'),cur.world,{you:user?user.name:'Guest',gameId:cur.id,music:cur.music?'/api/games/'+cur.id+'/music?v='+cur.mv:'',musicVol:cur.mvol,tier:user?user.tier:'',founder:!!(user&&user.founder)});
 api('POST','games/'+cur.id+'/play').catch(()=>{});
}
let roomCode='',wsEdit=null;
function mountWorld(m){
 $('#stage').innerHTML='<div class="wsplay" id="wsplay"></div>';
 const send=d=>{if(ws&&ws.readyState===1)ws.send(JSON.stringify({type:'send',data:d}))};
 net=Workshop.play($('#wsplay'),cur.world,{you:m.you,team:m.team,gameId:cur.id,music:cur.music?'/api/games/'+cur.id+'/music?v='+cur.mv:'',musicVol:cur.mvol,roomCode,tier:user?user.tier:'',founder:!!(user&&user.founder),net:{players:m.players,teams:state.teams,tiers:state.tiers,founders:state.founders,send,kid:!!m.kid,chat:t=>{if(ws&&ws.readyState===1)ws.send(JSON.stringify({type:'chat',text:t}))}},onStop:()=>{leave();render()}});
}
const srvMsg=t=>{const e=$('#srvmsg');if(e)e.textContent=t||''};
async function refreshServers(){
 const b=$('#srv');if(!b||!cur||ws)return;
 try{b.innerHTML=srvHtml((await api('GET','games/'+cur.id+'/servers')).servers)}catch(e){}
}
async function playOnline(){ // the big PLAY button: join the busiest open server, or start one
 if(!cur.playable)return $('#stage').innerHTML=none(noPlay());
 if(!user){toast('Playing on your own. Log in to play with other people.',5000);return solo()}
 const open=(await api('GET','games/'+cur.id+'/servers')).servers.filter(x=>x.players<x.max).sort((p,q)=>q.players-p.players);
 if(open.length)join(open[0].id);else join((await api('POST','games/'+cur.id+'/servers')).id)
}
async function startPrivate(){
 if(!user){toast('Log in to start a private room.');return go('login')}
 const r=await api('POST','games/'+cur.id+'/servers',{private:true});join(r.id,r.code)
}
function join(id,code){
 if(!user){toast('Log in to play with others.');return go('login')}
 if(!cur.playable)return toast(noPlay());
 leave();srvMsg('');roomCode=code||'';const rn=$('#roomnote');if(rn)rn.textContent=code?'Private room code: '+code+'. Share it with friends so they can join you.':'';
 const s=ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws?room='+id);
 s.onmessage=ev=>{let m;try{m=JSON.parse(ev.data)}catch(e){return}
  if(m.type==='init'){s.ok=true;clearTimeout(s.to);state={you:m.you,players:m.players,teams:m.teams||{},tiers:m.tiers||{},founders:Object.fromEntries((m.founders||[]).map(n=>[n,1]))};mountWorld(m)}
  else if(m.type==='join'){state.players.push(m.player);if(m.tier&&state.tiers)state.tiers[m.player]=m.tier;if(m.founder&&state.founders)state.founders[m.player]=1;if(m.team!=null&&state.teams)state.teams[m.player]=m.team;if(net)net.join(m.player)}
  else if(m.type==='leave'){state.players=state.players.filter(p=>p!==m.player);if(net)net.leave(m.player)}
  else if(m.type==='msg'){if(net)net.msg(m.from,m.data)}
  else if(m.type==='chat'&&net)net.chat(m.from,m.text);
  else if(m.type==='kicked'){leave();toast(m.reason||'You were removed from the server.',8000);render()}
  else if(m.type==='cmd'){if(net&&net.cmd)net.cmd(m.cmd)}
  else if(m.type==='error'){toast(m.error);srvMsg(m.error)}};
 s.to=setTimeout(()=>{if(ws===s&&!s.ok){srvMsg('Could not connect to the server. Please try again.');toast('Could not connect to the server.');leave()}},8000);
 s.onclose=()=>{if(ws===s){ws=null;clearTimeout(s.to);toast('Disconnected from the server.');srvMsg(s.ok?'You were disconnected from the server.':'Could not connect to the server. Please try again.')}};
 s.onerror=()=>toast('Could not connect to the server.');
 api('POST','games/'+cur.id+'/play').catch(()=>{});
}
let tok=0;
async function render(keep){
 const my=++tok,[r,a]=(location.hash.slice(1)||'home').split('/');
 clearInterval(poll);leave();if(r!=='friends')chatWith=null;
 if(window.Workshop)Workshop.unmount();document.body.classList.toggle('ws',r==='workshop');
 document.querySelectorAll('.nav a').forEach(x=>x.classList.toggle('on',x.getAttribute('href')==='#'+r));
 $('#navUser').textContent=user?user.name:'Log in';$('#navUser').href=user?'#account':'#login';
 let h;try{h=await (R[r]||R.home)(a)}catch(e){h=panel('Something went wrong',none(esc(e.message)+' Check your connection and refresh the page.'))}
 if(my!==tok)return;
 const y=window.scrollY;view.innerHTML=h;wire();window.scrollTo(0,keep?y:0);
 if(r==='workshop'&&window.Workshop&&$('#ws-host'))Workshop.mount($('#ws-host'),{edit:wsEdit,onSaved:gid=>go('game/'+gid)});
 if(chatWith){loadChat();poll=setInterval(loadChat,3000)}
 if(r==='game'&&cur)poll=setInterval(refreshServers,5000);
}
const go=h=>{location.hash=h};
async function loadChat(){
 const c=$('#cl');if(!c||!chatWith)return;
 try{const l=(await api('GET','chat/'+encodeURIComponent(chatWith))).messages;
  c.innerHTML=l.length?l.map(m=>`<p class="${m.from===user.name?'me':''}"><b>${esc(m.from)}:</b> ${esc(m.text)}</p>`).join(''):none('No messages yet.');c.scrollTop=c.scrollHeight}catch(e){c.innerHTML=none(esc(e.message))}}
function wire(){
 const on=(id,errId,fn)=>{const e=$(id);if(e)e.addEventListener('submit',async ev=>{ev.preventDefault();const er=$(errId);if(er)er.textContent='';try{await fn()}catch(x){if(er)er.textContent=x.message;else toast(x.message)}})};
 on('#su','#ee',async()=>{user=(await api('POST','signup',{name:$('#u1').value,password:$('#p1').value,born:$('#b1').value,agree:$('#ag').checked,parent:$('#pc').checked})).user;toast('Account created. Welcome, '+user.name+'!');go('home')});
 on('#li','#le',async()=>{user=(await api('POST','login',{name:$('#lu').value,password:$('#lp').value})).user;toast('Logged in');go('home')});
 on('#cf','#ce',async()=>{const tf=$('#gt').files[0],thumb=tf?await Workshop.imageToThumb(tf):undefined;const parts=await Workshop.buildMap($('#gm').value);const g=(await api('POST','games',{name:$('#gn').value,genre:$('#gg').value,desc:$('#gd').value,world:{parts,script:$('#gc').value,html:$('#gh').value,css:$('#gs').value},thumb})).game;toast('Published. Anyone can find it now.');go('game/'+g.id)});
 on('#codeform','#srvmsg',async()=>{const c=$('#roomcode').value.trim();if(!c)throw new Error('Type the room code first.');const r=await api('POST','games/'+cur.id+'/servers',{code:c});join(r.id,r.code)});
 on('#ef','#ee2',async()=>{const id=$('#ef').dataset.id,tf=$('#gt').files[0],thumb=tf?await Workshop.imageToThumb(tf):undefined,ms=$('#gm').value.trim(),parts=ms?await Workshop.buildMap(ms):undefined;await api('POST','games/'+id+'/edit',{name:$('#gn').value,genre:$('#gg').value,desc:$('#gd').value,script:$('#gc').value,html:$('#gh').value,css:$('#gs').value,parts,thumb});toast('Changes saved.');go('game/'+id)});
 on('#af','#fe',async()=>{await api('POST','friends',{name:$('#fn').value});render()});
 on('#mf',null,async()=>{const t=$('#mt').value;if(!t.trim())return;$('#mt').value='';await api('POST','chat/'+encodeURIComponent(chatWith),{text:t});loadChat()});
 const b1=$('#b1');if(b1)b1.addEventListener('input',()=>{const y=+b1.value,kid=b1.value.length===4&&y>1900&&new Date().getFullYear()-y<13;$('#pw').hidden=!kid;$('#pc').required=kid});
 on('#bf','#be',async()=>{await api('POST','admin/ban',{name:$('#bn').value,duration:$('#bd').value,reason:$('#br').value});toast('Player banned.');render(true)});
 on('#kf','#kerr',async()=>{await api('POST','admin/keyz',{name:$('#kn').value,amount:$('#ka').value});toast('Keyz updated.');$('#ka').value=''});
 on('#modf','#moderr',async()=>{await api('POST','admin/mods',{name:$('#modn').value,add:true});toast('Moderator added.');render(true)});
 on('#nf','#nerr',async()=>{await api('POST','admin/news',{text:$('#nt').value});toast('News updated.');tickStats()});
 on('#gbf','#gbe',async()=>{await api('POST','games/'+cur.id+'/bans',{name:$('#gbn').value,duration:$('#gbd').value,reason:$('#gbr').value});toast('Player banned from this game.');render(true)});
 const pq=$('#plq');if(pq)pq.addEventListener('input',drawPlayers);if($('#admPl'))showAdminTab(adminTab);
 if(window.Workshop&&Workshop.audio){const a=Workshop.audio.get();for(const [k,id] of [['music','#snMusic'],['sfx','#snSfx']]){const i=$(id);if(!i)continue;const o2=$(id+'V'),sh=()=>{o2.textContent=+i.value?i.value+'%':'Off'};i.value=Math.round(a[k]*100);sh();i.oninput=()=>{Workshop.audio.set(k,i.value/100);sh()}}}
 const o=$('#out');if(o)o.onclick=async()=>{await api('POST','logout');user=null;toast('Logged out');go('home')};
}
document.addEventListener('click',async e=>{
 const t=e.target.closest('[data-game],[data-play],[data-solo],[data-private],[data-quick],[data-join],[data-host],[data-leave],[data-chat],[data-unf],[data-del],[data-report],[data-reportu],[data-rs],[data-prefill],[data-unban],[data-rmmod],[data-gunban],[data-buy],[data-atab],[data-amscan],[data-pview],[data-pback],[data-pdm],[data-pban]');if(!t)return;
 const d=t.dataset;
 try{
  if(d.game)go('game/'+d.game);
  else if(d.play!==undefined)await playOnline();
  else if(d.solo!==undefined)solo();
  else if(d.private!==undefined)await startPrivate();
  else if(d.quick!==undefined)await playOnline();
  else if(d.join)join(d.join);
  else if(d.host){if(!user){toast('Log in to play with others.');return go('login')}const r=await api('POST','games/'+cur.id+'/servers');await render();join(r.id)}
  else if(d.leave){leave();render()}
  else if(d.chat){chatWith=d.chat;render()}
  else if(d.unblock){await api('DELETE','blocks/'+encodeURIComponent(d.unblock));toast('Unblocked.');render()}
  else if(d.unf){await api('DELETE','friends/'+encodeURIComponent(d.unf));if(chatWith===d.unf)chatWith=null;render()}
  else if(d.del){if(confirm('Delete this game for everyone? This cannot be undone.')){await api('DELETE','games/'+d.del);toast('Deleted');if(d.stay!==undefined)render(true);else go(cur&&cur.mine?'account':'home')}}
  else if(d.report)reportDialog('Report this game',async(reason,details)=>{await api('POST','games/'+d.report+'/report',{reason,details});toast('Thanks. Staff will review your report.')});
  else if(d.reportu)reportDialog('Report '+d.reportu,async(reason,details)=>{await api('POST','users/'+encodeURIComponent(d.reportu)+'/report',{reason,details});toast('Thanks. Staff will review your report.')});
  else if(d.atab)showAdminTab(d.atab);
  else if(d.amscan!==undefined){const r=await api('POST','admin/automod/scan',{all:d.amscan==='all'});toast('Checked '+r.scanned+' games. '+r.filed+' new report'+(r.filed===1?'':'s')+'.',4000);render(true)}
  else if(d.pview)openPlayer(d.pview);
  else if(d.pback){$('#pdetail').hidden=true;$('#plform').hidden=false;$('#plist').hidden=false}
  else if(d.pdm)loadDMs(d.pdm);
  else if(d.pban){showAdminTab('mod');const bn=$('#bn');if(bn){bn.value=d.pban;bn.scrollIntoView({block:'center'});bn.focus()}}
  else if(d.rs){await api('POST','admin/reports/'+d.rid,{status:d.rs});render(true)}
  else if(d.prefill){const i=$('#bn');if(i){i.value=d.prefill;i.scrollIntoView({behavior:'smooth',block:'center'});$('#br').focus()}}
  else if(d.unban){await api('POST','admin/unban',{name:d.unban});toast(d.unban+' was unbanned.');render(true)}
  else if(d.rmmod){await api('POST','admin/mods',{name:d.rmmod,add:false});toast(d.rmmod+' is no longer a moderator.');render(true)}
  else if(d.buy){if(!confirm('Buy the '+cap(d.buy)+' Hat for '+d.cost+' Keyz? This is a one-time purchase.'))return;user=(await api('POST','keystone/buy',{tier:d.buy})).user;toast('Welcome to the Keystone Society, '+user.name+'!',4000);render(true)}
  else if(d.gunban){await api('DELETE','games/'+cur.id+'/bans/'+encodeURIComponent(d.gunban));toast(d.gunban+' can play again.');render(true)}
 }catch(x){toast(x.message)}
});
document.addEventListener('change',async e=>{
 const t=e.target;if(!t.matches||!t.matches('[data-thumbfile]')||!t.files[0])return;
 try{const th=await Workshop.imageToThumb(t.files[0]);await api('POST','games/'+cur.id+'/thumb',{thumb:th});toast('Thumbnail updated.');render()}catch(x){toast(x.message)}
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.classList.contains('card'))e.target.click()});
$('#search').addEventListener('input',e=>{q=e.target.value;if(!location.hash.startsWith('#discover'))go('discover');else render()});
window.addEventListener('hashchange',()=>render());
async function tickStats(){ // keeps the counters and news live; also tells the server we are still online
 if(document.hidden)return;
 try{const s=await api('GET','stats'),a=$('#cntReg'),o=$('#cntOn'),n=$('#newsBody');
  if(a)a.textContent=num(s.accounts);if(o)o.textContent=num(s.online);
  if(n&&n.textContent!==(s.news.text||'No news yet.')){n.textContent=s.news.text||'No news yet.';n.classList.toggle('empty',!s.news.text)}
  if(user&&!s.signedIn){user=null;toast('You were logged out. If you were banned, log in to see why.',6000);render()}
 }catch(e){}
}
window.addEventListener('gb:kicked',e=>{leave();toast(e.detail,6000);render()});
window.addEventListener('gb:keyz',e=>{const d=e.detail||{};if(user)user.keyz=d.keyz;toast('Daily reward: +'+d.earned+' Keyz!',5000)});
setInterval(tickStats,8000);
api('GET','me').then(r=>{user=r.user;if(r.banned)toast('This account is banned '+untilTxt(r.banned)+(r.banned.reason?'. Reason: '+r.banned.reason:''),9000)}).catch(()=>{}).then(()=>render());
})();
// Create page: sort dropped files into the four boxes (nothing is executed here)
async function takeFiles(list){
 const got={gm:[],gc:[],gh:[],gs:[]};
 for(const f of list){
  const n=f.name.toLowerCase(),t=await f.text();
  if(n.endsWith('.css'))got.gs.push(t);
  else if(n.endsWith('.html'))got.gh.push(t);
  else if(n.endsWith('.js'))got[n.includes('map')?'gm':'gc'].push(t);
  else toast('Skipped '+f.name+': only HTML, JS and CSS files work.');
 }
 for(const id in got)if(got[id].length)$('#'+id).value=got[id].join('\n');
}
document.addEventListener('change',e=>{if(e.target.id==='gf')takeFiles([...e.target.files])});
for(const type of ['dragover','drop'])document.addEventListener(type,e=>{
 if(!$('#gf')||!e.dataTransfer.types.includes('Files'))return;
 e.preventDefault();if(type==='drop')takeFiles([...e.dataTransfer.files]);
});