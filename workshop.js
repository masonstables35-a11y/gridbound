/* GRIDBOUND Workshop, stage 1: 3D viewport, parts, move/scale/rotate tools,
   explorer, properties, premade structures, undo/redo, autosave.
   Needs three.js (r128) loaded before this file. */
(function(){
'use strict';
const KEY='gb_workshop_v1', MAX_PARTS=1000, BUILD='2026-12-19 workshop-edit-teambuttons';
const MATS={Plastic:{r:.55,m:0},Metal:{r:.3,m:.85},Matte:{r:1,m:0},Neon:{r:.4,m:0,e:1},Glass:{r:.05,m:.1,a:.45},Ice:{r:.1,m:.05,a:.3},Chrome:{r:.12,m:.95}};
const SET_DEF={sky:'#a9cdf5',speed:16,jump:50,gravity:196};
const AXC=[0xff4a4a,0x3fd23f,0x4a74ff], AXV=[[1,0,0],[0,1,0],[0,0,1]];
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const num=(v,d)=>{v=parseFloat(v);return isFinite(v)?v:d};
const rad=d=>d*Math.PI/180, deg=r=>r*180/Math.PI;
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};
let S=null; // active session

/* ---------- data ---------- */
function mk(type,pos,size,o){
 return Object.assign({id:'',name:type[0].toUpperCase()+type.slice(1),type,pos:pos.slice(),size:size.slice(),rot:[0,0,0],
  color:'#a3a2a5',mat:'Plastic',alpha:0,anchored:true,collide:true,spawn:false,group:'',act:'',arg:'',anim:'',aspd:2,adist:8,aax:'x'},o||{});
}
function defaultDoc(){
 return normDoc({v:1,nextId:2,nextGroup:1,parts:[Object.assign(mk('block',[0,-1,0],[200,2,200],{name:'Baseplate',color:'#4f9d3a'}),{id:'p1'})],settings:Object.assign({},SET_DEF),ui:[],code:{script:'',html:'',css:''}});
}
function worldToDoc(w){ // rebuild the Workshop's game from a published world, so it can be edited again
 w=w||{};const src=w.src||null;
 const parts=(w.parts||[]).map((p,i)=>Object.assign(mk(p.type||'block',p.pos||[0,0,0],p.size||[4,4,4],p),{id:'p'+(i+1),name:p.act?String(p.name||'Part').replace(/~\d+$/,''):String(p.name||'Part')}));
 const maxG=parts.reduce((m,p)=>{const k=/^g(\d+)$/.exec(p.group||'');return k?Math.max(m,+k[1]):m},0);
 const doc={v:1,nextId:parts.length+2,nextGroup:maxG+1,parts,settings:Object.assign({},SET_DEF,w.settings||{}),ui:[],code:{script:'',html:'',css:''}};
 if(src){doc.ui=(src.ui||[]).map(e=>Object.assign({},e));doc.code=Object.assign(doc.code,src.code||{});if(src.teams)doc.teams=src.teams}
 else{ // published before the Workshop saved its own source: keep any code you wrote, drop what the Workshop generated
  let sc=String(w.script||''),ht=String(w.html||'');const a=sc.indexOf('(function(){var S={score:0},T='),mark='gb.on("start",upd);\n})();\n';
  if(a>=0){const b=sc.indexOf(mark,a);if(b>=0)sc=sc.slice(0,a)+sc.slice(b+mark.length)}
  if(/<(button|div) id="ui\d+"/.test(ht))doc._lostUi=true;
  ht=ht.replace(/<(button|div) id="ui\d+"[^>]*>[^<]*<\/\1>/g,'');doc.code={script:sc,html:ht,css:String(w.css||'')};
 }
 normDoc(doc);if(w.teams){doc.teams.on=true;doc.teams.friendly=!!w.teams.friendly;if(!src||!src.teams)doc.teams.list=w.teams.list}
 return doc;
}
function loadDoc(){
 try{const d=JSON.parse(localStorage.getItem(KEY));if(d&&Array.isArray(d.parts))return normDoc(d)}catch(e){}
 return defaultDoc();
}

/* ---------- premade structures (positions relative to the drop point, y is height above ground) ---------- */
const BLOCKS=[
 {name:'Block',type:'block',size:[4,4,4]},
 {name:'Sphere',type:'sphere',size:[4,4,4]},
 {name:'Cylinder',type:'cylinder',size:[4,4,4]},
 {name:'Wedge',type:'wedge',size:[4,4,4]}
];
const B=(name,type,pos,size,color,o)=>mk(type,pos,size,Object.assign({name,color},o||{}));
const STRUCTS=[
 {name:'Spawn point',make:()=>[B('SpawnPoint','block',[0,.5,0],[6,1,6],'#2fa6ff',{mat:'Neon',spawn:true})]},
 {name:'Wall',make:()=>[B('Wall','block',[0,4,0],[16,8,1],'#b9b4aa')]},
 {name:'Stairs',make:()=>{const l=[];for(let i=0;i<8;i++)l.push(B('Step '+(i+1),'block',[0,(i+1)/2,i*2],[6,i+1,2],'#9a948a'));return l}},
 {name:'Tower',make:()=>[B('Tower shaft','cylinder',[0,12,0],[8,24,8],'#8d8a86'),B('Tower deck','cylinder',[0,25,0],[12,2,12],'#6e6a66'),B('Tower roof','sphere',[0,27,0],[8,8,8],'#c0392b')]},
 {name:'House',make:()=>[
  B('Floor','block',[0,.5,0],[20,1,16],'#8a6a45'),
  B('Back wall','block',[0,6,-7.5],[20,10,1],'#e6dccb'),
  B('Left wall','block',[-9.5,6,0],[1,10,16],'#e6dccb'),
  B('Right wall','block',[9.5,6,0],[1,10,16],'#e6dccb'),
  B('Front wall left','block',[-6.5,6,7.5],[7,10,1],'#e6dccb'),
  B('Front wall right','block',[6.5,6,7.5],[7,10,1],'#e6dccb'),
  B('Door lintel','block',[0,9.5,7.5],[6,3,1],'#e6dccb'),
  B('Roof','block',[0,11.5,0],[22,1,18],'#b0413e')]},
 {name:'Bridge',make:()=>[
  B('Bridge deck','block',[0,4,0],[6,1,30],'#7a5a3a'),
  B('Pillar front','cylinder',[0,2,12],[4,4,4],'#8d8a86'),
  B('Pillar back','cylinder',[0,2,-12],[4,4,4],'#8d8a86'),
  B('Rail left','block',[-2.75,5.5,0],[.5,2,30],'#5a4028'),
  B('Rail right','block',[2.75,5.5,0],[.5,2,30],'#5a4028')]},
 {name:'Obstacle course',make:()=>{const c=['#ff5d5d','#ffb703','#3fd23f','#2fa6ff','#b05dff'],l=[];
  for(let i=0;i<5;i++)l.push(B('Platform '+(i+1),'block',[(i%2?3:-3),2+i*2,i*10],[6,1,6],c[i],{mat:'Neon'}));return l}}
];

/* ---------- session ---------- */
function mount(host,mopt){
 unmount();
 if(!window.THREE){host.innerHTML='';host.appendChild(el('p','empty','Workshop needs three.js, which could not be loaded. Check your connection and refresh the page.'));return}
 const T=window.THREE;
 const edit=mopt&&mopt.edit?{id:mopt.edit.id,name:mopt.edit.name,genre:mopt.edit.genre,desc:mopt.edit.desc||'',world:mopt.edit.world,onSaved:mopt.onSaved}:null;
 let doc=null,restored=false;
 if(edit){try{const d=JSON.parse(localStorage.getItem(KEY+'_e_'+edit.id));if(d&&Array.isArray(d.parts)){doc=normDoc(d);restored=true}}catch(e){}if(!doc)doc=worldToDoc(edit.world)}else doc=loadDoc();
 S={T,host,doc,edit,sel:[],tool:'select',snap:1,meshes:new Map(),undo:[],redo:[],last:'',
    cam:{yaw:.8,pitch:.55,dist:46,target:new T.Vector3(0,3,0)},keys:{},rmb:false,drag:null,raf:0,fog:null,listeners:[],ro:null,saveT:0};
 S.doc.nextId=S.doc.nextId||S.doc.parts.length+2;S.doc.nextGroup=S.doc.nextGroup||1;
 S.last=JSON.stringify(S.doc.parts);
 buildUI();buildScene();applySky();syncAll();refreshAll();
 if(edit&&restored)toast('Continuing your unsaved changes. Use Discard changes to start over.');
 if(edit&&S.doc._lostUi){delete S.doc._lostUi;toast('This game was published by an older Workshop, so its on-screen buttons cannot be opened here and will be removed if you save.')}
 let prev=performance.now();
 const loop=now=>{S.raf=requestAnimationFrame(loop);const dt=Math.min(.05,(now-prev)/1000);prev=now;frame(dt)};
 S.raf=requestAnimationFrame(loop);
}
function unmount(){
 stopPlay(true);
 if(!S)return;
 cancelAnimationFrame(S.raf);clearTimeout(S.saveT);saveNow();
 S.listeners.forEach(([t,e,f,o])=>t.removeEventListener(e,f,o));
 if(S.ro)S.ro.disconnect();
 try{S.renderer.dispose()}catch(e){}
 S=null;
}
function on(t,e,f,o){t.addEventListener(e,f,o);S.listeners.push([t,e,f,o])}
const curKey=()=>S&&S.edit?KEY+'_e_'+S.edit.id:KEY; // edits to a published game get their own draft, so your new-game draft is never touched
function saveNow(){if(!S||(S.edit&&S.edit.clean))return;try{localStorage.setItem(curKey(),JSON.stringify(S.doc));setStatus('Saved')}catch(e){setStatus('Could not save (storage full)')}}
function setStatus(t){const s=S&&S.ui&&S.ui.status;if(s)s.textContent=t}
function toast(m){const t=document.querySelector('#toast');if(!t)return;t.textContent=m;t.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove('show'),2600)}

/* ---------- history ---------- */
function commit(){
 const s=JSON.stringify(S.doc.parts);if(s===S.last)return;
 S.undo.push(S.last);if(S.undo.length>100)S.undo.shift();S.redo=[];S.last=s;
 setStatus('Saving...');clearTimeout(S.saveT);S.saveT=setTimeout(saveNow,500);
}
function restore(json){
 S.doc.parts=JSON.parse(json);S.last=json;
 S.sel=S.sel.filter(id=>S.doc.parts.some(p=>p.id===id));
 syncAll();refreshAll();clearTimeout(S.saveT);S.saveT=setTimeout(saveNow,300);
}
function undo(){if(!S.undo.length)return;S.redo.push(S.last);restore(S.undo.pop())}
function redo(){if(!S.redo.length)return;S.undo.push(S.last);restore(S.redo.pop())}

/* ---------- UI ---------- */
function buildUI(){
 const h=S.host;h.innerHTML='';
 const root=el('div','ws'),bar=el('div','ws-bar'),main=el('div','ws-main');
 const ui=S.ui={root,tools:{},status:el('span','ws-status','Saved')};
 const grp=()=>{const g=el('div','ws-grp');bar.appendChild(g);return g};
 const btn=(g,txt,title,fn,key)=>{const b=el('button','ws-btn',txt);b.type='button';b.title=title;b.onclick=fn;g.appendChild(b);if(key)ui.tools[key]=b;return b};
 let g=grp();
 [['select','Select','Select (Q)'],['move','Move','Move (W)'],['scale','Scale','Scale (E)'],['rotate','Rotate','Rotate (R)']].forEach(([k,t,ti])=>btn(g,t,ti,()=>setTool(k),k));
 g=grp();
 const sl=el('label','ws-snap','Snap ');const si=el('input');si.type='number';si.min='0';si.step='0.5';si.value=S.snap;si.setAttribute('aria-label','Snap size, 0 turns snapping off');
 si.oninput=()=>{S.snap=Math.max(0,num(si.value,1))};sl.appendChild(si);g.appendChild(sl);
 g=grp();
 btn(g,'Undo','Undo (Ctrl+Z)',undo);btn(g,'Redo','Redo (Ctrl+Shift+Z)',redo);
 g=grp();
 btn(g,'Duplicate','Duplicate (Ctrl+D)',duplicate);btn(g,'Group','Group (Ctrl+G)',groupSel);btn(g,'Ungroup','Ungroup (Ctrl+Shift+G)',ungroupSel);btn(g,'Delete','Delete (Del)',deleteSel);
 g=grp();
 btn(g,'Focus','Focus on selection (F)',focus);
 g=grp();
 btn(g,'Interface','Add on-screen buttons and text',openInterface);btn(g,'Scripts','Write code for your game (optional)',openScripts);btn(g,'Settings','Sky color, speed, jump height and gravity',openSettings);
 g=grp();
 btn(g,'Play','Test your game (walk around in it)',testPlay).classList.add('green');
 if(S.edit){
  btn(g,'Save changes','Save your changes to "'+S.edit.name+'"',openPublish).classList.add('green');
  btn(g,'Discard changes','Throw away your unsaved changes',()=>{if(confirm('Throw away your unsaved changes and go back to the published game?')){try{localStorage.removeItem(curKey())}catch(e){}S.doc=worldToDoc(S.edit.world);applySky();S.sel=[];S.undo=[];S.redo=[];S.last=JSON.stringify(S.doc.parts);syncAll();refreshAll();setStatus('Back to the published game')}});
  btn(g,'Back to game','Leave the Workshop',()=>{location.hash='#game/'+S.edit.id});
 }else{
  btn(g,'Publish','Publish your game to GRIDBOUND',openPublish).classList.add('green');
  btn(g,'New game','Start a new empty game',()=>{if(confirm('Start a new game? Your current Workshop game will be cleared.')){S.doc=defaultDoc();applySky();S.sel=[];S.undo=[];S.redo=[];S.last=JSON.stringify(S.doc.parts);syncAll();refreshAll();saveNow()}});
 }
 bar.appendChild(ui.status);

 // left: toolbox
 const left=el('aside','ws-side');
 const tb=el('div','ws-sec');tb.appendChild(el('h3','','Parts'));
 const pg=el('div','ws-tools');BLOCKS.forEach(b=>{const x=el('button','ws-tool',b.name);x.type='button';x.onclick=()=>addBlock(b);pg.appendChild(x)});tb.appendChild(pg);left.appendChild(tb);
 const st=el('div','ws-sec');st.appendChild(el('h3','','Structures'));
 const sg=el('div','ws-tools');STRUCTS.forEach(s=>{const x=el('button','ws-tool',s.name);x.type='button';x.onclick=()=>addStruct(s);sg.appendChild(x)});st.appendChild(sg);left.appendChild(st);
 const pc=el('div','ws-sec');pc.appendChild(el('h3','','Game pieces'));const pgd=el('div','ws-tools');PIECES.forEach(s=>{const x=el('button','ws-tool',s.name);x.type='button';x.title='Add a '+s.name.toLowerCase()+' with its behavior already set';x.onclick=()=>addPiece(s);pgd.appendChild(x)});pc.appendChild(pgd);left.appendChild(pc);
 left.appendChild(el('p','ws-hint','Parts and structures drop where the camera is looking.'));

 // center: viewport
 const mid=el('div','ws-mid'),vp=el('div','ws-view');
 const cv=el('canvas');cv.tabIndex=0;cv.setAttribute('aria-label','3D editor viewport');vp.appendChild(cv);
 mid.appendChild(vp);
 mid.appendChild(el('p','ws-hint','Right-drag to look around. While right-dragging, W A S D move and Q E go down and up. Wheel zooms. Middle-drag or Shift+right-drag pans. Shift-click adds to the selection, Alt-click picks one part from a group.'));
 ui.canvas=cv;ui.vp=vp;

 // right: explorer + properties
 const right=el('aside','ws-side');
 const ex=el('div','ws-sec');ex.appendChild(el('h3','','Explorer'));ui.explorer=el('div','ws-explorer');ex.appendChild(ui.explorer);right.appendChild(ex);
 const pr=el('div','ws-sec');pr.appendChild(el('h3','','Properties'));ui.props=el('div','ws-props');pr.appendChild(ui.props);right.appendChild(pr);

 main.appendChild(left);main.appendChild(mid);main.appendChild(right);
 root.appendChild(bar);root.appendChild(main);h.appendChild(root);
 buildProps();
}
function setTool(t){S.tool=t;for(const k in S.ui.tools)S.ui.tools[k].classList.toggle('on',k===t);updateGizmoVisibility()}

const FIELDS=[
 {k:'name',l:'Name',t:'text',multi:false},
 {k:'pos',l:'Position',t:'vec',multi:false},
 {k:'size',l:'Size',t:'vec',multi:false},
 {k:'rot',l:'Rotation',t:'vec',multi:false},
 {k:'color',l:'Color',t:'color',multi:true},
 {k:'mat',l:'Material',t:'mat',multi:true},
 {k:'alpha',l:'Transparency',t:'alpha',multi:true},
 {k:'anchored',l:'Anchored',t:'bool',multi:true},
 {k:'collide',l:'Can collide',t:'bool',multi:true},
 {k:'spawn',l:'Spawn point',t:'bool',multi:true}
];
function buildProps(){
 const P=S.ui.props;P.innerHTML='';S.ui.inputs=[];
 const n=S.sel.length;
 if(!n){P.appendChild(el('p','ws-hint','Select a part to edit it.'));return}
 if(n>1)P.appendChild(el('p','ws-hint',n+' parts selected. Only shared properties are shown.'));
 for(const f of FIELDS){
  if(n>1&&!f.multi)continue;
  const row=el('div','ws-row');const lab=el('label','',f.l);row.appendChild(lab);
  const mkIn=(type,idx)=>{const i=el('input');i.type=type;if(type==='number')i.step='any';i.dataset.k=f.k;if(idx!=null)i.dataset.i=idx;i.onchange=()=>applyField(f,i);S.ui.inputs.push(i);return i};
  if(f.t==='text'){const i=mkIn('text');i.maxLength=40;row.appendChild(i);lab.htmlFor=i.id='wsp-'+f.k}
  else if(f.t==='vec'){const w=el('div','ws-vec');for(let a=0;a<3;a++){const i=mkIn('number',a);i.setAttribute('aria-label',f.l+' '+'XYZ'[a]);w.appendChild(i)}row.appendChild(w)}
  else if(f.t==='color'){const i=mkIn('color');row.appendChild(i);lab.htmlFor=i.id='wsp-'+f.k}
  else if(f.t==='mat'){const i=el('select');i.dataset.k='mat';for(const m in MATS){const o=el('option','',m);o.value=m;i.appendChild(o)}i.onchange=()=>applyField(f,i);S.ui.inputs.push(i);row.appendChild(i);lab.htmlFor=i.id='wsp-mat'}
  else if(f.t==='alpha'){const i=mkIn('number');i.min=0;i.max=1;i.step=.1;row.appendChild(i);lab.htmlFor=i.id='wsp-alpha'}
  else if(f.t==='bool'){const i=mkIn('checkbox');row.classList.add('ws-check');row.insertBefore(i,lab);lab.htmlFor=i.id='wsp-'+f.k}
  P.appendChild(row);if(f.k==='color')P.appendChild(palette(setColor));
 }
 if(behPart())buildBehavior(P);
 refreshProps();
}
function refreshProps(){
 const p=sel0();if(!p||!S.ui.inputs)return;
 for(const i of S.ui.inputs){
  if(document.activeElement===i)continue;
  const k=i.dataset.k,v=p[k];
  if(i.type==='checkbox')i.checked=!!v;
  else if(i.dataset.i!=null)i.value=+(+v[i.dataset.i]).toFixed(3);
  else i.value=v;
 }
}
function applyField(f,i){
 const ps=selParts();if(!ps.length)return;
 for(const p of ps){
  if(f.t==='text')p.name=(i.value.trim()||p.type).slice(0,40);
  else if(f.t==='vec'){const a=+i.dataset.i,v=num(i.value,p[f.k][a]);
   p[f.k][a]=f.k==='size'?clamp(v,.1,2048):f.k==='pos'?clamp(v,-5000,5000):v}
  else if(f.t==='color')p.color=i.value;
  else if(f.t==='mat')p.mat=i.value;
  else if(f.t==='alpha')p.alpha=clamp(num(i.value,0),0,1);
  else if(f.t==='bool')p[f.k]=i.checked;
  applyMesh(p);
 }
 commit();refreshProps();if(f.k==='name')refreshExplorer();
}
function refreshExplorer(){
 const ex=S.ui.explorer;ex.innerHTML='';
 if(!S.doc.parts.length){ex.appendChild(el('p','ws-hint','Nothing here yet. Add a part from the toolbox.'));return}
 for(const p of S.doc.parts){
  const r=el('button','ws-item'+(S.sel.includes(p.id)?' sel':''));r.type='button';
  r.appendChild(el('span','ws-nm',p.name));
  if(p.group)r.appendChild(el('small','','group'));
  r.onclick=e=>pick(p.id,e);
  ex.appendChild(r);
 }
}
function refreshAll(){refreshExplorer();buildProps();updateOutlines();updateGizmoVisibility()}

/* ---------- selection ---------- */
const sel0=()=>S.sel.length?S.doc.parts.find(p=>p.id===S.sel[0]):null;
const selParts=()=>S.doc.parts.filter(p=>S.sel.includes(p.id));
function pick(id,e){
 const p=S.doc.parts.find(x=>x.id===id);if(!p){S.sel=[];refreshAll();return}
 let ids=(p.group&&!(e&&e.altKey))?S.doc.parts.filter(x=>x.group===p.group).map(x=>x.id):[id];
 if(e&&e.shiftKey){const all=ids.every(i=>S.sel.includes(i));S.sel=all?S.sel.filter(i=>!ids.includes(i)):[...new Set([...S.sel,...ids])]}
 else S.sel=ids;
 refreshAll();
}
function deleteSel(){
 if(!S.sel.length)return;
 S.doc.parts=S.doc.parts.filter(p=>!S.sel.includes(p.id));S.sel=[];
 commit();syncAll();refreshAll();
}
function duplicate(){
 const ps=selParts();if(!ps.length)return;
 if(S.doc.parts.length+ps.length>MAX_PARTS)return toast('Part limit reached ('+MAX_PARTS+').');
 const gm={},off=S.snap||1,out=[];
 for(const p of ps){
  const c=JSON.parse(JSON.stringify(p));c.id='p'+S.doc.nextId++;c.pos[0]+=off;
  if(c.group){if(!gm[c.group])gm[c.group]='g'+S.doc.nextGroup++;c.group=gm[c.group]}
  S.doc.parts.push(c);out.push(c.id);
 }
 S.sel=out;commit();syncAll();refreshAll();
}
function groupSel(){
 if(S.sel.length<2)return toast('Select two or more parts to group.');
 const g='g'+S.doc.nextGroup++;selParts().forEach(p=>p.group=g);commit();refreshAll();
}
function ungroupSel(){
 const ps=selParts().filter(p=>p.group);if(!ps.length)return;
 const gs=new Set(ps.map(p=>p.group));
 S.doc.parts.forEach(p=>{if(gs.has(p.group))p.group=''});commit();refreshAll();
}
function focus(){
 const ps=selParts();if(!ps.length)return;
 const c=center(ps);S.cam.target.set(c[0],c[1],c[2]);
 let r=0;for(const p of ps)r=Math.max(r,Math.hypot(...p.size)/2+Math.hypot(p.pos[0]-c[0],p.pos[1]-c[1],p.pos[2]-c[2]));
 S.cam.dist=clamp(r*2.6,6,300);
}
function center(ps){const c=[0,0,0];for(const p of ps)for(let i=0;i<3;i++)c[i]+=p.pos[i];return c.map(v=>v/ps.length)}

/* ---------- adding things ---------- */
function dropPoint(){
 const s=S.snap||1;const t=S.cam.target;
 return [Math.round(t.x/s)*s,0,Math.round(t.z/s)*s];
}
function insert(parts,grouped){
 if(S.doc.parts.length+parts.length>MAX_PARTS)return toast('Part limit reached ('+MAX_PARTS+').');
 const d=dropPoint(),g=grouped?'g'+S.doc.nextGroup++:'';
 for(const p of parts){p.id='p'+S.doc.nextId++;p.pos=[p.pos[0]+d[0],p.pos[1]+d[1],p.pos[2]+d[2]];p.group=g}
 S.doc.parts.push(...parts);S.sel=parts.map(p=>p.id);
 commit();syncAll();refreshAll();
}
function addBlock(b){insert([mk(b.type,[0,b.size[1]/2,0],b.size,{name:b.name})],false)}
function addStruct(s){const l=s.make();insert(l,l.length>1)}

/* ---------- three.js scene ---------- */
let GEO=null;
function geometries(T){
 if(GEO)return GEO;
 const sh=new T.Shape();sh.moveTo(-.5,-.5);sh.lineTo(.5,-.5);sh.lineTo(-.5,.5);sh.closePath();
 const w=new T.ExtrudeGeometry(sh,{depth:1,bevelEnabled:false});w.translate(0,0,-.5);
 GEO={block:new T.BoxGeometry(1,1,1),sphere:new T.SphereGeometry(.5,32,20),cylinder:new T.CylinderGeometry(.5,.5,1,32),wedge:w};
 return GEO;
}
function buildScene(){
 const T=S.T,ui=S.ui,cv=ui.canvas;
 const r=S.renderer=new T.WebGLRenderer({canvas:cv,antialias:true});
 r.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
 r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
 const sc=S.scene=new T.Scene();sc.background=new T.Color(0xa9cdf5);sc.fog=new T.Fog(0xa9cdf5,200,600);
 sc.add(new T.HemisphereLight(0xffffff,0x6c88b0,.85));
 const sun=new T.DirectionalLight(0xffffff,.75);sun.position.set(60,100,40);sun.castShadow=true;
 sun.shadow.mapSize.set(2048,2048);const sc2=sun.shadow.camera;sc2.left=sc2.bottom=-90;sc2.right=sc2.top=90;sc2.near=1;sc2.far=300;
 sc.add(sun);
 S.camera=new T.PerspectiveCamera(60,1,.1,1500);
 S.parts=new T.Group();sc.add(S.parts);
 S.ray=new T.Raycaster();
 buildGizmo();
 const resize=()=>{const w=ui.vp.clientWidth,h=ui.vp.clientHeight;if(!w||!h)return;r.setSize(w,h,false);S.camera.aspect=w/h;S.camera.updateProjectionMatrix()};
 S.ro=new ResizeObserver(resize);S.ro.observe(ui.vp);resize();
 setTool('select');
 // pointer + keyboard
 on(cv,'contextmenu',e=>e.preventDefault());
 on(cv,'pointerdown',pDown);on(window,'pointermove',pMove);on(window,'pointerup',pUp);
 on(cv,'wheel',e=>{e.preventDefault();S.cam.dist=clamp(S.cam.dist*Math.exp(e.deltaY*.001),3,400)},{passive:false});
 on(window,'keydown',kDown);on(window,'keyup',e=>{delete S.keys[e.key.toLowerCase()]});
 on(window,'blur',()=>{S.keys={}});
}
function applyMesh(p){
 let m=S.meshes.get(p.id);
 if(!m){m=new S.T.Mesh(geometries(S.T)[p.type]||GEO.block,new S.T.MeshStandardMaterial());
  m.rotation.order='YXZ';m.castShadow=m.receiveShadow=true;m.userData.id=p.id;S.parts.add(m);S.meshes.set(p.id,m)}
 paint(m,p);
 return m;
}
function paint(m,p){
 m.position.set(p.pos[0],p.pos[1],p.pos[2]);m.scale.set(p.size[0],p.size[1],p.size[2]);
 m.rotation.set(rad(p.rot[0]),rad(p.rot[1]),rad(p.rot[2]));
 const d=MATS[p.mat]||MATS.Plastic,mt=m.material;
 mt.color.set(p.color);mt.roughness=d.r;mt.metalness=d.m;
 mt.emissive.set(d.e?p.color:0x000000);mt.emissiveIntensity=d.e?.9:0;
 const al=Math.max(p.alpha||0,d.a||0);
 mt.transparent=al>0;mt.opacity=1-al;mt.depthWrite=al<.5;mt.needsUpdate=true;
 m.castShadow=al<.5;
}
function syncAll(){
 const ids=new Set(S.doc.parts.map(p=>p.id));
 for(const [id,m] of [...S.meshes]){if(!ids.has(id)){S.parts.remove(m);m.material.dispose();S.meshes.delete(id)}}
 S.doc.parts.forEach(applyMesh);
 updateOutlines();
}
function updateOutlines(){
 for(const [id,m] of S.meshes){
  const o=m.getObjectByName('outline'),want=S.sel.includes(id);
  if(o&&!want){m.remove(o);o.geometry.dispose();o.material.dispose()}
  if(!o&&want){const l=new S.T.LineSegments(new S.T.EdgesGeometry(m.geometry),new S.T.LineBasicMaterial({color:0xffc400,depthTest:false,transparent:true}));
   l.name='outline';l.renderOrder=900;l.raycast=()=>{};m.add(l)}
 }
}

/* ---------- gizmos ---------- */
function buildGizmo(){
 const T=S.T,G=S.gizmo={root:new T.Group(),move:new T.Group(),scale:new T.Group(),rot:new T.Group()};
 const bm=c=>new T.MeshBasicMaterial({color:c,depthTest:false,transparent:true,opacity:.95});
 const tag=(m,kind,axis,sign)=>{m.userData={kind,axis,sign:sign||1};m.renderOrder=1000;return m};
 for(let a=0;a<3;a++){
  // move arrow
  const arrow=new T.Group();
  const shaft=tag(new T.Mesh(new T.CylinderGeometry(.06,.06,1,8),bm(AXC[a])),'move',a);shaft.position.y=.6;
  const cone=tag(new T.Mesh(new T.ConeGeometry(.17,.4,12),bm(AXC[a])),'move',a);cone.position.y=1.3;
  arrow.add(shaft,cone);
  if(a===0)arrow.rotation.z=-Math.PI/2;if(a===2)arrow.rotation.x=Math.PI/2;
  G.move.add(arrow);
  // rotate ring
  const ring=tag(new T.Mesh(new T.TorusGeometry(1.6,.05,8,64),bm(AXC[a])),'rot',a);
  if(a===0)ring.rotation.y=Math.PI/2;if(a===1)ring.rotation.x=Math.PI/2;
  G.rot.add(ring);
  // scale handles (both ends)
  for(const s of [1,-1]){const h=tag(new T.Mesh(new T.BoxGeometry(1,1,1),bm(AXC[a])),'scale',a,s);G.scale.add(h)}
 }
 G.root.add(G.move,G.scale,G.rot);S.scene.add(G.root);G.root.visible=false;
}
function activeGizmo(){return S.tool==='move'?S.gizmo.move:S.tool==='scale'?S.gizmo.scale:S.tool==='rotate'?S.gizmo.rot:null}
function updateGizmoVisibility(){
 if(!S||!S.gizmo)return;
 const G=S.gizmo,a=activeGizmo();
 const ok=a&&S.sel.length&&(S.tool==='move'||S.sel.length===1);
 G.root.visible=!!ok;G.move.visible=ok&&a===G.move;G.scale.visible=ok&&a===G.scale;G.rot.visible=ok&&a===G.rot;
}
function updateGizmo(){
 const G=S.gizmo;if(!G.root.visible)return;
 const ps=selParts();if(!ps.length)return;
 const c=center(ps);G.root.position.set(c[0],c[1],c[2]);
 const dist=S.camera.position.distanceTo(G.root.position),g=dist*.12;
 G.move.scale.setScalar(g);G.rot.scale.setScalar(g);
 if(S.tool==='scale'&&ps.length===1){
  const p=ps[0];G.root.quaternion.copy(S.meshes.get(p.id).quaternion);
  for(const h of G.scale.children){const a=h.userData.axis;h.position.set(0,0,0);h.position.setComponent(a,h.userData.sign*(p.size[a]/2+.45*g));h.scale.setScalar(g*.28)}
 }else G.root.quaternion.identity();
}

/* ---------- pointer / camera ---------- */
const ndc=e=>{const r=S.ui.canvas.getBoundingClientRect();return new S.T.Vector2((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1)};
function setRay(e){S.ray.setFromCamera(ndc(e),S.camera);return S.ray.ray}
function hitGizmo(e){
 const a=activeGizmo();if(!a||!S.gizmo.root.visible)return null;
 setRay(e);S.gizmo.root.updateMatrixWorld(true);
 const hs=S.ray.intersectObjects(a.children,true).filter(h=>h.object.userData.kind);
 return hs.length?hs[0].object.userData:null;
}
function hitPart(e){
 setRay(e);const hs=S.ray.intersectObjects([...S.meshes.values()],false);
 return hs.length?hs[0].object.userData.id:null;
}
function pDown(e){
 S.ui.canvas.focus();
 if(e.button===2||e.button===1){
  S.rmb=true;S.cam.mode=(e.button===1||e.shiftKey)?'pan':'orbit';S.cam.lx=e.clientX;S.cam.ly=e.clientY;
  S.ui.canvas.setPointerCapture(e.pointerId);return;
 }
 if(e.button!==0)return;
 const gh=hitGizmo(e);
 if(gh){startDrag(gh,e);S.ui.canvas.setPointerCapture(e.pointerId);return}
 S.click={x:e.clientX,y:e.clientY,e};
}
function pMove(e){
 if(!S)return;
 if(S.rmb){
  const dx=e.clientX-S.cam.lx,dy=e.clientY-S.cam.ly;S.cam.lx=e.clientX;S.cam.ly=e.clientY;
  if(S.cam.mode==='pan'){
   const k=S.cam.dist*.0016,cam=S.camera;const right=new S.T.Vector3().setFromMatrixColumn(cam.matrix,0),up=new S.T.Vector3().setFromMatrixColumn(cam.matrix,1);
   S.cam.target.addScaledVector(right,-dx*k).addScaledVector(up,dy*k);
  }else{S.cam.yaw-=dx*.005;S.cam.pitch=clamp(S.cam.pitch+dy*.005,-1.5,1.5)}
  return;
 }
 if(S.drag){dragTo(e);return}
}
function pUp(e){
 if(!S)return;
 if(e.button===2||e.button===1){S.rmb=false;return}
 if(S.drag){S.drag=null;commit();refreshProps();return}
 if(S.click&&e.button===0){
  const c=S.click;S.click=null;
  if(Math.hypot(e.clientX-c.x,e.clientY-c.y)<5){
   const id=hitPart(e);
   if(id)pick(id,e);else if(!e.shiftKey){S.sel=[];refreshAll()}
  }
 }
}
function startDrag(h,e){
 const ps=selParts(),c=center(ps),C=new S.T.Vector3(c[0],c[1],c[2]);
 const d={kind:h.kind,axis:h.axis,sign:h.sign,C,orig:ps.map(p=>({id:p.id,pos:p.pos.slice(),size:p.size.slice(),rot:p.rot.slice()}))};
 if(h.kind==='rot'){
  const N=new S.T.Vector3(...AXV[h.axis]);d.N=N;
  d.u=Math.abs(N.y)<.9?new S.T.Vector3(0,1,0).cross(N).normalize():new S.T.Vector3(1,0,0);d.w=new S.T.Vector3().crossVectors(N,d.u);
  const a=planeAngle(d,setRay(e));if(a==null)return;d.a0=a;
  const m=S.meshes.get(ps[0].id);d.q0=m.quaternion.clone();
 }else{
  let D=new S.T.Vector3(...AXV[h.axis]);
  if(h.kind==='scale')D.applyQuaternion(S.meshes.get(ps[0].id).quaternion);
  d.D=D;d.t0=axisParam(d,setRay(e));if(d.t0==null)return;
 }
 S.drag=d;
}
function axisParam(d,ray){ // parameter along the axis line closest to the mouse ray
 const D=d.D,w0=d.C.clone().sub(ray.origin),b=D.dot(ray.direction),dd=D.dot(w0),ee=ray.direction.dot(w0),den=1-b*b;
 if(Math.abs(den)<1e-4)return null;return (b*ee-dd)/den;
}
function planeAngle(d,ray){
 const den=ray.direction.dot(d.N);if(Math.abs(den)<1e-4)return null;
 const t=d.C.clone().sub(ray.origin).dot(d.N)/den;if(t<0)return null;
 const P=ray.origin.clone().addScaledVector(ray.direction,t).sub(d.C);
 return Math.atan2(P.dot(d.w),P.dot(d.u));
}
const snapTo=(v,s)=>s>0?Math.round(v/s)*s:v;
function dragTo(e){
 const d=S.drag,ray=setRay(e),T=S.T;
 if(d.kind==='move'){
  const t=axisParam(d,ray);if(t==null)return;
  const dl=snapTo(t-d.t0,S.snap);
  for(const o of d.orig){const p=S.doc.parts.find(x=>x.id===o.id);p.pos=o.pos.slice();p.pos[d.axis]=clamp(o.pos[d.axis]+dl,-5000,5000);applyMesh(p)}
 }else if(d.kind==='scale'){
  const t=axisParam(d,ray);if(t==null)return;
  const o=d.orig[0],p=S.doc.parts.find(x=>x.id===o.id);
  const dl=snapTo(t-d.t0,S.snap)*d.sign,ns=clamp(o.size[d.axis]+dl,.1,2048),real=ns-o.size[d.axis];
  p.size=o.size.slice();p.size[d.axis]=ns;
  const sh=d.D.clone().multiplyScalar(d.sign*real/2);
  p.pos=[o.pos[0]+sh.x,o.pos[1]+sh.y,o.pos[2]+sh.z];applyMesh(p);
 }else if(d.kind==='rot'){
  const a=planeAngle(d,ray);if(a==null)return;
  let da=a-d.a0;if(S.snap>0)da=Math.round(da/rad(15))*rad(15);
  const q=new T.Quaternion().setFromAxisAngle(d.N,da).multiply(d.q0);
  const eu=new T.Euler(0,0,0,'YXZ').setFromQuaternion(q);
  const p=S.doc.parts.find(x=>x.id===d.orig[0].id);p.rot=[deg(eu.x),deg(eu.y),deg(eu.z)].map(v=>Math.round(v*100)/100);applyMesh(p);
 }
 refreshProps();
}

/* ---------- keyboard ---------- */
function kDown(e){
 if(!S||S.playing)return;
 const tg=e.target&&e.target.tagName;if(tg==='INPUT'||tg==='TEXTAREA'||tg==='SELECT')return;
 const k=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
 if(ctrl){
  if(k==='z'){e.preventDefault();e.shiftKey?redo():undo()}
  else if(k==='y'){e.preventDefault();redo()}
  else if(k==='d'){e.preventDefault();duplicate()}
  else if(k==='g'){e.preventDefault();e.shiftKey?ungroupSel():groupSel()}
  return;
 }
 if(S.rmb){S.keys[k]=1;return}
 if(k==='delete'||k==='backspace'){e.preventDefault();deleteSel()}
 else if(k==='f')focus();
 else if(k==='escape'){S.sel=[];refreshAll()}
 else if(k==='q')setTool('select');else if(k==='w')setTool('move');else if(k==='e')setTool('scale');else if(k==='r')setTool('rotate');
}

/* ---------- frame ---------- */
function frame(dt){
 if(S.playing)return;
 const c=S.cam,T=S.T;
 if(S.rmb){ // fly the camera target
  const f=new T.Vector3();S.camera.getWorldDirection(f);f.y=0;if(f.lengthSq()<1e-6)f.set(0,0,-1);f.normalize();
  const r=new T.Vector3().crossVectors(f,new T.Vector3(0,1,0)),sp=(S.keys.shift?60:24)*dt;
  if(S.keys.w)c.target.addScaledVector(f,sp);if(S.keys.s)c.target.addScaledVector(f,-sp);
  if(S.keys.d)c.target.addScaledVector(r,sp);if(S.keys.a)c.target.addScaledVector(r,-sp);
  if(S.keys.e)c.target.y+=sp;if(S.keys.q)c.target.y-=sp;
 }
 const cp=Math.cos(c.pitch);
 S.camera.position.set(c.target.x+c.dist*cp*Math.sin(c.yaw),c.target.y+c.dist*Math.sin(c.pitch),c.target.z+c.dist*cp*Math.cos(c.yaw));
 S.camera.lookAt(c.target);S.camera.updateMatrixWorld();
 updateGizmo();
 S.renderer.render(S.scene,S.camera);
}

/* ---------- play mode (used by Workshop's Play button and by published games) ---------- */
let PL=null;
const SPH=[[.5,.5],[2.2,.8],[4.2,.8]]; // [height above feet, radius] collision spheres, 5 studs tall
const STEP=1/90;
function cpTri(px,py,hx,hy){
 if(px>=-hx&&py>=-hy&&px/hx+py/hy<=0)return [px,py];
 const V=[[-hx,-hy],[hx,-hy],[-hx,hy]];let best=null,bd=1e18;
 for(let i=0;i<3;i++){const a=V[i],b=V[(i+1)%3],dx=b[0]-a[0],dy=b[1]-a[1],
  t=clamp(((px-a[0])*dx+(py-a[1])*dy)/(dx*dx+dy*dy),0,1),x=a[0]+dx*t,y=a[1]+dy*t,d=(px-x)*(px-x)+(py-y)*(py-y);
  if(d<bd){bd=d;best=[x,y]}}
 return best;
}
function closest(c,l,out){ // closest point on the solid, in the part's own (unrotated) space
 const h=c.h;
 if(c.type==='sphere'){const r=(h[0]+h[1]+h[2])/3,len=l.length();if(len<=r)out.copy(l);else out.copy(l).multiplyScalar(r/len)}
 else if(c.type==='cylinder'){const r=(h[0]+h[2])/2;let x=l.x,z=l.z;const rl=Math.hypot(x,z);if(rl>r){x*=r/rl;z*=r/rl}out.set(x,clamp(l.y,-h[1],h[1]),z)}
 else if(c.type==='wedge'){const p=cpTri(l.x,l.y,h[0],h[1]);out.set(p[0],p[1],clamp(l.z,-h[2],h[2]))}
 else out.set(clamp(l.x,-h[0],h[0]),clamp(l.y,-h[1],h[1]),clamp(l.z,-h[2],h[2]));
}
function stopPlay(silent){
 if(!PL)return;const H=PL;PL=null;H.dead=true;musicStop();
 cancelAnimationFrame(H.raf);clearInterval(H.iv);clearInterval(H.bt);if(H.sb)H.sb.stop();H.timers.forEach(clearTimeout);H.ls.forEach(([t,e,f,o])=>t.removeEventListener(e,f,o));
 if(H.ro)H.ro.disconnect();try{H.r.dispose()}catch(e){}
 H.host.classList.remove('wsfull');document.documentElement.classList.remove('wsfs');
 if(document.fullscreenElement){try{document.exitFullscreen().catch(()=>{})}catch(e){}}
 H.host.innerHTML='';
 if(!silent&&H.opt.onStop)H.opt.onStop();
}
// Head: a cylinder with rounded top and bottom edges (like a Roblox head). Built by spinning a profile around the vertical axis.
function roundedHead(T,r,h,b){
 const p=[new T.Vector2(0,-h/2)],n=6;
 for(let i=0;i<=n;i++){const a=-Math.PI/2+i/n*Math.PI/2;p.push(new T.Vector2(r-b+Math.cos(a)*b,-h/2+b+Math.sin(a)*b))}
 for(let i=0;i<=n;i++){const a=i/n*Math.PI/2;p.push(new T.Vector2(r-b+Math.cos(a)*b,h/2-b+Math.sin(a)*b))}
 p.push(new T.Vector2(0,h/2));
 return new T.LatheGeometry(p,32);
}
// Face: face.png (next to logo.png) is wrapped onto the front of the head. The picture is loaded once; if the file is missing the head is simply left plain.
const FACE={img:null,failed:false,loading:false,wait:[]};
function addFace(T,head,r,band){
 const put=im=>{
  const tex=new T.Texture(im);tex.needsUpdate=true;
  const th=Math.min(2.2,band*((im.width/im.height)||1)/r); // as wide as the picture's shape needs, so it is not stretched
  const m=new T.Mesh(new T.CylinderGeometry(r+.006,r+.006,band,32,1,true,-th/2,th),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  head.add(m);
 };
 if(FACE.img)return put(FACE.img);
 if(FACE.failed)return;
 FACE.wait.push(put);
 if(FACE.loading)return;FACE.loading=true;
 const im=new Image();
 im.onload=()=>{FACE.img=im;FACE.wait.splice(0).forEach(f=>{try{f(im)}catch(e){}})};
 im.onerror=()=>{FACE.failed=true;FACE.wait.length=0};
 im.src='face.png';
}
// A box with softened edges: the same size as a plain box, with the corners and edges rounded by b. Shapes are made once and reused.
const SOFT=new Map();
function softBox(T,w,h,d,b){
 const key=[w,h,d,b].join(',');if(SOFT.has(key))return SOFT.get(key);
 const g=new T.BoxGeometry(w,h,d,5,5,5),p=g.attributes.position,nr=g.attributes.normal;
 const hx=w/2,hy=h/2,hz=d/2,cl=(v,m)=>Math.max(-m,Math.min(m,v));
 const at=(v,hh)=>{const k=Math.round((v/hh+1)/2*5);return[-hh,-hh+b*.5,-hh+b,hh-b,hh-b*.5,hh][k]}; // put the grid lines where the rounded edge starts, so the curve has a few steps
 for(let i=0;i<p.count;i++){
  const x=at(p.getX(i),hx),y=at(p.getY(i),hy),z=at(p.getZ(i),hz);
  const cx=cl(x,hx-b),cy=cl(y,hy-b),cz=cl(z,hz-b),dx=x-cx,dy=y-cy,dz=z-cz,l=Math.hypot(dx,dy,dz)||1;
  p.setXYZ(i,cx+dx/l*b,cy+dy/l*b,cz+dz/l*b);nr.setXYZ(i,dx/l,dy/l,dz/l);
 }
 SOFT.set(key,g);return g;
}
function makeAvatar(T,body,limb){
 const av=new T.Group(),mat=c=>new T.MeshStandardMaterial({color:c,roughness:.6});
 const bx=(parent,wd,h,d,c,x,y,b)=>{const m=new T.Mesh(softBox(T,wd,h,d,b),mat(c));m.position.set(x,y,0);m.castShadow=true;parent.add(m)};
 const pivot=(x,y)=>{const g=new T.Group();g.position.set(x,y,0);av.add(g);return g};
 bx(av,1.8,2,1,body,0,2.7,.08); // torso (a little softer than a box, not as round as the head)
 const ll=pivot(-.5,1.7),rl=pivot(.5,1.7),la=pivot(-1.25,3.65),ra=pivot(1.25,3.65); // hips and shoulders
 bx(ll,.8,1.7,.9,0x27408b,0,-.85,.07);bx(rl,.8,1.7,.9,0x27408b,0,-.85,.07);bx(la,.6,1.9,.8,limb,0,-.95,.06);bx(ra,.6,1.9,.8,limb,0,-.95,.06);
 const HR=.68,HH=1.15,HB=.16; // head: radius, height, rounded-edge size
 const head=new T.Mesh(roundedHead(T,HR,HH,HB),mat(limb));head.position.y=4.3;head.castShadow=true;av.add(head);
 addFace(T,head,HR,HH-HB*2);
 av.userData.rig={la,ra,ll,rl,t:Math.random()*6,ph:0,walk:0,air:0,ag:0};
 return av;
}
// Sound: footsteps (walk.mp3), the creator's background music, and the player's own volume sliders
const STEP_VOL=.6,STEP_RANGE=70; // loudness of your own steps, and how far away (in game units) other players can still be heard
const AUD_KEY='gb_audio',AUD={music:.7,sfx:.7}; // the player's own sliders, 0 to 1 (0 is off). Saved in the browser and used in every game
try{const sv=JSON.parse(localStorage.getItem(AUD_KEY)||'{}');for(const k of ['music','sfx'])if(typeof sv[k]==='number'&&isFinite(sv[k]))AUD[k]=Math.min(1,Math.max(0,sv[k]))}catch(e){}
let stepCtx=null,stepBuf=null,stepListener=null,sfxGain=null,musGain=null,musSrc=null,musTok=0,musLevel=.5;
const audLevel=v=>v*v; // sliders feel more even this way
function audApply(){if(!stepCtx)return;const t=stepCtx.currentTime;sfxGain.gain.setTargetAtTime(audLevel(AUD.sfx),t,.03);musGain.gain.setTargetAtTime(audLevel(AUD.music)*musLevel,t,.03)}
function audSet(k,v){AUD[k]=Math.min(1,Math.max(0,+v||0));try{localStorage.setItem(AUD_KEY,JSON.stringify(AUD))}catch(e){}audApply()}
function stepsInit(listener){
 stepListener=listener;
 if(stepCtx)return;
 try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;stepCtx=new AC();
  sfxGain=stepCtx.createGain();musGain=stepCtx.createGain();sfxGain.connect(stepCtx.destination);musGain.connect(stepCtx.destination);audApply();
  fetch('walk.mp3').then(r=>{if(!r.ok)throw new Error('walk.mp3 '+r.status);return r.arrayBuffer()}).then(b=>stepCtx.decodeAudioData(b)).then(b=>{stepBuf=b}).catch(e=>console.warn('footsteps off:',e&&e.message||e));
  try{Object.assign(sfxBuf,synthSounds(stepCtx))}catch(e){}
  for(const [k,f] of Object.entries(SFX_FILES))fetch(f).then(r=>{if(!r.ok)throw 0;return r.arrayBuffer()}).then(b=>stepCtx.decodeAudioData(b)).then(buf=>{if(k==='gun')sfxBuf.gun=sfxBuf.rifle=sfxBuf.shotgun=buf;else sfxBuf[k]=buf}).catch(()=>{}); // a missing file just keeps the built-in sound
  // browsers keep sound blocked until you click or press a key, so wake it on the first one
  const wake=()=>{if(stepCtx&&stepCtx.state!=='running')stepCtx.resume()};
  for(const ev of ['pointerdown','keydown','touchstart'])window.addEventListener(ev,wake,{passive:true});
  wake();
 }catch(e){stepCtx=null}
}
function musicStop(){musTok++;if(musSrc){try{musSrc.stop()}catch(e){}musSrc=null}}
function musicStart(url,vol){ // loops the game's background music until the player leaves
 musicStop();if(!url||!stepCtx)return;
 const tok=musTok;musLevel=Math.min(1,Math.max(.05,(+vol||50)/100));audApply();
 fetch(url).then(r=>{if(!r.ok)throw new Error('music '+r.status);return r.arrayBuffer()}).then(b=>stepCtx.decodeAudioData(b)).then(buf=>{
  if(tok!==musTok)return; // the game was left while the music was still loading
  const s=stepCtx.createBufferSource();s.buffer=buf;s.loop=true;s.connect(musGain);s.start();musSrc=s;
 }).catch(e=>console.warn('music off:',e&&e.message||e));
}
// Game sounds. Put files next to index.html to use your own (sword-draw.mp3, sword-swing.mp3, gun.mp3, jump.mp3, death.mp3).
// Any file that is missing is replaced by a simple built-in sound, so everything makes noise right away.
const SFX_FILES={draw:'sword-draw.mp3',swing:'sword-swing.mp3',gun:'gun.mp3',jump:'jump.mp3',death:'death.mp3'};
const SFX_LOUD={draw:.5,swing:.55,gun:.6,jump:.45,death:.7},SFX_RANGE={draw:50,swing:60,gun:140,jump:50,death:100}; // how loud each is, and how far away other players can hear it
const GUNSND={pistol:'gun',rifle:'rifle',shotgun:'shotgun'},sfxBuf={};
function synthSounds(ctx){
 const sr=ctx.sampleRate,TAU=Math.PI*2,nz=()=>Math.random()*2-1;
 const mk=(secs,fn)=>{const n=Math.floor(sr*secs),b=ctx.createBuffer(1,n,sr),d=b.getChannelData(0);for(let i=0;i<n;i++){const v=fn(i/sr,i/n);d[i]=v>1?1:v<-1?-1:v}return b};
 const boom=(secs,decay,bass,hiss)=>{let ph=0;return mk(secs,t=>{ph+=TAU*(45+bass*Math.exp(-t*22))/sr;return(nz()*hiss+Math.sin(ph)*.9)*Math.exp(-t*decay)})};
 let lp=0;
 return{
  swing:(lp=0,mk(.28,(t,p)=>{lp+=(.08+.5*Math.sin(Math.PI*p))*(nz()-lp);return lp*Math.pow(Math.sin(Math.PI*p),1.5)*1.7})),
  draw:(lp=0,mk(.42,(t,p)=>{lp+=.15*(nz()-lp);const scrape=(nz()-lp)*Math.min(1,p*14)*Math.pow(1-p,1.4)*.8,ring=t>.2?Math.sin(TAU*2800*(t-.2))*Math.exp(-(t-.2)*14)*.4:0;return scrape+ring})),
  gun:boom(.3,26,130,1),
  rifle:boom(.2,40,90,.9),
  shotgun:boom(.55,13,170,1.1),
  jump:(lp=0,mk(.2,(t,p)=>{lp+=TAU*(260+280*p)/sr;return Math.sin(lp)*Math.pow(1-p,1.5)*.6})),
  death:(lp=0,mk(.75,(t,p)=>{lp+=TAU*(60+360*Math.exp(-t*3.2))/sr;return(Math.sin(lp)*.8+nz()*.25*Math.exp(-t*6))*Math.pow(1-p,1.2)}))
 };
}
function sfxPlay(buf,av,loud,range,vary){
 if(!stepCtx||!buf||!av||!AUD.sfx)return;
 let vol=loud;
 if(av!==stepListener){if(!stepListener)return;const d=Math.hypot(av.position.x-stepListener.position.x,av.position.z-stepListener.position.z);vol=loud*Math.max(0,1-d/range);if(vol<.02)return} // other players get quieter with distance
 try{
  if(stepCtx.state!=='running'){stepCtx.resume();return} // still blocked: skip instead of queueing sounds that would all play at once
  const s=stepCtx.createBufferSource(),g=stepCtx.createGain();
  s.buffer=buf;s.playbackRate.value=1-vary+Math.random()*2*vary;g.gain.value=vol; // tiny pitch change so it does not sound like a machine
  s.connect(g);g.connect(sfxGain);s.start();
 }catch(e){}
}
const footstep=av=>sfxPlay(stepBuf,av,STEP_VOL,STEP_RANGE,.07);
function sfx(name,av){const k=name==='rifle'||name==='shotgun'?'gun':name;sfxPlay(sfxBuf[name],av,SFX_LOUD[k]||.5,SFX_RANGE[k]||60,.05)}
// R6-style animation: arms and legs swing from the shoulders and hips (opposite arm and leg together), arms sway gently when standing, arms go up in the air
const SWING=.65; // how far arms and legs swing while walking. 1 is the original size, 0.5 is half as far
function animateAvatar(av,dt,moving,onGround){
 const R=av.userData.rig;if(!R)return;
 dt=Math.min(Math.max(dt,0),.1);const k=Math.min(1,dt*12);
 R.t+=dt;R.ag=onGround?0:R.ag+dt;
 const air=R.ag>.12?1:0;
 R.air+=(air-R.air)*k;R.walk+=((moving&&!air?1:0)-R.walk)*k;
 if(moving&&!air){R.ph+=dt*9;const st=Math.floor((R.ph-Math.PI/2)/Math.PI);if(R.st===undefined)R.st=st;if(st!==R.st){R.st=st;footstep(av)}} // a step every half swing
 const sw=Math.sin(R.ph),id=Math.sin(R.t*1.7),A=1-R.air,w=R.walk;
 R.la.rotation.x=(sw*w*SWING+id*.07*(1-w))*A-2.7*R.air;
 R.ra.rotation.x=(-sw*w*SWING-id*.07*(1-w))*A-2.7*R.air;
 R.ll.rotation.x=-sw*.85*w*SWING*A+.2*R.air;
 R.rl.rotation.x=sw*.85*w*SWING*A-.2*R.air;
 R.la.rotation.z=(-.04+id*.03)*(1-w)*A;
 R.ra.rotation.z=(.04-id*.03)*(1-w)*A;
 const u=av.userData,hd=u.hold; // holding a weapon: the right arm takes over
 if(u.swing>0)u.swing=Math.max(0,u.swing-dt);if(u.kick>0)u.kick=Math.max(0,u.kick-dt*3);
 if(hd==='gun'){R.ra.rotation.x=-1.52-(u.kick||0);R.ra.rotation.z=0}
 else if(hd==='sword'){if(u.swing>0){const t=1-u.swing/.32;R.ra.rotation.x=-2.6+3.3*Math.min(1,t*1.25)}else R.ra.rotation.x=-.55;R.ra.rotation.z=0}
}
function makeBubble(T,text){
 const W=512,pad=24,c=document.createElement('canvas');c.width=W;let x=c.getContext('2d');
 const font='bold 30px "Trebuchet MS",Verdana,sans-serif';x.font=font;
 const max=W-pad*2,lines=[];let cur='';const push=()=>{if(cur){lines.push(cur);cur=''}};
 for(let wd of String(text).split(/\s+/).filter(Boolean)){
  while(x.measureText(wd).width>max){let i=wd.length-1;while(i>1&&x.measureText(wd.slice(0,i)).width>max)i--;push();lines.push(wd.slice(0,i));wd=wd.slice(i)}
  const t=cur?cur+' '+wd:wd;if(x.measureText(t).width<=max)cur=t;else{push();cur=wd}
 }
 push();
 const L=lines.slice(0,4);if(lines.length>4)L[3]=L[3].replace(/.{0,3}$/,'')+'...';
 const lh=38,bh=L.length*lh+pad,H=bh+30;c.height=H;x=c.getContext('2d');x.font=font;
 const r=22,l=5,t=5,rt=W-5,b=bh;
 x.beginPath();x.moveTo(l+r,t);x.arcTo(rt,t,rt,b,r);x.arcTo(rt,b,l,b,r);
 x.lineTo(W/2+16,b);x.lineTo(W/2,b+24);x.lineTo(W/2-16,b);
 x.arcTo(l,b,l,t,r);x.arcTo(l,t,rt,t,r);x.closePath();
 x.fillStyle='#fff';x.fill();x.lineWidth=6;x.strokeStyle='#143f9c';x.lineJoin='round';x.stroke();
 x.fillStyle='#0a2458';x.textAlign='center';x.textBaseline='middle';
 L.forEach((s,i)=>x.fillText(s,W/2,pad/2+8+lh*i+lh/2));
 const s=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(c),transparent:true,depthTest:false}));
 s.scale.set(11,11*H/W,1);s.position.y=7.5+s.scale.y/2;s.renderOrder=6;return s;
}
const TIERC={bronze:['#cd7f32','#6b3d12'],silver:['#dfe5ee','#5f6b7c'],gold:['#ffd23f','#9a6a00']};
function drawKeystone(x,cx,cy,sc,tier){ // a small keystone; the Gold one has a star on it
 const [f,k]=TIERC[tier];x.save();x.translate(cx,cy);x.scale(sc,sc);
 x.beginPath();x.moveTo(-8,-9);x.lineTo(8,-9);x.lineTo(5,9);x.lineTo(-5,9);x.closePath();
 x.fillStyle=f;x.fill();x.lineWidth=1.6;x.strokeStyle=k;x.lineJoin='round';x.stroke();
 if(tier==='gold'){x.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?2.2:5;x[i?'lineTo':'moveTo'](Math.cos(a)*r,-1+Math.sin(a)*r)}x.closePath();x.fillStyle='#fff6c8';x.fill();x.lineWidth=.8;x.stroke()}
 else{x.fillStyle=k;x.beginPath();x.arc(0,-2.5,2,0,Math.PI*2);x.fill();x.fillRect(-.8,-1.5,1.6,5)}
 x.restore();
}
/* ---------- weapons: swords and basic guns ---------- */
const WEAPONS={
 sword:{name:'Sword',melee:true,dmg:25,range:7.5,cd:.55},
 pistol:{name:'Pistol',dmg:14,range:160,cd:.38},
 rifle:{name:'Rifle',dmg:9,range:220,cd:.12,auto:true,spread:.012},
 shotgun:{name:'Shotgun',dmg:8,pellets:6,range:55,cd:.9,spread:.1}
};
function makeWeapon(T,id){ // held in the right hand. The sword points forward; guns point along the arm
 const g=new T.Group(),mt=(c,m)=>new T.MeshStandardMaterial({color:c,roughness:m>.4?m:.35,metalness:m>.4?0:.7});
 const box=(w,h,d,c,x,y,z,m)=>{const b=new T.Mesh(new T.BoxGeometry(w,h,d),mt(c,m));b.position.set(x,y,z);b.castShadow=true;g.add(b)};
 if(id==='sword'){box(.1,.5,3.4,0xe3e9f2,0,0,2.2,.2);box(.2,1.2,.22,0xffd23f,0,0,.5,.3);box(.2,.2,.9,0x6b3d12,0,0,0,.9);g.position.set(0,-1.9,.1)}
 else{
  const L=id==='pistol'?1.4:id==='rifle'?3.2:3.0;
  box(.3,L,.42,0x2b2f36,0,-L/2,0,.2);box(.26,.55,.3,0x4a3420,0,-.1,-.38,.9);
  if(id!=='pistol')box(.3,.9,.5,0x6b3d12,0,.45,-.05,.9);
  if(id==='shotgun')box(.44,1,.5,0x6b3d12,0,-L*.6,-.06,.9);
  if(id==='rifle')box(.26,.5,.4,0x1b1b1f,0,-L*.45,-.4,.2);
  g.position.set(0,-1.9,0);
 }
 return g;
}
function flashAvatar(g,on){g.traverse(o=>{const m=o.material;if(m&&m.emissive&&!o.isSprite)m.emissive.set(on?0xff2020:0x000000)})}
function nameTag(T,name,tier,founder,color){
 const H=founder?96:64,oy=H-64,c=document.createElement('canvas');c.width=320;c.height=H;const x=c.getContext('2d');
 if(founder){ // small "FOUNDER" pill above the name for accounts made before the 2027 release
  x.beginPath();if(x.roundRect)x.roundRect(88,6,144,28,14);else x.rect(88,6,144,28);
  x.fillStyle='#0b2f7a';x.fill();x.lineWidth=3;x.strokeStyle='#ffd23f';x.stroke();
  x.font='bold 20px "Trebuchet MS",Verdana,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillStyle='#ffd23f';x.fillText('FOUNDER',160,21);
 }
 x.font='bold 34px "Trebuchet MS",Verdana,sans-serif';x.textAlign='left';x.textBaseline='middle';x.lineWidth=7;x.strokeStyle='rgba(10,36,88,.9)';
 const t=String(name).slice(0,20),tw=Math.min(250,x.measureText(t).width),sym=TIERC[tier]?38:0,gap=sym?6:0,left=(320-(sym+gap+tw))/2;
 if(sym)drawKeystone(x,left+sym/2,32+oy,2,tier);
 x.strokeText(t,left+sym+gap,34+oy,250);x.fillStyle=color||'#fff';x.fillText(t,left+sym+gap,34+oy,250);
 const s=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(c),transparent:true,depthTest:false}));
 s.scale.set(10,2*H/64,1);s.position.y=6.6+(H-64)/64;s.renderOrder=5;return s;
}
/* ---------- uploaded scripts: run in a locked-down hidden frame, never on the page itself ---------- */
function boot(){
 const ev={},parts=[],post=m=>parent.postMessage(m,'*'),emit=(n,...a)=>{for(const f of ev[n]||[])try{f(...a)}catch(x){post({c:'error',t:String(x.message||x)})}};
 const gb={you:'',players:[],pos:{x:0,y:0,z:0},
  part:p=>{if(parts.length<1000)parts.push(p)},on:(n,f)=>{(ev[n]=ev[n]||[]).push(f)},
  text:t=>post({c:'text',t:String(t)}),toast:t=>post({c:'toast',t:String(t)}),
  teleport:(x,y,z)=>post({c:'tp',v:[x,y,z]}),launch:n=>post({c:'launch',v:+n}),give:id=>post({c:'give',id:String(id)}),setTeam:n=>post({c:'team',v:+n}),heal:n=>post({c:'heal',v:+n}),hurt:n=>post({c:'hurt',v:+n}),respawn:()=>post({c:'respawn'}),effect:n=>post({c:'fx',n}),add:p=>post({c:'add',p}),remove:name=>post({c:'remove',name}),ui:(id,t)=>post({c:'ui',id,t:String(t)}),kill:t=>post({c:'kill',t:String(t||'')}),setSpawn:(x,y,z)=>post({c:'spawn',v:[x,y,z]}),
  set:(name,o)=>post({c:'set',name,o}),send:d=>post({c:'send',d})};
 addEventListener('message',e=>{if(e.source!==parent)return;const m=e.data||{};
  if(m.pos)gb.pos=m.pos;if(m.players)gb.players=m.players;
  if(m.c==='run'){gb.you=m.you||'';try{new Function('gb',m.src)(gb);emit('start');post({c:'done',parts})}catch(x){post({c:'error',t:String(x.message||x)})}}
  else if(m.c==='tick')emit('tick',m.dt);else if(m.c==='ev')emit(m.n,...m.a)});
 post({c:'ready'});
}
function sandbox(host,start,onMsg){
 const f=el('iframe');f.setAttribute('sandbox','allow-scripts');f.style.display='none';
 const h=e=>{if(e.source!==f.contentWindow)return;const m=e.data||{};if(m.c==='ready')f.contentWindow.postMessage(start,'*');else onMsg(m)};
 window.addEventListener('message',h);
 f.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\'"><script>('+boot+')()<\/script>';
 host.appendChild(f);
 return {post:m=>f.contentWindow&&f.contentWindow.postMessage(m,'*'),stop:()=>{window.removeEventListener('message',h);f.remove()}};
}
function buildMap(src){ // runs a map script once and returns the parts it made
 return new Promise((ok,no)=>{let sb;const end=(err,parts)=>{clearTimeout(to);sb.stop();err?no(new Error(err)):ok(parts)};
  const to=setTimeout(()=>end('The map script took too long.'),5000);
  sb=sandbox(document.body,{c:'run',src},m=>{if(m.c==='error')end('Map script error: '+m.t);else if(m.c==='done')m.parts.length?end('',m.parts):end('The map script made no parts. Call gb.part({...}).')});
 });
}
function play(host,world,opt){
 stopPlay();opt=opt||{};host.innerHTML='';
 const T=window.THREE;
 if(!T){host.appendChild(el('p','empty','This game needs three.js, which could not be loaded. Check your connection and refresh the page.'));return null}
 const parts=((world&&world.parts)||[]).slice(0,MAX_PARTS);
 host.classList.add('wsfull');document.documentElement.classList.add('wsfs');
 try{const fs=host.requestFullscreen&&host.requestFullscreen();if(fs&&fs.catch)fs.catch(()=>{})}catch(e){}
 const cv=el('canvas');cv.tabIndex=0;cv.setAttribute('aria-label','Game');host.appendChild(cv);
 const ov=el('div','wsl');ov.setAttribute('role','status');ov.setAttribute('aria-live','polite');host.appendChild(ov);
 const hud=el('div','wsp-hud'),mb=el('button','wsu-menu'),hint=el('div','wsu-hint','Press ESC to open the menu.');
 {const ic=el('span','wsu-burger');ic.append(el('i'),el('i'),el('i'));mb.append(ic,el('span','','Menu'))}
 mb.type='button';mb.title='Open the menu (Esc)';hint.style.visibility='hidden';hud.append(mb,hint);host.appendChild(hud);
 const r=new T.WebGLRenderer({canvas:cv,antialias:true});r.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
 r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
 const ST=gameSettings(world&&world.settings),sc=new T.Scene();sc.background=new T.Color(ST.sky);sc.fog=new T.Fog(new T.Color(ST.sky),200,600);
 const TM=world&&world.teams&&Array.isArray(world.teams.list)&&world.teams.list.length>1?world.teams:null,teamCol=i=>TM&&i!=null&&TM.list[i]?TM.list[i].color:null;
 let myTeam=opt.team!=null?opt.team:(TM&&!opt.net?0:null);
 sc.add(new T.HemisphereLight(0xffffff,0x6c88b0,.85));
 const sun=new T.DirectionalLight(0xffffff,.75);sun.position.set(60,100,40);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
 const s2=sun.shadow.camera;s2.left=s2.bottom=-90;s2.right=s2.top=90;s2.near=1;s2.far=300;sc.add(sun,sun.target);
 const cam=new T.PerspectiveCamera(65,1,.1,1500);
 const G=geometries(T),cols=[];let spawn=null;
 const av=makeAvatar(T,0x2f7bff,0xffd23f);stepsInit(av);musicStart(opt.music,opt.musicVol);
 if(opt.you&&opt.you!=='Guest'){const tg=nameTag(T,opt.you,opt.tier||'',!!opt.founder,teamCol(myTeam));av.userData.tag=tg;av.add(tg)}
 av.visible=false;sc.add(av);
 const pos=new T.Vector3();let sp=[0,4,0];
 let vy=0,grounded=false,face=0;const respawn=()=>{pos.set(sp[0],sp[1],sp[2]);vy=0};
 const cm={yaw:0,pitch:.38,dist:20},keys={},info={up:false,ceil:false,side:false};
 const tS=new T.Vector3(),tL=new T.Vector3(),tQ=new T.Vector3(),tD=new T.Vector3();
 function resolve(p,inf){
  inf.up=inf.ceil=inf.side=false;
  for(let it=0;it<3;it++){let any=false;
   for(const c of cols){
    if(Math.abs(p.x-c.pos.x)>c.R+1.6||Math.abs(p.z-c.pos.z)>c.R+1.6)continue;
    for(const [oy,rr] of SPH){
     tS.set(p.x,p.y+oy,p.z);if(tS.distanceTo(c.pos)>c.R+rr)continue;
     tL.copy(tS).sub(c.pos).applyQuaternion(c.inv);closest(c,tL,tQ);tQ.applyQuaternion(c.q).add(c.pos);
     tD.copy(tS).sub(tQ);const d=tD.length();if(d>=rr)continue;
     if(d<1e-6)tD.set(0,1,0);else tD.multiplyScalar(1/d);
     p.addScaledVector(tD,rr-d+1e-4);any=true;
     if(tD.y>.55)inf.up=true;else if(tD.y<-.55)inf.ceil=true;else inf.side=true;
    }
   }
   if(!any)break;
  }
 }
 const probe=new T.Vector3(),pinfo={up:false,ceil:false,side:false};
 const blocked=p=>{probe.copy(p);resolve(probe,pinfo);return probe.distanceTo(p)>.02};
 const NONE={};
 const dirKey=(a,b)=>{const k=menuOpen?NONE:keys;return (k[a[0]]||k[a[1]]?1:0)-(k[b[0]]||k[b[1]]?1:0)};
 function step(dt){
  const f=dirKey(['KeyW','ArrowUp'],['KeyS','ArrowDown']),rt=dirKey(['KeyD','ArrowRight'],['KeyA','ArrowLeft']);
  let mx=-Math.sin(cm.yaw)*f+Math.cos(cm.yaw)*rt,mz=-Math.cos(cm.yaw)*f-Math.sin(cm.yaw)*rt;
  const ml=Math.hypot(mx,mz);if(ml>0){mx/=ml;mz/=ml;face=Math.atan2(mx,mz)}
  const dx=mx*ST.speed*dt,dz=mz*ST.speed*dt,ox=pos.x,oz=pos.z,oy=pos.y;
  pos.x+=dx;pos.z+=dz;resolve(pos,info);
  if(info.side&&ml>0&&grounded&&Math.hypot(pos.x-ox,pos.z-oz)<Math.hypot(dx,dz)*.6){ // walk up small steps
   const t=new T.Vector3(ox+dx,oy+1.3,oz+dz);if(!blocked(t)){pos.copy(t);vy=0}
  }
  if(!menuOpen&&keys.Space&&grounded){vy=ST.jump;grounded=false;sfx('jump',av);if(net)net.send({ev:'jump'})}
  vy=Math.max(-150,vy-ST.gravity*dt);pos.y+=vy*dt;resolve(pos,info);
  grounded=false;
  if(info.up&&vy<=0){vy=0;grounded=true}
  if(info.ceil&&vy>0)vy=0;
  if(pos.y<-250)respawn();
 }
 const H=PL={raf:0,ls:[],opt,host,r,ro:null,timers:[],dead:false};
 const lis=(t,e,f,o)=>{t.addEventListener(e,f,o);H.ls.push([t,e,f,o])};
 lis(window,'keydown',e=>{if(wOpen){wheelKey(e);return}const t=e.target&&e.target.tagName;if(t==='INPUT'||t==='TEXTAREA'||t==='SELECT')return;
  if(e.code==='Escape'){e.preventDefault();toggleMenu();return}
  if((e.code==='Enter'||e.key==='/')&&net&&!menuOpen){e.preventDefault();openChat();return}
  if(menuOpen)return;
  if(!e.repeat){if(/^Digit[1-9]$/.test(e.code))selectSlot(+e.code.slice(5)-1);else if(e.code==='KeyF')attack(true)}
  keys[e.code]=1;if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault()});
 lis(window,'keyup',e=>{delete keys[e.code]});lis(window,'blur',()=>{for(const k in keys)delete keys[k]});
 let drag=null;
 lis(cv,'pointerdown',e=>{drag={x:e.clientX,y:e.clientY};cv.setPointerCapture(e.pointerId);cv.focus({preventScroll:true})});
 lis(cv,'pointermove',e=>{if(!drag)return;cm.yaw-=(e.clientX-drag.x)*.005;cm.pitch=clamp(cm.pitch+(e.clientY-drag.y)*.005,-.15,1.3);drag.x=e.clientX;drag.y=e.clientY});
 lis(cv,'pointerup',()=>{drag=null});lis(cv,'contextmenu',e=>e.preventDefault());
 lis(cv,'wheel',e=>{e.preventDefault();cm.dist=clamp(cm.dist*Math.exp(e.deltaY*.001),6,80)},{passive:false});

 // live multiplayer: other players are shown as orange avatars with name tags
 const net=opt.net,remotes=new Map();let names=net?net.players.slice():[],started=false,lastSent='',netAcc=0;
 const sendState=force=>{
  if(!net||!started)return;
  const s={x:+pos.x.toFixed(2),y:+pos.y.toFixed(2),z:+pos.z.toFixed(2),r:+av.rotation.y.toFixed(2),w:heldId()},j=JSON.stringify(s);
  if(!force&&j===lastSent)return;lastSent=j;net.send(s);
 };
 const onMsg=(from,d)=>{
  if(!d||typeof d!=='object')return;
  if('gs' in d){emit('message',d.gs,from);return}
  if(d.hit!==undefined){if(d.hit===opt.you&&canHurt(from))hurtMe(d.d,from);return}
  if(d.team!==undefined){const i=Math.round(+d.team);if(net.teams&&TM&&i>=0&&i<TM.list.length){net.teams[from]=i;const r=remotes.get(from);if(r)retag(r.g,from,(net.tiers&&net.tiers[from])||'',!!(net.founders&&net.founders[from]),teamCol(i))}return}
  if(d.ko!==undefined){const rk=remotes.get(from);if(rk)sfx('death',rk.g);if(d.ko===opt.you)toast('You eliminated '+from+'!');return}
  if(d.ev){const r=remotes.get(from);if(!r)return;if(d.ev==='swing'){r.g.userData.swing=.32;sfx('swing',r.g)}else if(d.ev==='jump')sfx('jump',r.g);else if(d.ev==='shot'){r.g.userData.kick=.4;sfx(GUNSND[d.w]||'gun',r.g);const a=vec(d.a),b=vec(d.b);if(a&&b)tracer(new T.Vector3(a[0],a[1],a[2]),new T.Vector3(b[0],b[1],b[2]),true)}return}
  const x=+d.x,y=+d.y,z=+d.z,rr=+d.r;if(!(isFinite(x)&&isFinite(y)&&isFinite(z)&&isFinite(rr)))return;
  let o=remotes.get(from);
  if(!o){const g=makeAvatar(T,0xff8a3d,0xffd23f);{const tg=nameTag(T,from,(net.tiers&&net.tiers[from])||'',!!(net.founders&&net.founders[from]),teamCol(net.teams&&net.teams[from]));g.userData.tag=tg;g.add(tg)}g.position.set(x,y,z);sc.add(g);o={g,t:[x,y,z],r:rr};remotes.set(from,o)}
  o.t=[clamp(x,-5000,5000),clamp(y,-1000,5000),clamp(z,-5000,5000)];o.r=rr;if('w' in d)setRemoteWeapon(o,String(d.w||''));
 };
 const onJoin=n=>{if(!names.includes(n))names.push(n);sendState(true);emit('join',n);if(typeof renderPlayers==='function')renderPlayers()};
 const onLeave=n=>{names=names.filter(x=>x!==n);if(typeof renderPlayers==='function')setTimeout(renderPlayers,0);const o=remotes.get(n);if(o){clearBubble(o.g);sc.remove(o.g);remotes.delete(n)}};

 // ---- combat: weapons, health and teams ----
 let combat=false,hp=100,dead=false,lastHit=0,nextAtk=0,slot=-1,clk=null,trG=null,trM=null,trS=null;
 const maxHp=100,inv=[],fxs=[],rc=new T.Raycaster(),sph=new T.Vector3();
 let cbox=null,hpFill=null,hpTxt=null,hot=null,flashEl=null,wm=null;
 const teamOf=n=>n===opt.you?myTeam:(net&&net.teams&&net.teams[n]!=null?net.teams[n]:null);
 const canHurt=n=>{if(!TM||TM.friendly)return true;const a=teamOf(n);return a==null||myTeam==null||a!==myTeam}; // friendly fire switch
 const heldId=()=>slot>=0?inv[slot]:'';
 function enableCombat(){
  if(combat)return;combat=true;
  cbox=el('div','wscb');const bar=el('div','wshp');hpFill=el('i');hpTxt=el('b','','100');bar.append(hpFill,hpTxt);hot=el('div','wshot');cbox.append(bar,hot);host.appendChild(cbox);
  flashEl=el('div','wsflash');host.appendChild(flashEl);refreshHot();updHp();
 }
 function refreshHot(){if(!hot)return;hot.innerHTML='';inv.forEach((id,i)=>{const b=el('button','wsslot'+(i===slot?' sel':''),(i+1)+' '+WEAPONS[id].name);b.type='button';b.onclick=()=>selectSlot(i);hot.appendChild(b)})}
 function updHp(){if(!hpFill)return;hpFill.style.width=(hp/maxHp*100)+'%';hpFill.classList.toggle('low',hp<maxHp*.3);hpTxt.textContent=Math.ceil(hp)}
 function updateHold(snd){
  const R=av.userData.rig;if(wm){R.ra.remove(wm);wm=null}
  const id=heldId();av.userData.hold=id?(WEAPONS[id].melee?'sword':'gun'):'';
  if(id){wm=makeWeapon(T,id);R.ra.add(wm);if(snd&&WEAPONS[id].melee)sfx('draw',av)} // pulling the sword out
 }
 function selectSlot(i){if(!combat||dead||i<0||i>=inv.length)return;slot=slot===i?-1:i;updateHold(true);refreshHot();sendState(true);cv.focus({preventScroll:true})}
 function give(id,quiet){
  if(!WEAPONS[id])return;enableCombat();if(inv.includes(id))return;
  inv.push(id);if(slot<0)slot=inv.length-1;updateHold(!quiet);refreshHot();sendState(true);
  if(!quiet)toast('You got the '+WEAPONS[id].name+'! Press '+inv.length+' to switch, then F or click to use it.');
 }
 function retag(g,name,tier,founder,color){const old=g.userData.tag;if(old){g.remove(old);if(old.material){if(old.material.map)old.material.map.dispose();old.material.dispose()}}const tg=nameTag(T,name,tier,founder,color);g.userData.tag=tg;g.add(tg)}
 function setTeam(i){ // a team button was pressed (or a script asked)
  if(!TM||!isFinite(i))return;i=Math.round(i);if(i<0||i>=TM.list.length||i===myTeam)return;
  myTeam=i;if(opt.you&&opt.you!=='Guest')retag(av,opt.you,opt.tier||'',!!opt.founder,teamCol(i));
  if(net){if(net.teams)net.teams[opt.you]=i;net.send({team:i})}
  toast('You joined the '+TM.list[i].name+' team!');
 }
 function heal(n){if(!combat||dead)return;hp=Math.min(maxHp,hp+clamp(+n||0,0,500));updHp()}
 function hurtMe(n,by){
  if(dead||H.killed)return;enableCombat();n=clamp(Math.round(+n||0),0,100);if(!n)return;
  hp=Math.max(0,hp-n);lastHit=performance.now();updHp();
  if(flashEl){flashEl.classList.add('on');H.timers.push(setTimeout(()=>flashEl&&flashEl.classList.remove('on'),120))}
  if(hp<=0)die(by);
 }
 function die(by){
  dead=true;sfx('death',av);inv.length=0;slot=-1;updateHold();refreshHot();sendState(true);if(net)net.send({ko:by||''});
  toast(by?by+' eliminated you.':'You were eliminated.');
  const fx=H.fx;if(fx){for(const s of fx.save){s.c.position.copy(s.p);s.c.rotation.copy(s.r)}for(const e of fx.extra)av.remove(e.m);av.rotation.z=0;H.fx=null}
  injure(3);
 }
 function revive(){hp=maxHp;dead=false;inv.length=0;slot=-1;for(const id of ST.loadout)if(WEAPONS[id])inv.push(id);if(inv.length)slot=0;updateHold();refreshHot();updHp();sendState(true)}
 function setRemoteWeapon(o,w){
  if(o.w===w)return;const prevW=o.w;o.w=w;if(prevW!==undefined&&WEAPONS[w]&&WEAPONS[w].melee)sfx('draw',o.g);const R=o.g.userData.rig;if(o.wm){R.ra.remove(o.wm);o.wm=null}
  if(WEAPONS[w]){o.wm=makeWeapon(T,w);R.ra.add(o.wm);o.g.userData.hold=WEAPONS[w].melee?'sword':'gun'}else o.g.userData.hold='';
 }
 const sendHit=(n,dmg,id)=>{if(net)net.send({hit:n,d:Math.min(60,Math.round(dmg)),w:id});const o=remotes.get(n);if(o)o.flash=.16};
 function tracer(a,b,hit){
  if(!trG){trG=new T.BoxGeometry(.14,.14,1);trM=new T.MeshBasicMaterial({color:0xfff0a0});trS=new T.SphereGeometry(.45,8,6)}
  const len=a.distanceTo(b);if(len<.2)return;
  const m=new T.Mesh(trG,trM);m.scale.z=len;m.position.copy(a).add(b).multiplyScalar(.5);m.lookAt(b);sc.add(m);fxs.push({m,t:.09});
  if(hit){const s=new T.Mesh(trS,trM);s.position.copy(b);sc.add(s);fxs.push({m:s,t:.14})}
 }
 function damageTarget(it,n){ // parts set to "Target" lose health, vanish, and come back after 10 seconds
  if(it.dead)return;if(it.hp==null)it.hp=clamp(+it.p.arg||50,5,2000);it.hp-=n;
  const mt=it.m.material;mt.emissive.set(0xff3030);mt.emissiveIntensity=.9;H.timers.push(setTimeout(()=>{if(!it.dead)paint(it.m,it.p)},110));
  if(it.hp>0)return;
  it.dead=true;it.m.visible=false;const j=cols.indexOf(it.col);if(j>=0)cols.splice(j,1);emit('break',{name:it.p.name});
  H.timers.push(setTimeout(()=>{it.dead=false;it.hp=null;it.m.visible=true;if(it.p.collide!==false&&!cols.includes(it.col))cols.push(it.col);paint(it.m,it.p)},10000));
 }
 function castRay(solid,o,d,range){
  rc.set(o,d);rc.far=range;
  const wall=rc.intersectObjects(solid,false)[0];let t=wall?wall.distance:range,kind=wall?'wall':'none',who=null,item=null;
  const wi=wall&&wall.object.userData.it;if(wi&&wi.p.act==='target'){kind='part';item=wi}
  for(const [n,r] of remotes){if(!canHurt(n))continue;const g=r.g.position;
   for(const oy of [1,2.7,4.2]){sph.set(g.x-o.x,g.y+oy-o.y,g.z-o.z);const tca=sph.dot(d);if(tca<0||tca>t)continue;const d2=sph.lengthSq()-tca*tca;if(d2>1.69)continue;const th=tca-Math.sqrt(1.69-d2);if(th<t){t=Math.max(0,th);kind='player';who=n;item=null}}}
  return{t,kind,name:who,it:item};
 }
 function attack(fresh){
  if(!combat||dead||H.killed||menuOpen||!started||slot<0)return;
  const id=inv[slot],W=WEAPONS[id],now=performance.now();
  if(now<nextAtk||(!fresh&&!W.auto))return;
  nextAtk=now+W.cd*1000;face=Math.atan2(-Math.sin(cm.yaw),-Math.cos(cm.yaw)); // you swing and shoot where the camera looks
  if(W.melee)swing(W,id);else shoot(W,id);
 }
 function swing(W,id){
  av.userData.swing=.32;sfx('swing',av);if(net)net.send({ev:'swing'});
  H.timers.push(setTimeout(()=>{
   if(dead||H.killed)return;
   const fx=Math.sin(face),fz=Math.cos(face),inArc=(dx,dz,d)=>d<1.6||(dx*fx+dz*fz)/d>.34;
   for(const [n,o] of remotes){if(!canHurt(n))continue;const p=o.g.position,dx=p.x-pos.x,dz=p.z-pos.z,d=Math.hypot(dx,dz);if(d>W.range||Math.abs(p.y-pos.y)>5||!inArc(dx,dz,d))continue;sendHit(n,W.dmg,id)}
   for(const it of items){if(it.p.act!=='target'||it.dead)continue;const dx=it.p.pos[0]-pos.x,dz=it.p.pos[2]-pos.z,r=Math.max(it.p.size[0],it.p.size[2])/2,dc=Math.hypot(dx,dz);if(dc-r>W.range||Math.abs(it.p.pos[1]-pos.y)>it.p.size[1]/2+5||!inArc(dx,dz,Math.max(dc,.01)))continue;damageTarget(it,W.dmg)}
  },120));
 }
 function shoot(W,id){
  const f0=new T.Vector3(Math.sin(face),0,Math.cos(face)),eye=new T.Vector3(pos.x,pos.y+3,pos.z);
  let base=f0,bestA=.14; // a little aim help: lean toward an enemy or target near the line of fire
  const cand=[];for(const [n,o] of remotes)if(canHurt(n))cand.push(new T.Vector3(o.g.position.x,o.g.position.y+2.7,o.g.position.z));
  for(const it of items)if(it.p.act==='target'&&!it.dead)cand.push(new T.Vector3(it.p.pos[0],it.p.pos[1],it.p.pos[2]));
  for(const c of cand){const v=c.clone().sub(eye),l=v.length();if(l<2||l>W.range)continue;v.divideScalar(l);const a=Math.acos(clamp(v.dot(f0),-1,1));if(a<bestA){bestA=a;base=v}}
  const solid=[];for(const it of items)if(!it.dead&&((it.p.collide!==false&&(it.p.alpha||0)<.9)||it.p.act==='target'))solid.push(it.m);
  const hurt=new Map(),tg=new Map(),muzzle=new T.Vector3(pos.x+f0.x*1.8,pos.y+3.1,pos.z+f0.z*1.8);let lastEnd=eye;
  for(let k=0;k<(W.pellets||1);k++){
   const d=base.clone();if(W.spread){d.x+=(Math.random()-.5)*2*W.spread;d.y+=(Math.random()-.5)*2*W.spread;d.z+=(Math.random()-.5)*2*W.spread;d.normalize()}
   const r=castRay(solid,eye,d,W.range);lastEnd=eye.clone().addScaledVector(d,r.t);tracer(muzzle,lastEnd,r.kind!=='none');
   if(r.kind==='player')hurt.set(r.name,(hurt.get(r.name)||0)+W.dmg);else if(r.kind==='part')tg.set(r.it,(tg.get(r.it)||0)+W.dmg);
  }
  for(const [n,d] of hurt)sendHit(n,d,id);for(const [it,d] of tg)damageTarget(it,d);
  av.userData.kick=.4;sfx(GUNSND[id]||'gun',av);if(net)net.send({ev:'shot',w:id,a:[+muzzle.x.toFixed(1),+muzzle.y.toFixed(1),+muzzle.z.toFixed(1)],b:[+lastEnd.x.toFixed(1),+lastEnd.y.toFixed(1),+lastEnd.z.toFixed(1)]});
 }
 lis(cv,'pointerdown',e=>{if(e.button===0)clk={x:e.clientX,y:e.clientY,t:performance.now()}});
 lis(cv,'pointerup',e=>{if(clk&&e.button===0&&Math.hypot(e.clientX-clk.x,e.clientY-clk.y)<6&&performance.now()-clk.t<400)attack(true);clk=null});

 // chat (only on live servers): Enter opens the box, Enter sends, Esc cancels
 let cl=null,ci=null,cwEl=null;
 const blockedSet=new Set(); // players you blocked: their chat is hidden
 if(opt.you&&opt.you!=='Guest')fetch('/api/blocks').then(r=>r.json()).then(j=>{for(const n of (j.blocked||[]))blockedSet.add(String(n).toLowerCase())}).catch(()=>{});
 if(net){ // chat box in the bottom-left corner; the server filters chat for players under 13
  const cw=el('div','wsu-chat');cl=el('div','wsc');cl.setAttribute('aria-live','polite');
  ci=el('input','wsc-in');ci.type='text';ci.maxLength=200;ci.placeholder=net.kid?'Chat is filtered. Click here or press /':'To chat click here or press /';ci.setAttribute('aria-label','Chat message');
  ci.onfocus=()=>{for(const k in keys)delete keys[k]};
  ci.onkeydown=e=>{
   e.stopPropagation();
   if(e.key==='Enter'){const t=ci.value.trim();if(t&&net.chat)net.chat(t);ci.value='';closeChat()}
   else if(e.key==='Escape'){ci.value='';closeChat()}
  };
  cw.append(cl,ci);host.appendChild(cw);cwEl=cw;
  cl.appendChild(el('p','sys','Welcome to GRIDBOUND!'));showChat();
 }
 // chat wheel (under-13s): scroll or use Up/Down, Enter sends one of the server's fixed phrases
 let wq=null,wi=0,wOpen=false;
 function openWheel(){if(H.wheel)H.wheel.open()}
 function closeWheel(){if(H.wheel)H.wheel.close()}
 function wheelKey(e){if(H.wheel)H.wheel.key(e)}
 function showChat(){if(!cwEl)return;cwEl.classList.add('show');clearTimeout(H.cft);H.cft=setTimeout(()=>cwEl.classList.remove('show'),7000)} // the chat box fades away after a few seconds unless you hover it or type
 function openChat(){if(menuOpen)return;if(!ci)return;for(const k in keys)delete keys[k];ci.focus()}
 function closeChat(){if(!ci)return;ci.blur();cv.focus({preventScroll:true})}
 const bubs=new Map(); // speech bubbles above heads: group -> {s,exp}
 function clearBubble(g){const b=bubs.get(g);if(!b)return;g.remove(b.s);b.s.material.map.dispose();b.s.material.dispose();bubs.delete(g)}
 function showBubble(g,text){if(!g)return;clearBubble(g);const s=makeBubble(T,text);g.add(s);bubs.set(g,{s,exp:performance.now()+Math.min(9000,4000+String(text).length*70)})}
 const onChat=(from,text)=>{
  if(blockedSet.has(String(from).toLowerCase()))return; // you blocked them
  showBubble(from===opt.you?av:(remotes.get(from)||{}).g,text);
  if(!cl)return;
  const p=el('p','new');p.dataset.from=String(from).toLowerCase();p.appendChild(el('b','',from+': '));p.appendChild(document.createTextNode(String(text).slice(0,200)));
  cl.appendChild(p);while(cl.children.length>40)cl.firstChild.remove();cl.scrollTop=cl.scrollHeight;showChat();
  H.timers.push(setTimeout(()=>p.classList.add('old'),12000));
 };

 // pause menu and leaderboard
 let menuOpen=false;
 const menu=el('div','wsm'),card=el('div','wsm-card');menu.hidden=true;card.appendChild(el('h3','','Menu'));const plist=el('p','wsm-players');if(net)card.appendChild(plist);if(opt.roomCode)card.appendChild(el('p','wsm-code','Private room code: '+opt.roomCode));
 const mbtn=(t,fn,cls)=>{const b=el('button','btn '+(cls||''),t);b.type='button';b.onclick=fn;card.appendChild(b)};
 mbtn('Resume',()=>toggleMenu(false),'green');mbtn('Respawn',()=>{respawn();toggleMenu(false)});
 card.appendChild(el('h4','ws-h4','Sound')); // the player's own volume sliders (0 is off)
 for(const [k,lab] of [['music','Music'],['sfx','Sound effects (walking)']]){
  if(k==='music'&&!opt.music)continue;
  const sw=el('div','wsm-sl'),sl=el('label','',lab),si=el('input'),so=el('span','wsm-pc');si.type='range';si.min=0;si.max=100;si.step=5;si.value=Math.round(AUD[k]*100);si.id='wsm-'+k;sl.htmlFor=si.id;
  const sh=()=>{so.textContent=+si.value?si.value+'%':'Off'};sh();si.oninput=()=>{audSet(k,si.value/100);sh()};
  sw.append(sl,so,si);card.appendChild(sw)}
 mbtn('Leave game',()=>stopPlay());
 card.appendChild(el('p','wsm-ver','Move: W A S D. Jump: Space. Look: drag. Zoom: wheel.'+(net?' Chat: /':'')));
 card.appendChild(el('p','wsm-ver','Workshop build '+BUILD));
 menu.appendChild(card);host.appendChild(menu);
 function toggleMenu(v){
  menuOpen=v==null?!menuOpen:v;menu.hidden=!menuOpen;if(menuOpen){closeChat();closeWheel();closePm()}
  if(menuOpen&&net)plist.textContent='On this server ('+names.length+'): '+names.join(', ');
  if(menuOpen){for(const k in keys)delete keys[k];card.querySelector('button').focus()}else cv.focus({preventScroll:true});
 }
 mb.onclick=()=>toggleMenu();
// Players panel (top-right): everyone on this server and how long they have played this game. Click a name to add a friend or block them.
 const bp=el('div','wsu-players'),pHead=el('div','wsu-ph'),pList=el('div','wsu-list');pHead.append(el('b','','Players'),el('b','','Time played'));bp.append(pHead,pList);host.appendChild(bp);
 const fmt=s=>s>=3600?Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m':s>=60?Math.floor(s/60)+'m':Math.round(s)+'s';
 let times={},pm=null;
 const who=()=>{const l=net?names.slice():[];const me=opt.you||'Guest';if(!l.includes(me))l.unshift(me);return l};
 function renderPlayers(){
  const l=who();l.sort((a,c)=>((times[c]||0)-(times[a]||0))||a.localeCompare(c));
  pList.replaceChildren(...l.map(n=>{const row=el('button','wsu-row'+(n===opt.you?' me':'')),nm=el('span','wsu-nm',n);row.type='button';row.append(nm,el('span','',times[n]!=null?fmt(times[n]):'-'));if(n!==opt.you){row.title='Click for options';row.onclick=()=>openPm(n,row)}return row}));
 }
 async function loadTimes(){
  if(!opt.gameId)return;
  const q=who().filter(n=>n&&n!=='Guest').slice(0,30);if(!q.length)return;
  try{const j=await (await fetch('/api/games/'+opt.gameId+'/leaderboard?names='+encodeURIComponent(q.join(',')))).json();if(H.dead)return;times=j.times||{};renderPlayers()}catch(e){}
 }
 function closePm(){if(pm){pm.remove();pm=null}}
 function openPm(name,anchor){
  closePm();pm=el('div','wsu-pm');pm.appendChild(el('b','',name));
  const logged=!!opt.you&&opt.you!=='Guest',post=(url,body)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(async r=>{const j=await r.json().catch(()=>({}));return{ok:r.ok,error:j.error}});
  if(!logged)pm.appendChild(el('p','wsu-pmn','Log in to add friends or block players.'));
  else{
   const add=el('button','wsu-pmb','Add Friend'),blk=el('button','wsu-pmb','Block');add.type=blk.type='button';
   add.onclick=async()=>{add.disabled=true;let r;try{r=await post('/api/friends',{name})}catch(e){r={ok:false}}toast(r.ok?'Friend request sent to '+name+'. You will be friends once they add you back.':(r.error||'Could not add that friend.'));closePm()};
   blk.onclick=()=>{
    const yes=el('button','wsu-pmb red','Block'),no=el('button','wsu-pmb','Cancel');yes.type=no.type='button';no.onclick=closePm;
    yes.onclick=async()=>{yes.disabled=true;let r;try{r=await post('/api/blocks',{name})}catch(e){r={ok:false}}
     if(r.ok){blockedSet.add(name.toLowerCase());if(cl)for(const p of [...cl.children])if(p.dataset.from===name.toLowerCase())p.remove();toast(name+' is blocked. You can unblock them in Settings.')}else toast(r.error||'Could not block that player.');closePm()};
    pm.replaceChildren(el('b','',name),el('p','wsu-pmn','Block '+name+'? You will not see their chat, and you will stop being friends.'),yes,no);
   };
   pm.append(add,blk);
  }
  host.appendChild(pm);const hr=host.getBoundingClientRect(),ar=anchor.getBoundingClientRect();
  pm.style.top=Math.max(6,Math.min(ar.top-hr.top,hr.height-pm.offsetHeight-6))+'px';pm.style.right=(hr.right-ar.left+8)+'px';
 }
 lis(host,'pointerdown',e=>{if(pm&&!pm.contains(e.target)&&!(e.target.closest&&e.target.closest('.wsu-row')))closePm()});
 renderPlayers();loadTimes();H.bt=setInterval(loadTimes,15000);
 const resize=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;r.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()};
 H.ro=new ResizeObserver(resize);H.ro.observe(host);resize();
 cv.focus({preventScroll:true});

 // gameplay script (uploaded games)
 const items=[],touching=new Set();let script=null;
 const animd=[],aq=new T.Vector3();let t0=0; // parts that move by themselves (spin, bob, slide)
 function animateItems(t){
  for(const it of animd){
   const p=it.p,b=it.base,k=clamp(+p.aspd||2,.2,20),d=clamp(+p.adist||8,.5,200),m=it.m,c=it.col;
   if(p.anim==='spin'){const ry=b.rot[1]+t*k*45;m.rotation.set(rad(b.rot[0]),rad(ry),rad(b.rot[2]));c.q.copy(m.quaternion);c.inv.copy(m.quaternion).invert();m.updateMatrixWorld(true);p.rot=[b.rot[0],ry,b.rot[2]];continue}
   const off=Math.sin(t*k*.5)*d,np=b.pos.slice();if(p.anim==='bob')np[1]+=off;else np[p.aax==='z'?2:0]+=off;
   const dx=np[0]-p.pos[0],dy=np[1]-p.pos[1],dz=np[2]-p.pos[2];
   aq.set(pos.x,pos.y,pos.z).sub(c.pos).applyQuaternion(c.inv);
   const ride=Math.abs(aq.x)<=c.h[0]+.6&&Math.abs(aq.z)<=c.h[2]+.6&&aq.y>=c.h[1]-.6&&aq.y<=c.h[1]+2.2; // standing on it? then it carries you
   p.pos=np;m.position.set(np[0],np[1],np[2]);c.pos.copy(m.position);m.updateMatrixWorld(true);
   if(ride&&!H.killed){pos.x+=dx;pos.y+=dy;pos.z+=dz}
  }
 }
 const emit=(n,...a)=>{if(script)script.post({c:'ev',n,a,players:names,pos:{x:pos.x,y:pos.y,z:pos.z}})};
 const vec=v=>Array.isArray(v)&&v.length===3&&v.every(n=>isFinite(n))?v.map(n=>clamp(+n,-5000,5000)):null;
 // injuries: 1 shaky legs, 2 broken leg and limp, 3 ragdoll with cartoon blood
 function injure(l){
  if(H.fx||![1,2,3].includes(l))return;
  const fx=H.fx={l,t:0,extra:[],save:av.children.map(c=>({c,p:c.position.clone(),r:c.rotation.clone()}))};
  if(l===3){
   const mat=new T.MeshBasicMaterial({color:0xc4121a}),add=(geo,v)=>{const m=new T.Mesh(geo,mat);m.position.set(0,v?2.5:.05,0);av.add(m);fx.extra.push({m,v})};
   add(new T.CylinderGeometry(2.4,2.4,.05,20));
   for(let i=0;i<30;i++)add(new T.BoxGeometry(.25,.25,.25),[(Math.random()-.5)*12,Math.random()*9,(Math.random()-.5)*12]);
   fx.bits=fx.save.map(s=>({c:s.c,v:[(Math.random()-.5)*5,3,(Math.random()-.5)*5],s:(Math.random()<.5?-1:1)*1.57}));
  }
 }
 function animateInjury(dt){
  const fx=H.fx;if(!fx)return;fx.t+=dt;const legs=av.children.filter(c=>c.isGroup);
  if(fx.l===1){const s=Math.sin(fx.t*45)*.22*Math.max(0,1-fx.t/1.5);legs[0].rotation.z=s;legs[1].rotation.z=-s}
  else if(fx.l===2){legs[0].rotation.z=-.7;legs[0].rotation.x=.5;av.rotation.z=Math.sin(fx.t*7)*.12-.1}
  else{
   for(const b of fx.bits){const p=b.c.position;b.v[1]-=20*dt;p.x+=b.v[0]*dt;p.y+=b.v[1]*dt;p.z+=b.v[2]*dt;if(p.y<.5){p.y=.5;b.v=[0,0,0]}b.c.rotation.z+=(b.s-b.c.rotation.z)*Math.min(1,dt*6)}
   for(const e of fx.extra)if(e.v){const p=e.m.position;e.v[1]-=25*dt;p.x+=e.v[0]*dt;p.y+=e.v[1]*dt;p.z+=e.v[2]*dt;if(p.y<.1){p.y=.1;e.v=[0,0,0]}}
  }
  if(fx.t>[0,1.5,6,4][fx.l]){
   for(const s of fx.save){s.c.position.copy(s.p);s.c.rotation.copy(s.r)}
   for(const e of fx.extra)av.remove(e.m);
   av.rotation.z=0;H.fx=null;if(fx.l===3){respawn();if(combat)revive()}
  }
 }
 let ui=null;
 function addPart(o){
  const p={name:String(o.name||'Part').slice(0,40),type:G[o.type]?o.type:'block',pos:vec(o.pos)||[0,0,0],size:(vec(o.size)||[4,2,4]).map(n=>clamp(n,.1,500)),rot:vec(o.rot)||[0,0,0],
   color:/^#[0-9a-f]{6}$/i.test(o.color)?o.color:'#a3a2a5',mat:MATS[o.mat]?o.mat:'Plastic',alpha:clamp(+o.alpha||0,0,1),collide:o.collide!==false};
  const m=new T.Mesh(G[p.type],new T.MeshStandardMaterial());m.rotation.order='YXZ';m.castShadow=m.receiveShadow=true;paint(m,p);m.updateMatrixWorld(true);sc.add(m);
  const col={type:p.type,h:p.size.map(n=>n/2),pos:m.position.clone(),q:m.quaternion.clone(),inv:m.quaternion.clone().invert(),R:Math.hypot(...p.size)/2};
  items.push({p,m,col});if(p.collide)cols.push(col);
 }
 // game HUD: the creator's HTML + CSS, cleaned and boxed inside the game view
 function buildUi(){
  const box=el('div','wsg-ui'),inner=el('div');host.appendChild(box);box.appendChild(inner);
  ui=inner.attachShadow({mode:'open'});
  const safeCss=c=>/url\s*\(|@import|image-set|\\/i.test(c)?'':c;
  const ok=/^(div|span|p|h1|h2|h3|b|i|em|strong|br|button|ul|ol|li|table|tbody|tr|th|td)$/;
  const copy=(from,to)=>{for(const n of from.childNodes){
   if(n.nodeType===3)to.append(n.textContent);
   else if(n.nodeType===1&&ok.test(n.localName)){const c=document.createElement(n.localName);
    for(const k of ['id','class','data-id','style'])if(n.hasAttribute(k))c.setAttribute(k,k==='style'?safeCss(n.getAttribute(k)):n.getAttribute(k));
    to.append(c);copy(n,c)}
  }};
  const st=document.createElement('style');st.textContent='button{pointer-events:auto;cursor:pointer}'+safeCss(String(world.css||''));ui.append(st);
  copy(new DOMParser().parseFromString(String(world.html||''),'text/html').body,ui);
  ui.addEventListener('click',e=>{const b=e.target.closest('button');if(b){emit('click',b.dataset.id||b.id);cv.focus({preventScroll:true})}});
 }
 function runScript(){
  if(world.html)buildUi();
  const label=el('div','wsg-text');label.hidden=true;host.appendChild(label);
  let sent=0,failed=false;
  script=H.sb=sandbox(host,{c:'run',src:world.script||'',you:opt.you||'Guest',players:names},m=>{
   const v=vec(m.v);
   if(m.c==='text'){label.textContent=String(m.t).slice(0,200);label.hidden=!m.t}
   else if(m.c==='toast')toast(String(m.t).slice(0,200));
   else if(m.c==='error'){if(!failed){failed=true;toast('Game script error: '+String(m.t).slice(0,150))}}
   else if(m.c==='tp'&&v){pos.set(...v);vy=0}
   else if(m.c==='spawn'&&v)sp=v;
   else if(m.c==='respawn')respawn();
   else if(m.c==='launch'){vy=clamp(+m.v||0,0,400);grounded=false}
   else if(m.c==='give')give(String(m.id||''));else if(m.c==='heal')heal(m.v);else if(m.c==='hurt')hurtMe(m.v,'');else if(m.c==='team')setTeam(+m.v);
   else if(m.c==='add'&&m.p&&items.length<1500)addPart(m.p);
   else if(m.c==='remove')for(let i=items.length;i--;){const it=items[i];if(it.p.name!==m.name)continue;sc.remove(it.m);it.m.material.dispose();const j=cols.indexOf(it.col);if(j>=0)cols.splice(j,1);items.splice(i,1)}
   else if(m.c==='ui'&&ui){const n=ui.getElementById(String(m.id));if(n)n.textContent=String(m.t).slice(0,500)}
   else if(m.c==='fx'&&!H.killed)injure(+m.n);
   else if(m.c==='kill'&&!H.killed){ // the character bursts apart, then the player is removed
    H.killed=true;sfx('death',av);const why=String(m.t||'You were eliminated.').slice(0,150),bits=av.children.map(c=>({c,v:[(Math.random()-.5)*.9,Math.random()*.7+.2,(Math.random()-.5)*.9]}));
    H.timers.push(setInterval(()=>{for(const b of bits){b.c.position.x+=b.v[0];b.c.position.y+=b.v[1];b.c.position.z+=b.v[2];b.v[1]-=.05;b.c.rotation.x+=.3;b.c.rotation.z+=.2}},33));
    H.timers.push(setTimeout(()=>{stopPlay(true);window.dispatchEvent(new CustomEvent('gb:kicked',{detail:why}))},1500));
   }
   else if(m.c==='send'&&net&&net.send){const t=performance.now();if(t-sent>90){sent=t;net.send({gs:m.d})}}
   else if(m.c==='set'&&m.o)for(const it of items){
    if(it.p.name!==m.name)continue;const o=m.o,p=it.p,at=vec(o.pos);
    const sz=vec(o.size),rot=vec(o.rot);
    if(sz){p.size=sz.map(n=>clamp(n,.1,500));it.col.h=p.size.map(n=>n/2);it.col.R=Math.hypot(...it.col.h)}
    if(rot)p.rot=rot;
    if(at&&Object.keys(o).length===1){p.pos=at;it.m.position.set(...at);it.col.pos.set(...at);it.m.updateMatrixWorld(true);continue} // moving only: cheap
    if(/^#[0-9a-f]{6}$/i.test(o.color))p.color=o.color;
    if(isFinite(o.alpha))p.alpha=clamp(+o.alpha,0,1);
    if(at)p.pos=at;
    if(typeof o.collide==='boolean'){p.collide=o.collide;const i=cols.indexOf(it.col);if(o.collide&&i<0)cols.push(it.col);else if(!o.collide&&i>=0)cols.splice(i,1)}
    paint(it.m,p);it.m.updateMatrixWorld(true);it.col.pos.copy(it.m.position);it.col.q.copy(it.m.quaternion);it.col.inv.copy(it.m.quaternion).invert();
   }
  });
  let last=performance.now();const q=new T.Vector3();
  H.timers.push(setInterval(()=>{
   const now=performance.now(),dt=(now-last)/1000;last=now;
   script.post({c:'tick',dt,players:names,pos:{x:pos.x,y:pos.y,z:pos.z}});
   for(const it of items){
    if(it.dead)continue;
    q.set(pos.x,pos.y+2.5,pos.z).sub(it.col.pos).applyQuaternion(it.col.inv);const s=it.p.size;
    const hit=Math.abs(q.x)<=s[0]/2+1.2&&Math.abs(q.y)<=s[1]/2+2.7&&Math.abs(q.z)<=s[2]/2+1.2;
    if(!hit)touching.delete(it);else if(!touching.has(it)){touching.add(it);emit('touch',{name:it.p.name,pos:it.p.pos})}
   }
  },50));
 }
 function begin(){
  respawn();av.visible=true;started=true;t0=performance.now();
  if(ST.loadout.length||parts.some(p=>p.act==='give')){enableCombat();for(const id of ST.loadout)give(id,true)}
 hint.style.visibility='visible';
  if(world.script||world.html)runScript();
  if(opt.gameId&&opt.you&&opt.you!=='Guest'){ // count time played for the leaderboard
   let lastAct=performance.now();const act=()=>{lastAct=performance.now()};for(const ev of ['keydown','pointerdown','pointermove'])lis(window,ev,act);
   const ping=()=>{if(document.hidden||performance.now()-lastAct>120000)return; // counts only while the tab is visible and you are doing something
    fetch('/api/games/'+opt.gameId+'/ping',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.json()).then(j=>{if(j&&j.earned)window.dispatchEvent(new CustomEvent('gb:keyz',{detail:j}))}).catch(()=>{})};
   ping();H.iv=setInterval(ping,30000);
  }
  let last=performance.now(),acc=0,apx=pos.x,apz=pos.z;
  const loop=now=>{
   H.raf=requestAnimationFrame(loop);const fdt=Math.min(.1,(now-last)/1000);acc+=fdt;last=now;
   let n=0;while(acc>=STEP&&n<6){if(!H.killed&&!(H.fx&&H.fx.l===3)){const ox=pos.x,oz=pos.z;step(STEP);if(H.fx&&H.fx.l===2){pos.x=ox+(pos.x-ox)*.4;pos.z=oz+(pos.z-oz)*.4}}acc-=STEP;n++}if(n===6)acc=0;
   av.position.copy(pos);let da=face-av.rotation.y;da=Math.atan2(Math.sin(da),Math.cos(da));av.rotation.y+=da*.25;
   if(!H.killed&&!(H.fx&&H.fx.l===3))animateAvatar(av,fdt,Math.hypot(pos.x-apx,pos.z-apz)/Math.max(fdt,.001)>2,grounded);apx=pos.x;apz=pos.z;
   animateInjury(fdt);
   if(started&&animd.length)animateItems((now-t0)/1000);
   if(combat){if(!dead&&hp<maxHp&&performance.now()-lastHit>6000){hp=Math.min(maxHp,hp+fdt*4);updHp()}if(!dead&&slot>=0&&keys.KeyF)attack(false)}
   for(let i=fxs.length;i--;){fxs[i].t-=fdt;if(fxs[i].t<=0){sc.remove(fxs[i].m);fxs.splice(i,1)}}
   for(const r of remotes.values()){if(r.flash>0)r.flash-=fdt;const on=r.flash>0;if(on!==!!r.fl){r.fl=on;flashAvatar(r.g,on)}}
   if(net){
    netAcc+=1/60;if(netAcc>=1/15){netAcc=0;sendState()}
    const nowT=performance.now();for(const [g,b] of [...bubs]){const left=b.exp-nowT;if(left<=0)clearBubble(g);else if(left<600)b.s.material.opacity=left/600}
    for(const o of remotes.values()){const p=o.g.position,ox=p.x,oy=p.y,oz=p.z;p.x+=(o.t[0]-p.x)*.3;p.y+=(o.t[1]-p.y)*.3;p.z+=(o.t[2]-p.z)*.3;let dr=o.r-o.g.rotation.y;dr=Math.atan2(Math.sin(dr),Math.cos(dr));o.g.rotation.y+=dr*.3;
     animateAvatar(o.g,fdt,Math.hypot(p.x-ox,p.z-oz)/Math.max(fdt,.001)>2,Math.abs(p.y-oy)/Math.max(fdt,.001)<6)}
   }
   const cp=Math.cos(cm.pitch),ty=pos.y+3.2;
   cam.position.set(pos.x+cm.dist*cp*Math.sin(cm.yaw),ty+cm.dist*Math.sin(cm.pitch),pos.z+cm.dist*cp*Math.cos(cm.yaw));
   cam.lookAt(pos.x,ty,pos.z);sun.position.set(pos.x+60,100,pos.z+40);sun.target.position.copy(pos);
   r.render(sc,cam);
  };
  H.raf=requestAnimationFrame(loop);
 }

 // launch sequence: splash screen, then a "Building parts" screen that tracks the real build, then the game
 const reduce=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
 const sleep=ms=>new Promise(ok=>H.timers.push(setTimeout(ok,ms)));
 (async()=>{
  const splash=el('div','wsl-screen wsl-splash'),logo=el('img','wsl-logo');logo.src='logo.png';logo.alt='';logo.onerror=()=>logo.remove();
  splash.appendChild(logo);splash.appendChild(el('div','wsl-big','GRIDBOUND is launching'));splash.appendChild(el('div','wsl-buckle','Buckle Up!'));
  ov.appendChild(splash);
  await sleep(reduce?900:2200);if(H.dead)return;
  splash.remove();
  const ld=el('div','wsl-screen wsl-load'),ttl=el('div','wsl-big','Building parts'),bar=el('div','wsl-bar'),fill=el('i'),cnt=el('div','wsl-count',parts.length?'0 of '+parts.length+' parts':'Getting things ready');
  ttl.appendChild(el('span','wsl-dots','...'));bar.appendChild(fill);ld.append(ttl,bar,cnt);ov.appendChild(ld);
  const stepN=Math.max(1,Math.ceil(parts.length/16));
  for(let i=0;i<parts.length;i+=stepN){
   for(const p of parts.slice(i,i+stepN)){
    const m=new T.Mesh(G[p.type]||G.block,new T.MeshStandardMaterial());m.rotation.order='YXZ';m.castShadow=m.receiveShadow=true;
    paint(m,p);m.updateMatrixWorld(true);sc.add(m);
    const col={type:p.type,h:p.size.map(v=>v/2),pos:m.position.clone(),q:m.quaternion.clone(),inv:m.quaternion.clone().invert(),R:Math.hypot(p.size[0],p.size[1],p.size[2])/2};
    const it={p:Object.assign({},p),m,col};m.userData.it=it;items.push(it);
    if(p.anim==='spin'||p.anim==='bob'||p.anim==='slide'){it.base={pos:p.pos.slice(),rot:(p.rot||[0,0,0]).slice()};animd.push(it)}
    if(p.collide!==false)cols.push(col);
    if(p.spawn&&!spawn)spawn=p;
   }
   const done=Math.min(parts.length,i+stepN);fill.style.width=(done/parts.length*100)+'%';cnt.textContent=done+' of '+parts.length+' parts';
   await sleep(reduce?20:110);if(H.dead)return;
  }
  if(spawn)sp=[spawn.pos[0],spawn.pos[1]+spawn.size[1]/2+.3,spawn.pos[2]];
  fill.style.width='100%';cnt.textContent=parts.length?'All '+parts.length+' parts built':'Ready';
  await sleep(reduce?200:450);if(H.dead)return;
  ov.classList.add('out');H.timers.push(setTimeout(()=>ov.remove(),450));
  begin();
 })();
 const onCmd=c=>{if(c==='respawn'&&started)respawn()}; // sent by the server when an admin types /respawn
 return {stop:()=>stopPlay(true),join:onJoin,leave:onLeave,msg:onMsg,chat:onChat,cmd:onCmd};
}
function testPlay(){
 if(S.playing)return;
 if(!S.doc.parts.length)return toast('Add some parts first.');
 let w;try{w=compileWorld(S.doc)}catch(x){return toast(x.message)}
 const ov=el('div','wsplay');S.ui.vp.appendChild(ov);S.playing=true;
 play(ov,w,{you:w.teams?'You':undefined,onStop:()=>{ov.remove();if(S){S.playing=false;S.ui.canvas.focus()}}});
}

/* ---------- thumbnails ---------- */
function coverCanvas(src,tw,th){
 const sw0=src.naturalWidth||src.width,sh0=src.naturalHeight||src.height;
 const c=document.createElement('canvas');c.width=tw;c.height=th;const x=c.getContext('2d');
 x.fillStyle='#fff';x.fillRect(0,0,tw,th);
 let sw=sw0,sh=sh0,sx=0,sy=0;const sr=sw0/sh0,dr=tw/th;
 if(sr>dr){sw=sh0*dr;sx=(sw0-sw)/2}else{sh=sw0/dr;sy=(sh0-sh)/2}
 x.drawImage(src,sx,sy,sw,sh,0,0,tw,th);return c;
}
function jpegUnder(c,max){let u='';for(const q of [.85,.7,.55,.4]){u=c.toDataURL('image/jpeg',q);if(u.length<=max)break}return u}
function imageToThumb(file){ // an image from the person's computer -> a 4:3 JPEG data URL
 return new Promise((ok,no)=>{
  if(!file||!/^image\//.test(file.type))return no(new Error('Choose an image file (PNG, JPG or WebP).'));
  if(file.size>8e6)return no(new Error('That image is too big (8 MB max).'));
  const url=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{URL.revokeObjectURL(url);try{ok(jpegUnder(coverCanvas(img,640,480),100000))}catch(e){no(new Error('Could not read that image.'))}};
  img.onerror=()=>{URL.revokeObjectURL(url);no(new Error('Could not read that image.'))};
  img.src=url;
 });
}
function captureStudio(){ // the editor viewport as it looks right now, without handles or outlines
 try{
  const hidden=[];for(const m of S.meshes.values()){const o=m.getObjectByName('outline');if(o&&o.visible){o.visible=false;hidden.push(o)}}
  const gv=S.gizmo.root.visible;S.gizmo.root.visible=false;
  S.renderer.render(S.scene,S.camera); // draw and read in the same moment so the frame isn't cleared
  const u=jpegUnder(coverCanvas(S.ui.canvas,640,480),100000);
  S.gizmo.root.visible=gv;hidden.forEach(o=>o.visible=true);
  return u;
 }catch(e){return null}
}

/* ---------- stage 3: game pieces, behaviors, colors, interface builder, scripts, settings ---------- */
const PAL=['#ff4d4d','#ff8a3d','#ffd23f','#9be564','#2fa80f','#19c3a0','#2fa6ff','#2b59d6','#7a4dff','#e05dff','#ff7eb6','#ffffff','#cfd3d8','#8d8a86','#4a4d52','#1b1b1f','#8a6a45','#e6c9a0'];
const ACTS=[['','Nothing'],['reset','Send back to checkpoint (lava)'],['check','Save a checkpoint'],['jump','Super jump (jump pad)'],['coin','Collect as a coin'],['points','Give points'],['tele','Teleport to another part'],['msg','Show a message'],['win','Win the game'],['give','Give a weapon'],['heal','Heal the player'],['target','Target (swords and guns can break it)']];
const ANIMS=[['','Stays still'],['spin','Spins around'],['bob','Moves up and down'],['slide','Slides back and forth']];
const POSN=[['tl','Top left'],['tc','Top middle'],['tr','Top right'],['ml','Middle left'],['mc','Center'],['mr','Middle right'],['bl','Bottom left'],['bc','Bottom middle'],['br','Bottom right']];
const POSCSS={tl:'top:9%;left:2%',tc:'top:9%;left:50%;transform:translateX(-50%)',tr:'top:9%;right:2%',ml:'top:50%;left:2%;transform:translateY(-50%)',mc:'top:50%;left:50%;transform:translate(-50%,-50%)',mr:'top:50%;right:2%;transform:translateY(-50%)',bl:'bottom:12%;left:2%',bc:'bottom:12%;left:50%;transform:translateX(-50%)',br:'bottom:12%;right:2%'};
const BACTS=[['msg','Show a message'],['tele','Teleport to a part'],['respawn','Go back to the start'],['points','Add points'],['jump','Super jump'],['toggle','Hide or show a part'],['color','Change a part\u2019s color'],['none','Nothing else (just the team)']];
const SIZES=['Small','Medium','Big'],SIZEPX=[14,18,26];
const SKIES=['#a9cdf5','#7ec8ff','#ffb27a','#ff7eb6','#6b5bd2','#0b1033','#05050f','#9be564','#d9d4c7'];
const hex6=(c,d)=>/^#[0-9a-f]{6}$/i.test(c)?c:d;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lum=h=>{const n=parseInt(h.slice(1),16);return(((n>>16)&255)*299+((n>>8)&255)*587+(n&255)*114)/1000};
const contrast=h=>lum(h)>150?'#10244f':'#ffffff';
function normDoc(d){d.settings=Object.assign({},SET_DEF,d.settings||{});
 d.teams=Object.assign({on:false,friendly:false},d.teams||{});if(!Array.isArray(d.teams.list)||d.teams.list.length<2)d.teams.list=[{name:'Red',color:'#ff4d4d'},{name:'Blue',color:'#2fa6ff'}];
 if(!Array.isArray(d.settings.loadout))d.settings.loadout=[];if(!Array.isArray(d.ui))d.ui=[];d.code=Object.assign({script:'',html:'',css:''},d.code||{});return d}
function gameSettings(s){s=s||{};return{sky:hex6(s.sky,SET_DEF.sky),speed:clamp(num(s.speed,16),4,60),jump:clamp(num(s.jump,50),10,150),gravity:clamp(num(s.gravity,196),20,600),loadout:(Array.isArray(s.loadout)?s.loadout:[]).filter((x,i,a)=>WEAPONS[x]&&a.indexOf(x)===i).slice(0,4)}}
function applySky(){if(!S||!S.scene)return;const c=gameSettings(S.doc.settings).sky;S.scene.background.set(c);if(S.scene.fog)S.scene.fog.color.set(c)}
const saveSoon=()=>{setStatus('Saving...');clearTimeout(S.saveT);S.saveT=setTimeout(saveNow,400)};

const PIECES=[
 {name:'Checkpoint',make:()=>[B('Checkpoint','block',[0,.5,0],[8,1,8],'#ffd23f',{mat:'Neon',act:'check'})]},
 {name:'Lava',make:()=>[B('Lava','block',[0,.5,0],[14,1,14],'#ff3b1f',{mat:'Neon',act:'reset'})]},
 {name:'Jump pad',make:()=>[B('Jump pad','block',[0,.5,0],[6,1,6],'#3fd23f',{mat:'Neon',act:'jump',arg:'110'})]},
 {name:'Coin',make:()=>[B('Coin','cylinder',[0,3,0],[3,.5,3],'#ffd23f',{mat:'Chrome',rot:[90,0,0],act:'coin',arg:'1',collide:false,anim:'spin',aspd:3})]},
 {name:'Spinner',make:()=>[B('Spinner','block',[0,1.5,0],[26,1.5,2],'#ff5d5d',{mat:'Neon',act:'reset',anim:'spin',aspd:2})]},
 {name:'Moving platform',make:()=>[B('Moving platform','block',[0,.5,0],[8,1,8],'#2fa6ff',{mat:'Neon',anim:'slide',aax:'x',adist:12,aspd:2})]},
 {name:'Elevator',make:()=>[B('Elevator','block',[0,.5,0],[8,1,8],'#b05dff',{mat:'Neon',anim:'bob',adist:10,aspd:2})]},
 {name:'Teleporters',make:()=>[B('Teleporter A','cylinder',[-8,.5,0],[6,1,6],'#19c3a0',{mat:'Neon',act:'tele',arg:'Teleporter B'}),B('Teleporter B','cylinder',[8,.5,0],[6,1,6],'#e05dff',{mat:'Neon',act:'tele',arg:'Teleporter A'})]},
 {name:'Finish line',make:()=>[B('Finish line','block',[0,.5,0],[10,1,10],'#ff7eb6',{mat:'Neon',act:'win',arg:'You finished! Great job!'})]},
 {name:'Sword giver',make:()=>[B('Sword giver','cylinder',[0,.4,0],[6,.8,6],'#ffd23f',{mat:'Neon',act:'give',arg:'sword'}),B('Sword display','block',[0,3.6,0],[.3,3.2,.12],'#e3e9f2',{mat:'Chrome',collide:false,anim:'spin',aspd:3}),B('Sword guard','block',[0,2,0],[1.4,.22,.25],'#ffd23f',{mat:'Neon',collide:false,anim:'spin',aspd:3})]},
 {name:'Gun giver',make:()=>[B('Gun giver','cylinder',[0,.4,0],[6,.8,6],'#4a4d52',{mat:'Neon',act:'give',arg:'pistol'}),B('Gun display','block',[0,3,0],[2.4,.9,.5],'#2b2f36',{mat:'Chrome',collide:false,anim:'spin',aspd:3})]},
 {name:'Health pack',make:()=>[B('Health pack','block',[0,2.2,0],[3,3,3],'#ff4d4d',{mat:'Neon',act:'heal',arg:'50',collide:false,anim:'bob',adist:.8,aspd:3})]},
 {name:'Target dummy',make:()=>[B('Target dummy','cylinder',[0,3.5,0],[4,7,4],'#ff9a3d',{mat:'Matte',act:'target',arg:'60'})]}
];
const addPiece=s=>{const l=s.make();insert(l,l.length>1)};

function palette(onPick,colors){const w=el('div','ws-pal');for(const c of colors||PAL){const b=el('button','ws-sw');b.type='button';b.style.background=c;b.title=c;b.setAttribute('aria-label','Color '+c);b.onclick=()=>onPick(c);w.appendChild(b)}return w}
function setColor(hex){const ps=selParts();if(!ps.length)return;for(const p of ps){p.color=hex;applyMesh(p)}commit();refreshProps()}
const partNames=()=>[...new Set(S.doc.parts.map(p=>p.name).filter(Boolean))];
function opt(sel,opts,val){for(const [v,t] of opts){const o=el('option','',t);o.value=v;sel.appendChild(o)}sel.value=val}

/* the "Game behavior" section of the Properties panel (one part selected) */
function behPart(){ // one part selected, or a group with exactly one part that does something (like a weapon giver)
 const ps=selParts();if(ps.length===1)return ps[0];const g=ps[0]&&ps[0].group;
 if(g&&ps.every(x=>x.group===g)){const a=ps.filter(x=>x.act);if(a.length===1)return a[0]}return null}
function buildBehavior(P){
 const p=behPart();if(!p)return;
 const sec=el('div','ws-beh');sec.appendChild(el('h4','','Game behavior'+(selParts().length>1?': '+p.name:'')));
 const row=(label,node)=>{const w=el('div','ws-row'),l=el('label','',label);w.append(l,node);sec.appendChild(w);return node};
 const sel=(opts,val,fn)=>{const s=el('select');opt(s,opts,val);s.onchange=()=>fn(s.value);return s};
 const num_=(val,min,max,fn)=>{const i=el('input');i.type='number';i.min=min;i.max=max;i.step='any';i.value=val;i.onchange=()=>fn(clamp(num(i.value,+val),min,max));return i};
 const DEF={coin:'1',points:'10',jump:'110',msg:'Hello!',win:'You win!',give:'sword',heal:'50',target:'50'};
 row('When a player touches it',sel(ACTS,p.act||'',v=>{p.act=v;p.arg=DEF[v]||'';if(v==='coin')p.collide=false;if(v==='tele'){const o=partNames().find(n=>n!==p.name);p.arg=o||''}commit();buildProps()}));
 const a=p.act||'';
 if(a==='tele'){const names=partNames().filter(n=>n!==p.name),s=el('select');if(!names.length)names.push('');opt(s,names.map(n=>[n,n||'(add another part first)']),names.includes(p.arg)?p.arg:names[0]);if(!names.includes(p.arg)){p.arg=names[0]}s.onchange=()=>{p.arg=s.value;commit()};row('Teleport to',s)}
 else if(a==='msg'||a==='win'){const i=el('input');i.type='text';i.maxLength=60;i.value=p.arg||'';i.onchange=()=>{p.arg=i.value.slice(0,60);commit()};row(a==='win'?'Winning message':'Message',i)}
 else if(a==='give')row('Weapon',sel(Object.keys(WEAPONS).map(k=>[k,WEAPONS[k].name]),WEAPONS[p.arg]?p.arg:'sword',v=>{p.arg=v;commit()}));
 else if(a==='heal')row('Health to give (100 is full)',num_(p.arg||50,1,500,v=>{p.arg=String(Math.round(v));commit()}));
 else if(a==='target')row('Health it has',num_(p.arg||50,5,1000,v=>{p.arg=String(Math.round(v));commit()}));
 else if(a==='jump')row('Jump power (50 is a normal jump)',num_(p.arg||110,20,300,v=>{p.arg=String(v);commit()}));
 else if(a==='coin')row('Points it is worth',num_(p.arg||1,1,1000,v=>{p.arg=String(Math.round(v));commit()}));
 else if(a==='points')row('Points to give',num_(p.arg||10,-1000,1000,v=>{p.arg=String(Math.round(v));commit()}));
 row('Movement',sel(ANIMS,p.anim||'',v=>{p.anim=v;if(v&&!p.aspd)p.aspd=2;if(v&&!p.adist)p.adist=8;commit();buildProps()}));
 if(p.anim){
  row('Speed (1 slow, 10 fast)',num_(p.aspd||2,.5,10,v=>{p.aspd=v;commit()}));
  if(p.anim!=='spin')row('How far (studs)',num_(p.adist||8,1,100,v=>{p.adist=v;commit()}));
  if(p.anim==='slide')row('Direction',sel([['x','Left and right'],['z','Forward and back']],p.aax||'x',v=>{p.aax=v;commit()}));
 }
 sec.appendChild(el('p','ws-hint','Press Play to try it out.'));
 P.appendChild(sec);
}

/* ---------- dialogs ---------- */
function dialog(title,wide){
 const ov=el('div','ws-modal'),f=el('div','ws-dlg'+(wide?' wide':''));f.appendChild(el('h3','',title));
 const close=()=>{ov.remove();if(S)saveNow()};
 ov.appendChild(f);S.ui.root.appendChild(ov);
 ov.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
 ov.addEventListener('mousedown',e=>{if(e.target===ov)close()});
 const done=el('button','btn green','Done');done.type='button';done.onclick=close;
 return{ov,f,close,done};
}
function openSettings(){
 if(S.playing)return;
 const d=dialog('Game settings'),s=S.doc.settings,f=d.f;
 const row=(label,node)=>{const w=el('div','ws-row'),l=el('label','',label);w.append(l,node);f.appendChild(w);return node};
 const sky=el('input');sky.type='color';sky.value=hex6(s.sky,SET_DEF.sky);
 const setSky=c=>{s.sky=c;sky.value=c;applySky();saveSoon()};
 sky.oninput=()=>setSky(sky.value);
 row('Sky color',sky);f.appendChild(palette(setSky,SKIES));
 const nearest=(o,v)=>o.reduce((a,b)=>Math.abs(b[0]-v)<Math.abs(a[0]-v)?b:a)[0];
 const pick=(label,o,key)=>{const sl=el('select');opt(sl,o.map(x=>[String(x[0]),x[1]]),String(nearest(o,s[key])));sl.onchange=()=>{s[key]=+sl.value;saveSoon()};row(label,sl)};
 pick('Walking speed',[[10,'Slow'],[16,'Normal'],[24,'Fast'],[36,'Super fast']],'speed');
 pick('Jump height',[[35,'Low'],[50,'Normal'],[75,'High'],[110,'Mega']],'jump');
 pick('Gravity',[[80,'Moon (floaty)'],[196,'Normal'],[320,'Heavy']],'gravity');
 f.appendChild(el('h4','ws-h4','Players start with'));
 const wl=el('div','ws-checks');
 for(const id of Object.keys(WEAPONS)){const lb=el('label','ws-checkl'),cb=el('input');cb.type='checkbox';cb.checked=(s.loadout||[]).includes(id);cb.onchange=()=>{const a=(s.loadout||[]).filter(x=>x!==id);if(cb.checked)a.push(id);s.loadout=a;saveSoon()};lb.append(cb,document.createTextNode(' '+WEAPONS[id].name));wl.appendChild(lb)}
 f.appendChild(wl);f.appendChild(el('p','ws-hint','You can also place Sword giver and Gun giver pieces. In the game: F or a click swings or shoots, 1 to 4 switch weapons.'));
 const tm=S.doc.teams;f.appendChild(el('h4','ws-h4','Teams'));
 const onl=el('label','ws-checkl'),onb=el('input');onb.type='checkbox';onb.checked=!!tm.on;onl.append(onb,document.createTextNode(' Use teams (each team gets a name color)'));f.appendChild(onl);
 const tbox=el('div','ws-teams');f.appendChild(tbox);
 const drawTeams=()=>{
  tbox.innerHTML='';tbox.hidden=!tm.on;
  tm.list.forEach((t,i)=>{const r=el('div','ws-teamrow'),ni=el('input');ni.type='text';ni.maxLength=12;ni.value=t.name;ni.setAttribute('aria-label','Team name');ni.oninput=()=>{t.name=ni.value;saveSoon()};const ci=el('input');ci.type='color';ci.value=hex6(t.color,'#ffffff');ci.setAttribute('aria-label','Team color');ci.oninput=()=>{t.color=ci.value;saveSoon()};r.append(ni,ci);
   if(tm.list.length>2){const x=el('button','ws-btn','Remove');x.type='button';x.onclick=()=>{tm.list.splice(i,1);saveSoon();drawTeams()};r.appendChild(x)}tbox.appendChild(r)});
  if(tm.list.length<4){const ad=el('button','ws-btn','+ Add a team');ad.type='button';ad.onclick=()=>{tm.list.push({name:'Team '+(tm.list.length+1),color:PAL[tm.list.length*3%PAL.length]});saveSoon();drawTeams()};tbox.appendChild(ad)}
  const fl=el('label','ws-checkl'),fb=el('input');fb.type='checkbox';fb.checked=!!tm.friendly;fb.onchange=()=>{tm.friendly=fb.checked;saveSoon()};fl.append(fb,document.createTextNode(' Friendly fire: players can hurt their own team'));tbox.appendChild(fl);
 };
 onb.onchange=()=>{tm.on=onb.checked;saveSoon();drawTeams()};drawTeams();
 f.appendChild(el('p','ws-hint','Press Play to try your settings.'));
 const a=el('div','ws-acts');a.appendChild(d.done);f.appendChild(a);
}
const EXAMPLES=[
 ['Say hello when the game starts',"gb.on('start',function(){\n  gb.toast('Welcome, '+gb.you+'!');\n});"],
 ['Do something when a part is touched',"gb.on('touch',function(e){\n  if(e.name==='Goal'){ gb.text('You reached the goal!'); }\n});"],
 ['Make a part spin',"var t=0;\ngb.on('tick',function(dt){\n  t+=dt;\n  gb.set('Spinner',{rot:[0,t*90,0]});\n});"],
 ['React to a button click',"gb.on('click',function(id){\n  if(id==='ui0'){ gb.toast('You pressed the first button!'); }\n});"]
];
function openScripts(){
 if(S.playing)return;
 const d=dialog('Scripts (for coders)',true),c=S.doc.code,f=d.f;
 f.appendChild(el('p','ws-hint','You do not need any code to make a game. If you do write code, it runs together with your Game pieces and Interface when you press Play or Publish.'));
 const area=(label,key,rows)=>{const w=el('div','ws-row'),l=el('label','',label),t=el('textarea');t.rows=rows;t.spellcheck=false;t.value=c[key]||'';t.id='wscode-'+key;l.htmlFor=t.id;t.oninput=()=>{c[key]=t.value;saveSoon()};w.append(l,t);f.appendChild(w);return t};
 const script=area('Game script (JavaScript)','script',12);script.classList.add('ws-code');
 const tools=el('div','ws-acts'),ex=el('select');opt(ex,[['','Insert an example...'],...EXAMPLES.map((e,i)=>[String(i),e[0]])],'');
 ex.onchange=()=>{if(ex.value==='')return;const code=EXAMPLES[+ex.value][1];script.value+=(script.value&&!/\n$/.test(script.value)?'\n':'')+code+'\n';c.script=script.value;saveSoon();ex.value=''};
 const chk=el('button','ws-btn','Check for mistakes'),msg=el('span','ws-hint');chk.type='button';
 chk.onclick=()=>{try{new Function('gb',script.value);msg.textContent='No mistakes found.'}catch(e){msg.textContent='Mistake: '+e.message}};
 tools.append(ex,chk,msg);f.appendChild(tools);
 area('Extra on-screen HTML (advanced)','html',4);area('Extra on-screen CSS (advanced)','css',4);
 const det=el('details','ws-ref');det.appendChild(el('summary','','Commands you can use'));
 det.appendChild(el('pre','ws-refpre',["gb.you                       your name","gb.on('start', fn)           when the game starts","gb.on('tick', fn)            many times a second, fn(dt)","gb.on('touch', fn)           a part was touched, fn({name})","gb.on('click', fn)           an on-screen button was pressed, fn(id)","gb.toast('hi')               small message","gb.text('hi')                message at the top of the screen","gb.teleport(x,y,z)           move the player","gb.respawn()                 back to the spawn or checkpoint","gb.setSpawn(x,y,z)           make a new checkpoint","gb.launch(power)             throw the player upward","gb.set('Name',{color,pos,rot,size,alpha,collide})","gb.add({name,type,pos,size,color})  add a part","gb.remove('Name')            remove parts with that name","gb.ui('id','text')           change text on screen"].join('\n')));
 f.appendChild(det);
 const a=el('div','ws-acts');a.appendChild(d.done);f.appendChild(a);
}

/* ---------- interface builder: on-screen buttons and text without code ---------- */
function openInterface(){
 if(S.playing)return;
 const d=dialog('Interface: buttons and text on the screen',true),f=d.f,list=S.doc.ui;
 f.appendChild(el('p','ws-hint','Add buttons players can press and text they can read. Choose where each one sits and what a button does. Buttons can also move players, give points or hide parts.'));
 const cols=el('div','ws-ui-cols'),left=el('div','ws-ui-list'),right=el('div','ws-ui-side');cols.append(left,right);f.appendChild(cols);
 const adds=el('div','ws-acts');
 const add=(kind,text)=>{if(list.length>=12)return toast('That is the most you can add (12).');list.push(kind==='button'?{kind,text,pos:'bc',size:1,color:'#2fa6ff',act:'msg',v:'Hello!',c:'#ff4d4d',team:''}:{kind,text,pos:'tc',size:1,color:'#ffffff'});saveSoon();renderList();renderPv()};
 const b1=el('button','ws-btn green','+ Add button'),b2=el('button','ws-btn','+ Add text'),b3=el('button','ws-btn','+ Add score');for(const b of [b1,b2,b3])b.type='button';
 b1.onclick=()=>add('button','Press me');b2.onclick=()=>add('text','Hello!');b3.onclick=()=>{if(list.some(e=>e.kind==='score'))return toast('You already have a score on the screen.');add('score','')};
 adds.append(b1,b2,b3);f.insertBefore(adds,cols);
 const pv=el('div','ws-pv');right.append(el('p','ws-hint','Preview of your screen'),pv);
 function renderPv(){
  pv.innerHTML='';
  for(const e of list){
   const n=el('div','ws-pvi',e.kind==='score'?'Score: 0':(e.text||(e.kind==='button'?'Button':'')));
   const col=hex6(e.color,'#2fa6ff');
   n.style.cssText='position:absolute;'+(POSCSS[e.pos]||POSCSS.tc)+';font-size:'+Math.round(SIZEPX[clamp(+e.size||0,0,2)]*.55)+'px;font-weight:bold;white-space:nowrap;'+
    (e.kind==='button'?'background:'+col+';color:'+contrast(col)+';border-radius:8px;padding:.45em 1em;box-shadow:0 2px 0 rgba(0,0,0,.3)':'color:'+col+';text-shadow:0 1px 2px rgba(0,0,0,.6)');
   pv.appendChild(n);
  }
  if(!list.length)pv.appendChild(el('p','ws-pvempty','Nothing yet. Add a button or some text.'));
 }
 function renderList(){
  left.innerHTML='';
  if(!list.length)left.appendChild(el('p','ws-hint','No buttons or text yet.'));
  list.forEach((e,i)=>{
   const card=el('div','ws-card'),head=el('div','ws-cardh');head.appendChild(el('b','',e.kind==='button'?'Button':e.kind==='score'?'Score':'Text'));
   const del=el('button','ws-btn','Remove');del.type='button';del.onclick=()=>{list.splice(i,1);saveSoon();renderList();renderPv()};head.appendChild(del);card.appendChild(head);
   const row=(label,node)=>{const w=el('div','ws-row'),l=el('label','',label);w.append(l,node);card.appendChild(w);return node};
   const sel=(o,val,fn)=>{const s=el('select');opt(s,o,String(val));s.onchange=()=>fn(s.value);return s};
   const names=partNames();
   if(e.kind!=='score'){const t=el('input');t.type='text';t.maxLength=40;t.value=e.text||'';t.oninput=()=>{e.text=t.value;saveSoon();renderPv()};row(e.kind==='button'?'Button text':'Text',t)}
   row('Where',sel(POSN,e.pos,v=>{e.pos=v;saveSoon();renderPv()}));
   row('Size',sel(SIZES.map((s,k)=>[String(k),s]),e.size,v=>{e.size=+v;saveSoon();renderPv()}));
   const ci=el('input');ci.type='color';ci.value=hex6(e.color,'#2fa6ff');ci.oninput=()=>{e.color=ci.value;saveSoon();renderPv()};row('Color',ci);
   card.appendChild(palette(c=>{e.color=c;ci.value=c;saveSoon();renderPv()}));
   if(e.kind==='button'){
    row('When pressed',sel(BACTS,e.act||'msg',v=>{e.act=v;e.v=v==='points'?'10':v==='jump'?'110':v==='msg'?'Hello!':'';saveSoon();renderList()}));
    const a=e.act||'msg';
    if(a==='msg'){const t=el('input');t.type='text';t.maxLength=60;t.value=e.v||'';t.oninput=()=>{e.v=t.value;saveSoon()};row('Message',t)}
    else if(a==='points'||a==='jump'){const t=el('input');t.type='number';t.step='any';t.value=e.v||'';t.onchange=()=>{e.v=String(num(t.value,a==='jump'?110:10));saveSoon()};row(a==='jump'?'Jump power':'Points',t)}
    else if(a==='tele'||a==='toggle'||a==='color'){
     const o=(names.length?names:['']).map(n=>[n,n||'(add some parts first)']);if(!names.includes(e.v))e.v=names[0]||'';
     row(a==='tele'?'Teleport to':'Which part',sel(o,e.v,v=>{e.v=v;saveSoon()}));
     if(a==='color'){const c2=el('input');c2.type='color';c2.value=hex6(e.c,'#ff4d4d');c2.oninput=()=>{e.c=c2.value;saveSoon()};row('Change it to',c2)}
    }
    const tcfg=S.doc.teams; // a button can also move you to a team, on top of whatever else it does
    if(tcfg&&tcfg.on)row('Also changes your team',sel([['','No team change'],...tcfg.list.map((t,k)=>[String(k),'Join '+t.name])],e.team==null?'':String(e.team),v=>{e.team=v;saveSoon()}));
    else card.appendChild(el('p','ws-hint','Want a button that picks a team? Turn on Teams in Settings first.'));
   }
   left.appendChild(card);
  });
 }
 renderList();renderPv();
 const a=el('div','ws-acts');a.appendChild(d.done);f.appendChild(a);
}

/* ---------- compile the Workshop game into a playable world ---------- */
function compileWorld(doc){
 const st=gameSettings(doc.settings),code=doc.code||{},uiL=(doc.ui||[]).slice(0,12);
 const src=doc.parts,parts=src.map(p=>Object.assign({},p));
 const T={},B2={},TB={},SC=[];let n=0,hasScore=false;const teamsOn=!!(doc.teams&&doc.teams.on&&doc.teams.list&&doc.teams.list.length>=2);
 parts.forEach(p=>{if(p.act)p.name=String(p.name||'Part').slice(0,30)+'~'+(++n)});
 const top=(q,up)=>[+(+q.pos[0]).toFixed(2),+(+q.pos[1]+q.size[1]/2+up).toFixed(2),+(+q.pos[2]).toFixed(2)];
 const findPart=nm=>src.findIndex(q=>q.name===nm);
 src.forEach((q,i)=>{
  const a=q.act,v=String(q.arg||''),k=parts[i].name;if(!a)return;
  if(a==='reset')T[k]=['r'];
  else if(a==='check')T[k]=['c',...top(q,2)];
  else if(a==='jump')T[k]=['j',clamp(num(v,110),20,300)];
  else if(a==='coin'){T[k]=['k',clamp(Math.round(num(v,1)),1,1000)];hasScore=true}
  else if(a==='points'){T[k]=['p',clamp(Math.round(num(v,10)),-1000,1000)];hasScore=true}
  else if(a==='tele'){const j=src.findIndex((o,x)=>o.name===v&&x!==i);if(j>=0)T[k]=['t',...top(src[j],3)]}
  else if(a==='msg')T[k]=['m',v.slice(0,60)];
  else if(a==='win')T[k]=['w',(v||'You win!').slice(0,60)];
  else if(a==='give'){if(WEAPONS[v])T[k]=['y',v]}
  else if(a==='heal')T[k]=['l',clamp(num(v,50),1,500),+(q.alpha||0),q.collide===false?0:1];
 });
 const cn=nm=>{const j=findPart(nm);return j>=0?parts[j].name:nm};
 const list=uiL.slice();if(hasScore&&!list.some(e=>e.kind==='score'))list.push({kind:'score',pos:'tc',size:2,color:'#ffffff'});
 let html='';
 list.forEach((e,i)=>{
  const id='ui'+i,pos=POSCSS[e.pos]||POSCSS.tc,sz=SIZEPX[clamp(+e.size||0,0,2)],col=hex6(e.color,'#2fa6ff'),txt=esc(String(e.text||'').slice(0,40));
  if(e.kind==='button'){
   html+='<button id="'+id+'" data-id="'+id+'" style="position:absolute;'+pos+';font-size:'+sz+'px;background:'+col+';color:'+contrast(col)+';border:0;border-radius:12px;padding:.5em 1.1em;font-weight:bold;box-shadow:0 3px 0 rgba(0,0,0,.3);cursor:pointer;font-family:inherit">'+(txt||'Button')+'</button>';
   const a=e.act||'msg',v=String(e.v||'');
   if(teamsOn&&e.team!==''&&e.team!=null&&+e.team>=0&&+e.team<Math.min(4,doc.teams.list.length))TB[id]=Math.round(+e.team);
   if(a==='none'){}
   else if(a==='msg')B2[id]=['m',v.slice(0,60)];
   else if(a==='respawn')B2[id]=['r'];
   else if(a==='points'){B2[id]=['p',clamp(Math.round(num(v,10)),-1000,1000)];hasScore=true}
   else if(a==='jump')B2[id]=['j',clamp(num(v,110),20,300)];
   else if(a==='tele'){const j=findPart(v);B2[id]=j>=0?['t',...top(src[j],3)]:['m','(no place chosen)']}
   else if(a==='toggle'){B2[id]=findPart(v)>=0?['h',cn(v)]:['m','(no part chosen)']}
   else if(a==='color'){B2[id]=findPart(v)>=0?['g',cn(v),hex6(e.c,'#ff4d4d')]:['m','(no part chosen)']}
  }else{
   const score=e.kind==='score';if(score)SC.push(id);
   html+='<div id="'+id+'" style="position:absolute;'+pos+';font-size:'+sz+'px;font-weight:bold;color:'+col+';text-shadow:0 2px 3px rgba(0,0,0,.6);white-space:nowrap">'+(score?'Score: 0':txt)+'</div>';
  }
 });
 let script='';
 if(Object.keys(T).length||Object.keys(B2).length||Object.keys(TB).length||SC.length){
  script='(function(){var S={score:0},T='+JSON.stringify(T)+',B='+JSON.stringify(B2)+',TB='+JSON.stringify(TB)+',SC='+JSON.stringify(SC)+',V={},cd=0;\n'+
  'function upd(){for(var i=0;i<SC.length;i++)gb.ui(SC[i],"Score: "+S.score)}\n'+
  'function go(a,name){var k=a[0];\n'+
  ' if(k==="r")gb.respawn();\n'+
  ' else if(k==="c"){gb.setSpawn(a[1],a[2],a[3]);gb.toast("Checkpoint saved!")}\n'+
  ' else if(k==="t"){var t=Date.now();if(t<cd)return;cd=t+1500;gb.teleport(a[1],a[2],a[3])}\n'+
  ' else if(k==="j")gb.launch(a[1]);\n'+
  ' else if(k==="k"){S.score+=a[1];gb.remove(name);upd()}\n'+
  ' else if(k==="p"){S.score+=a[1];upd()}\n'+
  ' else if(k==="m")gb.toast(a[1]);\n'+
  ' else if(k==="w"){gb.text(a[1]);gb.toast(a[1])}\n'+
  ' else if(k==="h"){V[a[1]]=!V[a[1]];gb.set(a[1],{alpha:V[a[1]]?1:0,collide:!V[a[1]]})}\n'+
  ' else if(k==="y")gb.give(a[1]);\n'+
  ' else if(k==="l"){if(V[name])return;V[name]=1;gb.heal(a[1]);gb.set(name,{alpha:1,collide:false});setTimeout(function(){V[name]=0;gb.set(name,{alpha:a[2],collide:!!a[3]})},15000)}\n'+
  ' else if(k==="g")gb.set(a[1],{color:a[2]})}\n'+
  'gb.on("touch",function(e){var a=T[e.name];if(a)go(a,e.name)});\n'+
  'gb.on("click",function(id){var a=B[id];if(TB[id]!==undefined)gb.setTeam(TB[id]);if(a)go(a,"")});\n'+
  'gb.on("start",upd);\n})();\n';
 }
 script+=String(code.script||'');html+=String(code.html||'');
 if(script.length>48000)throw new Error('Your game has too many pieces with actions. Remove a few and try again.');
 if(html.length>19000)throw new Error('The on-screen buttons and text are too big. Remove a few and try again.');
 const w={v:1,parts,settings:st};if(script)w.script=script;
 w.src={ui:uiL.map(e=>Object.assign({},e)),code:{script:String(code.script||''),html:String(code.html||''),css:String(code.css||'')}};
 if(doc.teams)w.src.teams={on:!!doc.teams.on,friendly:!!doc.teams.friendly,list:doc.teams.list};
 const tm=doc.teams;if(tm&&tm.on&&tm.list&&tm.list.length>=2)w.teams={list:tm.list.slice(0,4).map(t=>({name:String(t.name||'Team').slice(0,12),color:hex6(t.color,'#ffffff')})),friendly:!!tm.friendly};if(html)w.html=html;if(code.css)w.css=String(code.css);
 return w;
}

/* ---------- publish ---------- */
async function openPublish(){
 if(S.playing)return;
 let me=null;try{me=(await (await fetch('/api/me')).json()).user}catch(e){}
 if(!S)return;
 if(!me){toast('Log in to publish your game.');location.hash='#login';return}
 if(!S.doc.parts.length)return toast('Add some parts first.');
 const ov=el('div','ws-modal'),f=el('form','ws-dlg');f.appendChild(el('h3','',S.edit?'Save your changes':'Publish your game'));
 const field=(label,node)=>{const w=el('div','ws-row'),l=el('label','',label);node.id='wspub-'+label[0];l.htmlFor=node.id;w.appendChild(l);w.appendChild(node);f.appendChild(w);return node};
 const nm=field('Name',el('input'));nm.type='text';nm.maxLength=30;nm.required=true;nm.value=S.edit?S.edit.name:'My game';
 let thumb=S.edit?null:captureStudio();
 const tw=el('div','ws-row'),tl=el('label','','Thumbnail'),pv=el('img','ws-thumbpv'),tn=el('p','ws-hint',S.edit?'Keeping the current thumbnail. Upload an image or use the Workshop view to change it.':thumb?'Using your current Workshop view. Upload an image to use your own instead.':'Upload an image to use as the thumbnail.'),tf=el('input');
 tf.type='file';tf.accept='image/*';tf.id='wspub-file';tl.htmlFor='wspub-file';pv.alt='Thumbnail preview';if(thumb)pv.src=thumb;else pv.hidden=true;
 const tr=el('button','ws-btn','Use Workshop view instead');tr.type='button';tr.hidden=!S.edit;
 tf.onchange=async()=>{er.textContent='';if(!tf.files[0])return;try{thumb=await imageToThumb(tf.files[0]);pv.src=thumb;pv.hidden=false;tn.textContent='Using your uploaded image.';tr.hidden=false}catch(x){er.textContent=x.message;tf.value=''}};
 tr.onclick=()=>{thumb=captureStudio();tf.value='';tr.hidden=true;if(thumb){pv.src=thumb;pv.hidden=false;tn.textContent='Using your current Workshop view. Upload an image to use your own instead.'}else{pv.hidden=true;tn.textContent='Upload an image to use as the thumbnail.'}};
 tw.append(tl,pv,tf,tn,tr);f.appendChild(tw);
const fileToDataUrl=f=>new Promise((ok,no)=>{const fr=new FileReader();fr.onload=()=>ok(String(fr.result).replace(/^data:[^;]*;/,'data:audio/mpeg;'));fr.onerror=()=>no(new Error('Could not read that music file.'));fr.readAsDataURL(f)});
 let music=null,musicVol=S.edit&&S.edit.mvol?S.edit.mvol:50,dropMusic=false; // background music (optional)
 const mw=el('div','ws-row'),ml=el('label','','Background music (optional)'),mf=el('input'),mn=el('p','ws-hint',S.edit&&S.edit.music?'This game already has music. Choose a new MP3 to replace it.':'MP3 only, up to 3 MB. It loops while people play. Only use music you made or have the right to use.'),mp=el('audio'),mvl=el('label','','Music loudness'),mv=el('input'),mr=el('button','ws-btn','Remove music');
 mf.type='file';mf.accept='audio/mpeg,.mp3';mf.id='wspub-music';ml.htmlFor=mf.id;mp.controls=true;mp.hidden=true;mp.style.width='100%';
 mv.type='range';mv.min=5;mv.max=100;mv.step=5;mv.value=musicVol;mv.id='wspub-mv';mvl.htmlFor=mv.id;mv.oninput=()=>{musicVol=+mv.value;mp.volume=musicVol/100};
 mr.type='button';mr.hidden=!(S.edit&&S.edit.music);
 mf.onchange=()=>{er.textContent='';const x=mf.files[0];music=null;mp.hidden=true;if(!x)return;if(!/\.mp3$/i.test(x.name)&&x.type!=='audio/mpeg'){er.textContent='Please choose an MP3 file.';mf.value='';return}if(x.size>3145728){er.textContent='That file is too big. The limit is 3 MB.';mf.value='';return}music=x;dropMusic=false;if(mp.dataset.u)URL.revokeObjectURL(mp.dataset.u);mp.dataset.u=URL.createObjectURL(x);mp.src=mp.dataset.u;mp.volume=musicVol/100;mp.hidden=false};
 mr.onclick=()=>{dropMusic=true;music=null;mf.value='';mp.hidden=true;mr.hidden=true;mn.textContent='The music will be removed when you save.'};
 mw.append(ml,mf,mn,mp,mvl,mv,mr);f.appendChild(mw);
 const gn=field('Genre',el('select'));['Adventure','Action','Racing','Puzzle','Simulation','Social'].forEach(g=>{const o=el('option','',g);o.value=g;gn.appendChild(o)});
 const ds=field('Description',el('textarea'));ds.rows=2;ds.maxLength=140;if(S.edit){gn.value=S.edit.genre||'Adventure';ds.value=S.edit.desc==='No description yet.'?'':S.edit.desc}
 const er=el('p','err');f.appendChild(er);
 const acts=el('div','ws-acts'),ok=el('button','btn green',S.edit?'Save changes':'Publish'),no=el('button','btn','Cancel');no.type='button';no.onclick=()=>ov.remove();
 acts.appendChild(ok);acts.appendChild(no);f.appendChild(acts);ov.appendChild(f);S.ui.root.appendChild(ov);nm.select();nm.focus();
 ov.addEventListener('keydown',e=>{if(e.key==='Escape')ov.remove()});
 f.onsubmit=async e=>{
  e.preventDefault();er.textContent='';ok.disabled=true;
  try{
   const r=await fetch(S.edit?'/api/games/'+S.edit.id+'/edit':'/api/games',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:nm.value,genre:gn.value,desc:ds.value,thumb:thumb||undefined,world:compileWorld(S.doc)})});
   const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Something went wrong.');
   let mErr='';{ // the music goes up separately, once the game itself is saved
    const gid=S.edit?S.edit.id:j.game.id,hadM=!!(S.edit&&S.edit.music),pl={};
    if(music){pl.audio=await fileToDataUrl(music).catch(x=>{mErr=x.message;return null});pl.vol=musicVol;if(!pl.audio)delete pl.audio}
    else if(dropMusic)pl.remove=true;
    else if(hadM&&musicVol!==(S.edit.mvol||50))pl.vol=musicVol;
    if(Object.keys(pl).length){try{const mr2=await fetch('/api/games/'+gid+'/music',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pl)});const mj=await mr2.json().catch(()=>({}));if(!mr2.ok)mErr=mj.error||'The music could not be saved.'}catch(x){mErr='The music could not be saved.'}}
   }
   if(S.edit){const ed=S.edit;ed.clean=true;try{localStorage.removeItem(KEY+'_e_'+ed.id)}catch(e){}toast(mErr?'Saved, but the music was not added: '+mErr:'Your changes are saved.');if(ed.onSaved)ed.onSaved(ed.id);else location.hash='#game/'+ed.id;return}
   toast(mErr?'Published, but the music was not added: '+mErr:'Published. Anyone can find it now.');location.hash='#game/'+j.game.id;
  }catch(x){er.textContent=x.message;ok.disabled=false}
 };
}

window.Workshop={
 mount,unmount,play,stopPlay,imageToThumb,buildMap,compileWorld,worldToDoc,
 audio:{get:()=>({music:AUD.music,sfx:AUD.sfx}),set:audSet},
 /* the current game as plain data, ready for publishing in the next stage */
 getGame(){return S?JSON.parse(JSON.stringify(S.doc)):JSON.parse(localStorage.getItem(KEY)||'null')}
};
})();