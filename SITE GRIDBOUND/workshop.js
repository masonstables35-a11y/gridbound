/* GRIDBOUND Workshop, stage 1: 3D viewport, parts, move/scale/rotate tools,
   explorer, properties, premade structures, undo/redo, autosave.
   Needs three.js (r128) loaded before this file. */
(function(){
'use strict';
const KEY='gb_workshop_v1', MAX_PARTS=1000;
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
 m.position.set(p.pos[0],p.pos[1],p.pos[2]);m.scale.set(p.size[0],p.size[1],p.size[2]);
 m.rotation.set(rad(p.rot[0]),rad(p.rot[1]),rad(p.rot[2]));
 const d=MATS[p.mat]||MATS.Plastic,mt=m.material;
 mt.color.set(p.color);mt.roughness=d.r;mt.metalness=d.m;
 mt.emissive.set(d.e?p.color:0x000000);mt.emissiveIntensity=d.e?.9:0;
 mt.transparent=p.alpha>0;mt.opacity=1-p.alpha;mt.depthWrite=p.alpha<.5;mt.needsUpdate=true;
 m.castShadow=p.alpha<.5;
 return m;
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
 if(!S)return;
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

window.Workshop={
 mount,unmount,
 /* the current game as plain data, ready for publishing in the next stage */
 getGame(){return S?JSON.parse(JSON.stringify(S.doc)):JSON.parse(localStorage.getItem(KEY)||'null')}
};
})();