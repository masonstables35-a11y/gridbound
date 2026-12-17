/* GRIDBOUND Workshop, stage 1: 3D viewport, parts, move/scale/rotate tools,
   explorer, properties, premade structures, undo/redo, autosave.
   Needs three.js (r128) loaded before this file. */
(function(){
'use strict';
const KEY='gb_workshop_v1', MAX_PARTS=1000, BUILD='2026-12-15 keyz-keystone';
const MATS={Plastic:{r:.55,m:0},Metal:{r:.3,m:.85},Matte:{r:1,m:0},Neon:{r:.4,m:0,e:1}};
const AXC=[0xff4a4a,0x3fd23f,0x4a74ff], AXV=[[1,0,0],[0,1,0],[0,0,1]];
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const num=(v,d)=>{v=parseFloat(v);return isFinite(v)?v:d};
const rad=d=>d*Math.PI/180, deg=r=>r*180/Math.PI;
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};
let S=null; // active session

/* ---------- data ---------- */
function mk(type,pos,size,o){
 return Object.assign({id:'',name:type[0].toUpperCase()+type.slice(1),type,pos:pos.slice(),size:size.slice(),rot:[0,0,0],
  color:'#a3a2a5',mat:'Plastic',alpha:0,anchored:true,collide:true,spawn:false,group:''},o||{});
}
function defaultDoc(){
 return {v:1,nextId:2,nextGroup:1,parts:[Object.assign(mk('block',[0,-1,0],[200,2,200],{name:'Baseplate',color:'#4f9d3a'}),{id:'p1'})]};
}
function loadDoc(){
 try{const d=JSON.parse(localStorage.getItem(KEY));if(d&&Array.isArray(d.parts))return d}catch(e){}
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
function mount(host){
 unmount();
 if(!window.THREE){host.innerHTML='';host.appendChild(el('p','empty','Workshop needs three.js, which could not be loaded. Check your connection and refresh the page.'));return}
 const T=window.THREE;
 S={T,host,doc:loadDoc(),sel:[],tool:'select',snap:1,meshes:new Map(),undo:[],redo:[],last:'',
    cam:{yaw:.8,pitch:.55,dist:46,target:new T.Vector3(0,3,0)},keys:{},rmb:false,drag:null,raf:0,fog:null,listeners:[],ro:null,saveT:0};
 S.doc.nextId=S.doc.nextId||S.doc.parts.length+2;S.doc.nextGroup=S.doc.nextGroup||1;
 S.last=JSON.stringify(S.doc.parts);
 buildUI();buildScene();syncAll();refreshAll();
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
function saveNow(){if(!S)return;try{localStorage.setItem(KEY,JSON.stringify(S.doc));setStatus('Saved')}catch(e){setStatus('Could not save (storage full)')}}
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
 btn(g,'Play','Test your game (walk around in it)',testPlay).classList.add('green');
 btn(g,'Publish','Publish your game to GRIDBOUND',openPublish).classList.add('green');
 btn(g,'New game','Start a new empty game',()=>{if(confirm('Start a new game? Your current Workshop game will be cleared.')){S.doc=defaultDoc();S.sel=[];S.undo=[];S.redo=[];S.last=JSON.stringify(S.doc.parts);syncAll();refreshAll();saveNow()}});
 bar.appendChild(ui.status);

 // left: toolbox
 const left=el('aside','ws-side');
 const tb=el('div','ws-sec');tb.appendChild(el('h3','','Parts'));
 const pg=el('div','ws-tools');BLOCKS.forEach(b=>{const x=el('button','ws-tool',b.name);x.type='button';x.onclick=()=>addBlock(b);pg.appendChild(x)});tb.appendChild(pg);left.appendChild(tb);
 const st=el('div','ws-sec');st.appendChild(el('h3','','Structures'));
 const sg=el('div','ws-tools');STRUCTS.forEach(s=>{const x=el('button','ws-tool',s.name);x.type='button';x.onclick=()=>addStruct(s);sg.appendChild(x)});st.appendChild(sg);left.appendChild(st);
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
  P.appendChild(row);
 }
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
 mt.transparent=p.alpha>0;mt.opacity=1-p.alpha;mt.depthWrite=p.alpha<.5;mt.needsUpdate=true;
 m.castShadow=p.alpha<.5;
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
 if(!PL)return;const H=PL;PL=null;H.dead=true;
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
function makeAvatar(T,body,limb){
 const av=new T.Group(),mat=c=>new T.MeshStandardMaterial({color:c,roughness:.6});
 const bx=(parent,wd,h,d,c,x,y)=>{const m=new T.Mesh(new T.BoxGeometry(wd,h,d),mat(c));m.position.set(x,y,0);m.castShadow=true;parent.add(m)};
 const pivot=(x,y)=>{const g=new T.Group();g.position.set(x,y,0);av.add(g);return g};
 bx(av,1.8,2,1,body,0,2.7); // torso
 const ll=pivot(-.5,1.7),rl=pivot(.5,1.7),la=pivot(-1.25,3.65),ra=pivot(1.25,3.65); // hips and shoulders
 bx(ll,.8,1.7,.9,0x27408b,0,-.85);bx(rl,.8,1.7,.9,0x27408b,0,-.85);bx(la,.6,1.9,.8,limb,0,-.95);bx(ra,.6,1.9,.8,limb,0,-.95);
 const HR=.68,HH=1.15,HB=.16; // head: radius, height, rounded-edge size
 const head=new T.Mesh(roundedHead(T,HR,HH,HB),mat(limb));head.position.y=4.3;head.castShadow=true;av.add(head);
 addFace(T,head,HR,HH-HB*2);
 av.userData.rig={la,ra,ll,rl,t:Math.random()*6,ph:0,walk:0,air:0,ag:0};
 return av;
}
// R6-style animation: arms and legs swing from the shoulders and hips (opposite arm and leg together), arms sway gently when standing, arms go up in the air
function animateAvatar(av,dt,moving,onGround){
 const R=av.userData.rig;if(!R)return;
 dt=Math.min(Math.max(dt,0),.1);const k=Math.min(1,dt*12);
 R.t+=dt;R.ag=onGround?0:R.ag+dt;
 const air=R.ag>.12?1:0;
 R.air+=(air-R.air)*k;R.walk+=((moving&&!air?1:0)-R.walk)*k;
 if(moving&&!air)R.ph+=dt*9;
 const sw=Math.sin(R.ph),id=Math.sin(R.t*1.7),A=1-R.air,w=R.walk;
 R.la.rotation.x=(sw*w+id*.07*(1-w))*A-2.7*R.air;
 R.ra.rotation.x=(-sw*w-id*.07*(1-w))*A-2.7*R.air;
 R.ll.rotation.x=-sw*.85*w*A+.2*R.air;
 R.rl.rotation.x=sw*.85*w*A-.2*R.air;
 R.la.rotation.z=(-.04+id*.03)*(1-w)*A;
 R.ra.rotation.z=(.04-id*.03)*(1-w)*A;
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
function nameTag(T,name,tier,founder){
 const H=founder?96:64,oy=H-64,c=document.createElement('canvas');c.width=320;c.height=H;const x=c.getContext('2d');
 if(founder){ // small "FOUNDER" pill above the name for accounts made before the 2027 release
  x.beginPath();if(x.roundRect)x.roundRect(88,6,144,28,14);else x.rect(88,6,144,28);
  x.fillStyle='#0b2f7a';x.fill();x.lineWidth=3;x.strokeStyle='#ffd23f';x.stroke();
  x.font='bold 20px "Trebuchet MS",Verdana,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillStyle='#ffd23f';x.fillText('FOUNDER',160,21);
 }
 x.font='bold 34px "Trebuchet MS",Verdana,sans-serif';x.textAlign='left';x.textBaseline='middle';x.lineWidth=7;x.strokeStyle='rgba(10,36,88,.9)';
 const t=String(name).slice(0,20),tw=Math.min(250,x.measureText(t).width),sym=TIERC[tier]?38:0,gap=sym?6:0,left=(320-(sym+gap+tw))/2;
 if(sym)drawKeystone(x,left+sym/2,32+oy,2,tier);
 x.strokeText(t,left+sym+gap,34+oy,250);x.fillStyle='#fff';x.fillText(t,left+sym+gap,34+oy,250);
 const s=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(c),transparent:true,depthTest:false}));
 s.scale.set(10,2*H/64,1);s.position.y=6.6+(H-64)/64;s.renderOrder=5;return s;
}
/* ---------- uploaded scripts: run in a locked-down hidden frame, never on the page itself ---------- */
function boot(){
 const ev={},parts=[],post=m=>parent.postMessage(m,'*'),emit=(n,...a)=>{for(const f of ev[n]||[])try{f(...a)}catch(x){post({c:'error',t:String(x.message||x)})}};
 const gb={you:'',players:[],pos:{x:0,y:0,z:0},
  part:p=>{if(parts.length<1000)parts.push(p)},on:(n,f)=>{(ev[n]=ev[n]||[]).push(f)},
  text:t=>post({c:'text',t:String(t)}),toast:t=>post({c:'toast',t:String(t)}),
  teleport:(x,y,z)=>post({c:'tp',v:[x,y,z]}),respawn:()=>post({c:'respawn'}),effect:n=>post({c:'fx',n}),add:p=>post({c:'add',p}),remove:name=>post({c:'remove',name}),ui:(id,t)=>post({c:'ui',id,t:String(t)}),kill:t=>post({c:'kill',t:String(t||'')}),setSpawn:(x,y,z)=>post({c:'spawn',v:[x,y,z]}),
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
 const hud=el('div','wsp-hud'),mb=el('button','ws-btn','Menu'),lb=el('button','ws-btn','Leaderboard'),hint=el('span','wsp-hint','Move: W A S D. Jump: Space. Look: drag. Zoom: wheel. Menu: Esc.');
 mb.type=lb.type='button';mb.title='Open the menu (Esc)';hint.style.visibility='hidden';hud.append(mb,hint,lb);host.appendChild(hud);
 const r=new T.WebGLRenderer({canvas:cv,antialias:true});r.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
 r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
 const sc=new T.Scene();sc.background=new T.Color(0xa9cdf5);sc.fog=new T.Fog(0xa9cdf5,200,600);
 sc.add(new T.HemisphereLight(0xffffff,0x6c88b0,.85));
 const sun=new T.DirectionalLight(0xffffff,.75);sun.position.set(60,100,40);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
 const s2=sun.shadow.camera;s2.left=s2.bottom=-90;s2.right=s2.top=90;s2.near=1;s2.far=300;sc.add(sun,sun.target);
 const cam=new T.PerspectiveCamera(65,1,.1,1500);
 const G=geometries(T),cols=[];let spawn=null;
 const av=makeAvatar(T,0x2f7bff,0xffd23f);
 if(opt.you&&opt.you!=='Guest')av.add(nameTag(T,opt.you,opt.tier||'',!!opt.founder));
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
  const dx=mx*16*dt,dz=mz*16*dt,ox=pos.x,oz=pos.z,oy=pos.y;
  pos.x+=dx;pos.z+=dz;resolve(pos,info);
  if(info.side&&ml>0&&grounded&&Math.hypot(pos.x-ox,pos.z-oz)<Math.hypot(dx,dz)*.6){ // walk up small steps
   const t=new T.Vector3(ox+dx,oy+1.3,oz+dz);if(!blocked(t)){pos.copy(t);vy=0}
  }
  if(!menuOpen&&keys.Space&&grounded){vy=50;grounded=false}
  vy=Math.max(-150,vy-196*dt);pos.y+=vy*dt;resolve(pos,info);
  grounded=false;
  if(info.up&&vy<=0){vy=0;grounded=true}
  if(info.ceil&&vy>0)vy=0;
  if(pos.y<-250)respawn();
 }
 const H=PL={raf:0,ls:[],opt,host,r,ro:null,timers:[],dead:false};
 const lis=(t,e,f,o)=>{t.addEventListener(e,f,o);H.ls.push([t,e,f,o])};
 lis(window,'keydown',e=>{if(wOpen){wheelKey(e);return}const t=e.target&&e.target.tagName;if(t==='INPUT'||t==='TEXTAREA'||t==='SELECT')return;
  if(e.code==='Escape'){e.preventDefault();toggleMenu();return}
  if(e.code==='Enter'&&net&&!menuOpen){e.preventDefault();openChat();return}
  if(menuOpen)return;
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
  const s={x:+pos.x.toFixed(2),y:+pos.y.toFixed(2),z:+pos.z.toFixed(2),r:+av.rotation.y.toFixed(2)},j=JSON.stringify(s);
  if(!force&&j===lastSent)return;lastSent=j;net.send(s);
 };
 const onMsg=(from,d)=>{
  if(!d||typeof d!=='object')return;
  if('gs' in d){emit('message',d.gs,from);return}
  const x=+d.x,y=+d.y,z=+d.z,rr=+d.r;if(!(isFinite(x)&&isFinite(y)&&isFinite(z)&&isFinite(rr)))return;
  let o=remotes.get(from);
  if(!o){const g=makeAvatar(T,0xff8a3d,0xffd23f);g.add(nameTag(T,from,(net.tiers&&net.tiers[from])||'',!!(net.founders&&net.founders[from])));g.position.set(x,y,z);sc.add(g);o={g,t:[x,y,z],r:rr};remotes.set(from,o)}
  o.t=[clamp(x,-5000,5000),clamp(y,-1000,5000),clamp(z,-5000,5000)];o.r=rr;
 };
 const onJoin=n=>{if(!names.includes(n))names.push(n);sendState(true);emit('join',n)};
 const onLeave=n=>{names=names.filter(x=>x!==n);const o=remotes.get(n);if(o){clearBubble(o.g);sc.remove(o.g);remotes.delete(n)}};

 // chat (only on live servers): Enter opens the box, Enter sends, Esc cancels
 let cl=null,ci=null;
 if(net){
  hint.textContent+=' Chat: Enter.';
  cl=el('div','wsc');cl.setAttribute('aria-live','polite');host.appendChild(cl);
  { // everyone types; the server filters chat for players under 13
   ci=el('input','wsc-in');ci.type='text';ci.maxLength=200;ci.hidden=true;ci.placeholder=net.kid?'Type a message (chat is filtered)':'Type a message and press Enter';ci.setAttribute('aria-label','Chat message');host.appendChild(ci);
   ci.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==='Enter'){const t=ci.value.trim();if(t&&net.chat)net.chat(t);ci.value='';closeChat()}
    else if(e.key==='Escape'){ci.value='';closeChat()}
   };
  }
 }
 // chat wheel (under-13s): scroll or use Up/Down, Enter sends one of the server's fixed phrases
 let wq=null,wi=0,wOpen=false;
 function openWheel(){if(H.wheel)H.wheel.open()}
 function closeWheel(){if(H.wheel)H.wheel.close()}
 function wheelKey(e){if(H.wheel)H.wheel.key(e)}
 function openChat(){if(menuOpen)return;if(!ci)return;for(const k in keys)delete keys[k];ci.hidden=false;cl.classList.add('open');ci.focus()}
 function closeChat(){if(!ci)return;ci.hidden=true;cl.classList.remove('open');cv.focus({preventScroll:true})}
 const bubs=new Map(); // speech bubbles above heads: group -> {s,exp}
 function clearBubble(g){const b=bubs.get(g);if(!b)return;g.remove(b.s);b.s.material.map.dispose();b.s.material.dispose();bubs.delete(g)}
 function showBubble(g,text){if(!g)return;clearBubble(g);const s=makeBubble(T,text);g.add(s);bubs.set(g,{s,exp:performance.now()+Math.min(9000,4000+String(text).length*70)})}
 const onChat=(from,text)=>{
  showBubble(from===opt.you?av:(remotes.get(from)||{}).g,text);
  if(!cl)return;
  const p=el('p','new');p.appendChild(el('b','',from+': '));p.appendChild(document.createTextNode(String(text).slice(0,200)));
  cl.appendChild(p);while(cl.children.length>40)cl.firstChild.remove();cl.scrollTop=cl.scrollHeight;
  H.timers.push(setTimeout(()=>p.classList.add('old'),12000));
 };

 // pause menu and leaderboard
 let menuOpen=false;
 const menu=el('div','wsm'),card=el('div','wsm-card');menu.hidden=true;card.appendChild(el('h3','','Menu'));const plist=el('p','wsm-players');if(net)card.appendChild(plist);
 const mbtn=(t,fn,cls)=>{const b=el('button','btn '+(cls||''),t);b.type='button';b.onclick=fn;card.appendChild(b)};
 mbtn('Resume',()=>toggleMenu(false),'green');mbtn('Respawn',()=>{respawn();toggleMenu(false)});mbtn('Leave game',()=>stopPlay());
 card.appendChild(el('p','wsm-ver','Workshop build '+BUILD));
 menu.appendChild(card);host.appendChild(menu);
 function toggleMenu(v){
  menuOpen=v==null?!menuOpen:v;menu.hidden=!menuOpen;if(menuOpen){closeChat();closeWheel()}
  if(menuOpen&&net)plist.textContent='On this server ('+names.length+'): '+names.join(', ');
  if(menuOpen){for(const k in keys)delete keys[k];card.querySelector('button').focus()}else cv.focus({preventScroll:true});
 }
 mb.onclick=()=>toggleMenu();
 const bp=el('div','wslb');bp.hidden=true;host.appendChild(bp);let bOpen=false;
 const fmt=s=>s>=3600?Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m':s>=60?Math.floor(s/60)+'m':Math.round(s)+'s';
 async function loadBoard(){
  const note=t=>el('p','wslb-note',t);
  if(!opt.gameId){bp.replaceChildren(el('h3','','Leaderboard'),note('Publish this game to give it a leaderboard.'));return}
  try{
   const j=await (await fetch('/api/games/'+opt.gameId+'/leaderboard')).json();if(H.dead)return;
   const kids=[el('h3','','Leaderboard: time played')];
   if(!j.board||!j.board.length)kids.push(note('No one is on the board yet. Log in and play to get on it.'));
   else{const ol=el('ol');j.board.forEach(x=>{const li=el('li',x.name===opt.you?'me':'');li.appendChild(el('span','',x.name));li.appendChild(el('b','',fmt(x.secs)));ol.appendChild(li)});kids.push(ol)}
   if(!opt.you||opt.you==='Guest')kids.push(note('Log in to appear on the leaderboard.'));
   bp.replaceChildren(...kids);
  }catch(e){if(!H.dead)bp.replaceChildren(el('h3','','Leaderboard'),note('Could not load the leaderboard.'))}
 }
 lb.onclick=()=>{bOpen=!bOpen;bp.hidden=!bOpen;clearInterval(H.bt);if(bOpen){loadBoard();H.bt=setInterval(loadBoard,15000)}};
 const resize=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;r.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()};
 H.ro=new ResizeObserver(resize);H.ro.observe(host);resize();
 cv.focus({preventScroll:true});

 // gameplay script (uploaded games)
 const items=[],touching=new Set();let script=null;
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
   av.rotation.z=0;H.fx=null;if(fx.l===3)respawn();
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
   else if(m.c==='add'&&m.p&&items.length<1500)addPart(m.p);
   else if(m.c==='remove')for(let i=items.length;i--;){const it=items[i];if(it.p.name!==m.name)continue;sc.remove(it.m);it.m.material.dispose();const j=cols.indexOf(it.col);if(j>=0)cols.splice(j,1);items.splice(i,1)}
   else if(m.c==='ui'&&ui){const n=ui.getElementById(String(m.id));if(n)n.textContent=String(m.t).slice(0,500)}
   else if(m.c==='fx'&&!H.killed)injure(+m.n);
   else if(m.c==='kill'&&!H.killed){ // the character bursts apart, then the player is removed
    H.killed=true;const why=String(m.t||'You were eliminated.').slice(0,150),bits=av.children.map(c=>({c,v:[(Math.random()-.5)*.9,Math.random()*.7+.2,(Math.random()-.5)*.9]}));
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
    q.set(pos.x,pos.y+2.5,pos.z).sub(it.col.pos).applyQuaternion(it.col.inv);const s=it.p.size;
    const hit=Math.abs(q.x)<=s[0]/2+1.2&&Math.abs(q.y)<=s[1]/2+2.7&&Math.abs(q.z)<=s[2]/2+1.2;
    if(!hit)touching.delete(it);else if(!touching.has(it)){touching.add(it);emit('touch',{name:it.p.name,pos:it.p.pos})}
   }
  },50));
 }
 function begin(){
  respawn();av.visible=true;started=true;hint.style.visibility='visible';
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
    items.push({p:Object.assign({},p),m,col});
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
 const ov=el('div','wsplay');S.ui.vp.appendChild(ov);S.playing=true;
 play(ov,{parts:S.doc.parts},{onStop:()=>{ov.remove();if(S){S.playing=false;S.ui.canvas.focus()}}});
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

/* ---------- publish ---------- */
async function openPublish(){
 if(S.playing)return;
 let me=null;try{me=(await (await fetch('/api/me')).json()).user}catch(e){}
 if(!S)return;
 if(!me){toast('Log in to publish your game.');location.hash='#login';return}
 if(!S.doc.parts.length)return toast('Add some parts first.');
 const ov=el('div','ws-modal'),f=el('form','ws-dlg');f.appendChild(el('h3','','Publish your game'));
 const field=(label,node)=>{const w=el('div','ws-row'),l=el('label','',label);node.id='wspub-'+label[0];l.htmlFor=node.id;w.appendChild(l);w.appendChild(node);f.appendChild(w);return node};
 const nm=field('Name',el('input'));nm.type='text';nm.maxLength=30;nm.required=true;nm.value='My game';
 let thumb=captureStudio();
 const tw=el('div','ws-row'),tl=el('label','','Thumbnail'),pv=el('img','ws-thumbpv'),tn=el('p','ws-hint',thumb?'Using your current Workshop view. Upload an image to use your own instead.':'Upload an image to use as the thumbnail.'),tf=el('input');
 tf.type='file';tf.accept='image/*';tf.id='wspub-file';tl.htmlFor='wspub-file';pv.alt='Thumbnail preview';if(thumb)pv.src=thumb;else pv.hidden=true;
 const tr=el('button','ws-btn','Use Workshop view instead');tr.type='button';tr.hidden=true;
 tf.onchange=async()=>{er.textContent='';if(!tf.files[0])return;try{thumb=await imageToThumb(tf.files[0]);pv.src=thumb;pv.hidden=false;tn.textContent='Using your uploaded image.';tr.hidden=false}catch(x){er.textContent=x.message;tf.value=''}};
 tr.onclick=()=>{thumb=captureStudio();tf.value='';tr.hidden=true;if(thumb){pv.src=thumb;pv.hidden=false;tn.textContent='Using your current Workshop view. Upload an image to use your own instead.'}else{pv.hidden=true;tn.textContent='Upload an image to use as the thumbnail.'}};
 tw.append(tl,pv,tf,tn,tr);f.appendChild(tw);
 const gn=field('Genre',el('select'));['Adventure','Action','Racing','Puzzle','Simulation','Social'].forEach(g=>{const o=el('option','',g);o.value=g;gn.appendChild(o)});
 const ds=field('Description',el('textarea'));ds.rows=2;ds.maxLength=140;
 const er=el('p','err');f.appendChild(er);
 const acts=el('div','ws-acts'),ok=el('button','btn green','Publish'),no=el('button','btn','Cancel');no.type='button';no.onclick=()=>ov.remove();
 acts.appendChild(ok);acts.appendChild(no);f.appendChild(acts);ov.appendChild(f);S.ui.root.appendChild(ov);nm.select();nm.focus();
 ov.addEventListener('keydown',e=>{if(e.key==='Escape')ov.remove()});
 f.onsubmit=async e=>{
  e.preventDefault();er.textContent='';ok.disabled=true;
  try{
   const r=await fetch('/api/games',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:nm.value,genre:gn.value,desc:ds.value,thumb:thumb||undefined,world:{v:1,parts:S.doc.parts}})});
   const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||'Something went wrong.');
   toast('Published. Anyone can find it now.');location.hash='#game/'+j.game.id;
  }catch(x){er.textContent=x.message;ok.disabled=false}
 };
}

window.Workshop={
 mount,unmount,play,stopPlay,imageToThumb,buildMap,
 /* the current game as plain data, ready for publishing in the next stage */
 getGame(){return S?JSON.parse(JSON.stringify(S.doc)):JSON.parse(localStorage.getItem(KEY)||'null')}
};
})();