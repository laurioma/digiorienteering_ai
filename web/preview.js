import {compass} from './compass.js';
import {detailModels,surfaces} from './details.mjs';
import {barriers} from './barriers.mjs';
import {architecture,waterways} from './structures.mjs';
import {speedKmh,frameSteps} from './movement.mjs';
import {touchControls} from './touch.mjs';
import {track,trackPath} from './track.mjs';
import {chunkGrid,chunkGeometry,jump} from './terrain.mjs';
import * as T from 'three';
const el=id=>document.getElementById(id);
const world=JSON.parse(el('data').textContent),{width:W,height:H,controls,features,spawn,elevation:g,land}=world;
const scene=new T.Scene(), camera=new T.PerspectiveCamera(69,1,.05,480);
const renderer=new T.WebGLRenderer({antialias:true});
document.body.appendChild(renderer.domElement);
renderer.domElement.tabIndex=-1;
const sky=0xdce9dd;
scene.background=new T.Color(0xb7dbe9);
scene.fog=new T.FogExp2(sky,0.011);
scene.add(new T.HemisphereLight(0xfff9ee,0x879a73,1.8));
const sun=new T.DirectionalLight(0xffecc4,2.1);
sun.position.set(45,50,-30);scene.add(sun);
const level={reach:180};
let stale=true;
function resize(){
 renderer.setPixelRatio(Math.min(1.65,devicePixelRatio));
 renderer.setSize(innerWidth,innerHeight);
 camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();stale=true;
}
window.addEventListener('resize',resize);resize();
const clamp=T.MathUtils.clamp;
function surface(x,z){
 if(!land)return 0;
 const col=clamp(Math.floor(x/W*land.cols),0,land.cols-1);
 const row=clamp(Math.floor(z/H*land.rows),0,land.rows-1);
 return land.values[row*land.cols+col];
}
function terrainTexture(){
 // Plane UV (0,0) is southwest after the X rotation. DataTexture starts at that same corner.
 const colors=[0x899954,0xc6b663,0x759448,0x486b36,0x4596c8,0xb3996d];
 // Bake canopy shade into the ground once, keeping the per-frame cost fixed.
 const shade=new Float32Array(land.cols*land.rows).fill(1);
 for(const {x,z,crown,height} of world.trees){
  if(!crown)continue;
  const u=(x-height*.13)*land.cols/W,v=(z-height*.08)*land.rows/H;
  const r=Math.max(1,crown*.7*land.cols/W);
  for(let j=Math.max(0,Math.floor(v-r));j<=Math.min(v+r,land.rows-1);j++)
   for(let i=Math.max(0,Math.floor(u-r));i<=Math.min(u+r,land.cols-1);i++){
    const falloff=Math.max(0,1-((u-i)**2+(v-j)**2)/(r*r));
    const index=j*land.cols+i;
    shade[index]=Math.max(.58,shade[index]*(1-.29*falloff));
   }
 }
 const data=new Uint8Array(land.cols*land.rows*4);
 for(let i=0;i<land.values.length;i++){
  const c=colors[land.values[i]]??colors[0];
  data[4*i]=(c>>16)*shade[i];data[4*i+1]=(c>>8&255)*shade[i];data[4*i+2]=(c&255)*shade[i];data[4*i+3]=255;
 }
 const tex=new T.DataTexture(data,land.cols,land.rows);
 tex.colorSpace=T.SRGBColorSpace;
 tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;
 tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 tex.needsUpdate=true;
 return tex;
}
function at(x,z){
 if(!g)return 0;
 const nx=g.cols,nz=g.rows,h=g.values;
 x=clamp(x/W,0,1)*(nx-1);z=clamp(z/H,0,1)*(nz-1);
 const i=Math.min(Math.floor(x),nx-2),j=Math.min(Math.floor(z),nz-2),k=i+j*nx;
 x-=i; z-=j;
 return h[k]*(1-Math.max(x,z))+h[k+nx+1]*Math.min(x,z)+(x>z?h[k+1]*(x-z):h[k+nx]*(z-x));
}
// The terrain once took one value per vertex. Trees without surveyed size still
// depend on what follows, and their trunks are solid.
let seed=g?.cols===501&&g.rows===501?jump(9,510*510):jump(9,(g?.cols||2)*(g?.rows||2));
function rand(){seed=seed*16807%2147483647;return seed/2147483647}
const mat=new T.MeshLambertMaterial({flatShading:true});
const batches=new Map(), dummy=new T.Object3D();
function add(key,geo,x,y,z,w,h,d,c,rot=0,tilt=0){
 if(!batches.has(key)) batches.set(key,{geo,items:[]});
 dummy.position.set(x,y,-z);dummy.scale.set(w,h,d);dummy.rotation.set(0,rot,tilt,'YXZ');dummy.updateMatrix();
 batches.get(key).items.push([dummy.matrix.clone(),new T.Color(c)]);
}
const cone=new T.ConeGeometry(1,1,8),log=new T.CylinderGeometry(.7,1,1,7),rock=new T.DodecahedronGeometry(1),box=new T.BoxGeometry();
// Objects drawn only near the runner, each with a bounding sphere on the ground plane.
const cells=[];
function local(mesh){
 const {center,radius}=mesh.boundingSphere||mesh.geometry.boundingSphere;
 mesh.matrixAutoUpdate=false;cells.push({mesh,x:center.x,z:-center.z,radius});scene.add(mesh);
}
const soil=new T.MeshLambertMaterial({vertexColors:true,map:land?terrainTexture():null});
const road=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
function chunkMesh(chunk){
 const geo=chunkGeometry(g,W,H,chunk,land?0xffffff:0x899954),{array,count}=geo.attributes.position,uv=[];
 for(let i=0;i<count;i++)uv.push(array[3*i]/W,-array[3*i+2]/H);
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 return new T.Mesh(geo,soil);
}
const terrain=chunkGrid(g,W,H);
function terrainNear(x,z){
 let ahead=true;
 for(const chunk of terrain){
  const d=Math.hypot(chunk.x-x,chunk.z-z)-chunk.radius;
  // Build what is visible now, and one chunk per frame just beyond the haze.
  if(!chunk.mesh&&(d<level.reach||ahead&&d<level.reach+70)){
   if(d>=level.reach)ahead=false;
   chunk.mesh=chunkMesh(chunk);
   chunk.mesh.matrixAutoUpdate=false;scene.add(chunk.mesh);
  }
  if(chunk.mesh)chunk.mesh.visible=d<level.reach;
 }
 return !ahead;
}
const obstacles=new Map(),roads=new Map();
function obstacle(x,z,r){
 const key=Math.floor(x/12)+','+Math.floor(z/12);
 if(!obstacles.has(key))obstacles.set(key,[]);
 obstacles.get(key).push({x,z,r});
}
const crown=new T.IcosahedronGeometry(1,1);
function tree({x,z,height,crown:width,conifer}){
 const h=height||8+rand()*11,y=at(x,z),r=height?clamp(h*.009,.08,.32):.13+rand()*.16;
 obstacle(x,z,r);
 add('logs',log,x,y+h*.37-.4,z,r,h*.8,r,rand()<.26?0x998473:0x624437);
 if(width&&!conifer){
  const radius=width/2;
  const leaves=[0x658842,0x557c3b,0x74974d,0x87a850][Math.floor(rand()*4)];
  add('leaf',crown,x,y+h*.74,z,radius,h*.26,radius,leaves,rand()*3);
  add('leaf',crown,x+radius*.26,y+h*.58,z-radius*.18,radius*.7,h*.17,radius*.74,leaves,rand()*3);
  return;
 }
 const hue=rand(), leaves=hue<.3?0x244934:hue<.65?0x366540:0x476c37;
 for(let j=0;j<3;j++){
  const radius=width?width*.5*(1-.2*j):h*(.166-.028*j);
  add('needles',cone,x,y+h*((width ? .461 : .50)+j*.152),z,radius,h*.47,radius,leaves,j);
 }
}
world.trees.forEach(tree);
const wires=detailModels({world,add,box,log,crown,at,tree,obstacle,surface,rand});
if(wires.length){
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(wires,3));
 scene.add(new T.LineSegments(geo,new T.LineBasicMaterial({color:0x323736})));
}
const walls=new T.Color(0xb69274),roof=new T.Color(0x73544a);
// Buildings share one mesh for each 64 m square.
const blocks=new Map();
function block([x,z]){
 const key=Math.floor(x/64)+','+Math.floor(z/64);
 if(!blocks.has(key))blocks.set(key,{vertices:[],colors:[]});
 return blocks.get(key);
}
function mesh(vertices,colors,material){
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 geo.computeVertexNormals();geo.computeBoundingSphere();
 return new T.Mesh(geo,material);
}
// CityGML faces may be nearly vertical. Project each face onto the plane
// perpendicular to its dominant normal before triangulating its rings.
function buildingModel(faces){
 const {vertices,colors}=block(faces[0][0][0]);
 const before=vertices.length;
 for(const face of faces){
  const normal=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
  const ring=face[0];
  for(let i=1;i<ring.length;i++){
   a.fromArray(ring[i-1]);b.fromArray(ring[i]);normal.add(a.cross(b));
  }
  if(normal.lengthSq()<1e-10)continue;
  normal.normalize();
  const axis=[Math.abs(normal.x),Math.abs(normal.y),Math.abs(normal.z)];
  const drop=axis.indexOf(Math.max(...axis));
  const coords=[];
  const rings=face.map(r=>{
   const points=[];
   for(const p of r){
    const q=new T.Vector2(p[(drop+1)%3],p[(drop+2)%3]);
    if(q.equals(points.at(-1)||{})||q.equals(points[0]||{}))continue;
    points.push(q);coords.push(p);
   }
   return points;
  });
  const color=axis[2]>.45?roof:walls;
  for(const tri of T.ShapeUtils.triangulateShape(rings[0],rings.slice(1))){
   for(const index of tri){
    const [x,z,h]=coords[index];
    vertices.push(x,h,-z);colors.push(color.r,color.g,color.b);
   }
  }
 }
 return vertices.length>before;
}
const facade=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
const limits=barriers(world);
const housing=architecture({add,box,at,scene});
waterways({world,scene,at,add,rock});
for(const building of world.buildings||[]){
 const p=building.points;
 const modelled=building.faces?.length&&buildingModel(building.faces);
 housing.building(building,modelled);
 if(!modelled){
  const shape=new T.Shape(p.slice(0,-1).map(q=>new T.Vector2(q.x,q.z)));
  const levels=p.map(q=>at(q.x,q.z)),bottom=Math.min(...levels)-.2;
  const geometry=new T.ExtrudeGeometry(shape,{depth:building.height+Math.max(...levels)-bottom,bevelEnabled:false});
  geometry.rotateX(-Math.PI/2);geometry.translate(0,bottom,0);
  const {vertices,colors}=block([p[0].x,p[0].z]),points=geometry.attributes.position;
  for(const {start,count,materialIndex} of geometry.groups)for(let i=start;i<start+count;i++){
   vertices.push(points.getX(i),points.getY(i),points.getZ(i));
   const c=materialIndex?walls:roof;colors.push(c.r,c.g,c.b);
  }
  geometry.dispose();
 }
 for(let i=1;i<p.length;i++){
  const a=p[i-1],b=p[i],n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z));
  for(let j=0;j<n;j++)obstacle(a.x+(b.x-a.x)*j/n,a.z+(b.z-a.z)*j/n,.48);
 }
}
housing.flush();
for(const {vertices,colors} of blocks.values()){
 if(!vertices.length)continue;
 const part=mesh(vertices,colors,facade);
 local(part);
}
blocks.clear();
for(const {points,kind,style,height=1.5} of world.fences||[]){
 const wall=kind!=='Piirdeaed';
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z;
  const len=Math.hypot(dx,dz),n=Math.ceil(len/(wall ? .65 : 1.6));
  const angle=Math.atan2(dz,dx);
  for(let j=0;j<n;j++){
   const x=a.x+dx*j/n,z=a.z+dz*j/n,y=at(x,z);
   const u=x+dx/(2*n),v=z+dz/(2*n),h=at(u,v);
   if(limits.opening(u,v))continue;
   if(wall){
    add('wall',box,u,h+height/2-.12,v,len/n+.05,height+.24,.4,0x817f75,angle);
    add('coping',box,u,h+height,v,len/n+.05,.12,.48,0xb1aaa0,angle);
   }
   else{
    const wire=style==='chain_link'||style==='wire'||style==='metal';
    add('post',box,x,y+height/2,z,.12,height+.1,.12,wire?0x474b4d:0x514638,angle);
    for(const level of wire?[.12,.32,.52,.72,.92]:[.32,.76])
     add('rail',box,u,h+height*level,v,len/n+.06,wire?.025:.105,.06,wire?0x777e81:0x78624e,angle);
    if(style==='wood'||style==='privacy')add('panel',box,u,h+height/2,v,len/n,height*.92,.05,0x926746,angle);
   }
  }
 }
}
for(const {x,z,height,kind} of world.landmarks||[]){
 const h=height||15,y=at(x,z),mast=kind==='Sidemast',tower=kind==='Torn';
 const r=mast ? .32 : tower?1.8:1;
 add('tower',log,x,y+h/2,z,r,h,r,tower?0x93806a:mast?0xb7bdbe:0x985e48);
 if(tower)add('cap',box,x,y+h,z,4,1.4,4,0x645346);
 if(mast)for(let i=1;i<=3;i++)add('aerial',box,x,y+h-i*1.6,z,3,.18,.2,0xdedede,i);
 obstacle(x,z,r);
}
for(const f of features){
 const s=Math.floor(f.symbol/1000),p=f.points;
 if(f.kind==='point'){
  const {x,z}=p[0],y=at(x,z);
  if(s===419)tree(p[0]);
  if(s>=204&&s<=207){
   const r=f.height?clamp(f.height/1.22,.35,5):s===207?2:1.25;
   if(s===204){
    for(let i=0;i<8;i++){
     const u=x+Math.sin(i)*1.1,v=z+Math.cos(i)*1.1;
     add('rock',rock,u,at(u,v)+.15,v,.68,.45,.58,0x73746e,i);
    }
   }
   add('rock',rock,x,y+.31,z,r,r*.91,r*.9,0x777976,rand()*3);
   obstacle(x,z,r*.85);
  }
 }
 if(f.kind==='line'&&s>=504&&s<=509){
  for(let i=1;i<p.length;i++){
   const a=p[i-1],b=p[i],dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz);
   const n=Math.ceil(L/(f.surface==='steps'?.38:1.2));
   const color=new T.Color(f.bridge?0x926947:surfaces[f.surface]??0xb3996d);
   for(let j=0;j<n;j++){
    const key=Math.floor((a.x+dx*j/n)/64)+','+Math.floor((a.z+dz*j/n)/64);
    if(!roads.has(key))roads.set(key,{ribbon:[],colors:[]});
    const {ribbon,colors}=roads.get(key);
    const width=f.width?f.width/2:s<=505?1.2:.69;
    function edge(t,side){
     const x=a.x+dx*t+side*width*dz/L,z=a.z+dz*t-side*width*dx/L;
     return [x,at(x,z)+(f.bridge?.19:.045),-z];
    }
    const t0=(j===0?-.3/L:j/n),t1=j+1===n?1+.3/L:(j+1)/n;
    const left=edge(t0,-1),right=edge(t0,1),endLeft=edge(t1,-1),endRight=edge(t1,1);
    ribbon.push(...left,...right,...endLeft,...right,...endRight,...endLeft);
    for(let k=0;k<6;k++)colors.push(color.r,color.g,color.b);
    if(f.surface==='steps'||f.bridge){
     const x=a.x+dx*j/n,z=a.z+dz*j/n;
     add('tread',box,x,at(x,z)+(f.bridge?.2:.07),z,.13,.09,width*2,0x64594e,Math.atan2(dz,dx));
     if(f.bridge)for(const side of [-1,1]){
      const u=x+side*width*dz/L,v=z-side*width*dx/L;
      add('bridgePost',box,u,at(u,v)+.69,v,.12,1.1,.12,0x594637);
      const mx=u+dx/(2*n),mz=v+dz/(2*n);
      add('bridgeRail',box,mx,at(mx,mz)+1.2,mz,L/n+.03,.12,.15,0x725440,Math.atan2(dz,dx));
     }
    }
   }
  }
 }
}
for(const {ribbon,colors} of roads.values())local(mesh(ribbon,colors,road));
roads.clear();
// A surveyed trunk or boulder can occupy the precise control coordinate.
// Keep the navigation and punch coordinates intact and mount the flag beside it.
function flagSite(p,start=false){
 const nearby=[];
 for(let i=Math.floor(p.x/12)-1;i<=Math.floor(p.x/12)+1;i++)
  for(let j=Math.floor(p.z/12)-1;j<=Math.floor(p.z/12)+1;j++)
   for(const q of obstacles.get(i+','+j)||[])if(Math.hypot(p.x-q.x,p.z-q.z)<q.r+4)nearby.push(q);
 // The camera starts facing north at spawn. Keep the start post outside the camera.
 if(start){
  for(const angle of [1,-1,0,2,-2,3,-3,4,-4,5,-5,6,-6,7,-7,8]){
   const x=p.x+3*Math.sin(angle*Math.PI/8),z=p.z+3*Math.cos(angle*Math.PI/8);
   if(x<0||x>W||z<0||z>H)continue;
   if(nearby.every(q=>Math.hypot(q.x-x,q.z-z)>q.r+.65)&&
      controls.every(q=>Math.hypot(q.x-x,q.z-z)>1))return {x,z};
  }
 }
 for(const r of start?[2.6,1.8,1]:[0,1,1.8,2.6,3.2]){
  for(let i=0;i<(r?16:1);i++){
   const x=p.x+r*Math.sin(i*Math.PI/8),z=p.z-r*Math.cos(i*Math.PI/8);
   if(x<0||x>W||z<0||z>H)continue;
   if(nearby.every(q=>Math.hypot(q.x-x,q.z-z)>q.r+.65))return {x,z};
  }
 }
 return p;
}
const flags=[flagSite(spawn,true),...controls.map(p=>flagSite(p))];
for(const [number,{x,z}] of flags.entries()){
 const y=at(x,z);
 add('posts',log,x,y+1.04,z,.047,2.08,.047,0x302728);
 const plaque=document.createElement('canvas');
 plaque.width=256;plaque.height=112;
 const ink=plaque.getContext('2d');
 ink.fillStyle='#192e29';ink.fillRect(0,0,256,112);
 ink.fillStyle='#fff';ink.fillRect(6,6,244,100);
 ink.fillStyle='#192e29';ink.font='bold 80px sans-serif';ink.textAlign='center';ink.textBaseline='middle';
 ink.fillText(number===0?'START':number===flags.length-1?'FIN':String(number),128,60,225);
 const label=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(plaque)}));
 label.scale.set(.62,.27,1);label.position.set(x,y+2.31,-z);scene.add(label);
 for(let i=0;i<4;i++){
  const flag=new T.BufferGeometry();
  flag.setAttribute('position',new T.Float32BufferAttribute([-.33,0,.33,.33,.65,.33,-.33,.65,.33,-.33,0,.33,.33,0,.33,.33,.65,.33],3));
  flag.setAttribute('color',new T.Float32BufferAttribute([1,1,1,1,1,1,1,1,1,1,.095,.005,1,.095,.005,1,.095,.005],3));
  const mesh=new T.Mesh(flag,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}));
  mesh.position.set(x,y+1.43,-z);mesh.rotation.y=i*Math.PI/2;scene.add(mesh);
 }
}
if(!world.sources&&W*H<300000)for(let i=0;i<4500;i++){
 const x=rand()*W,z=rand()*H;
 if(surface(x,z)>=4)continue;
 add('grass',cone,x,at(x,z)+.02,z,.08,.08+rand()*.25,.095,rand()>.5?0x728137:0xacb466);
}
for(const {geo,items} of batches.values()){
 const squares=new Map();
 for(const entry of items){
  const m=entry[0].elements,key=Math.floor(m[12]/32)+','+Math.floor(m[14]/32);
  if(!squares.has(key))squares.set(key,[]);
  squares.get(key).push(entry);
 }
 for(const items of squares.values()){
 const mesh=new T.InstancedMesh(geo,mat,items.length);
 items.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c)});mesh.computeBoundingSphere();
 local(mesh);
 }
}
batches.clear();
// Everything except the camera stays where it is.
scene.updateMatrixWorld();scene.matrixWorldAutoUpdate=false;
const keys=new Set(),panel=el('panel'),map=el('map'),msg=el('msg'),foot=document.querySelector('footer');
let x,z,yaw,pitch,index,start,last,active=false,until=0;
const view=el('map-view'),sheet=el('sheet');
const route=track(),trace=el('track');
const navigation=compass(view);
function positionTrack(){
 if(trace.hasAttribute('hidden')||!sheet.naturalWidth)return;
 const r=sheet.getBoundingClientRect(),v=view.getBoundingClientRect();
 const fit=Math.min(r.width/sheet.naturalWidth,r.height/sheet.naturalHeight);
 const w=sheet.naturalWidth*fit,h=sheet.naturalHeight*fit;
 Object.assign(trace.style,{left:r.left-v.left+(r.width-w)/2+'px',
  top:r.top-v.top+(r.height-h)/2+'px',width:w+'px',height:h+'px'});
}
// The sheet is independent of the runner's coordinates and heading.
let zoom=1,panX=0,panY=0,pointer=null;
function positionMap(){
 if(map.hidden||!sheet.naturalWidth)return;
 const w=view.clientWidth,h=view.clientHeight;
 const fit=Math.min(w/sheet.naturalWidth,h/sheet.naturalHeight);
 const limitX=Math.max(0,(sheet.naturalWidth*fit*zoom-w)/2);
 const limitY=Math.max(0,(sheet.naturalHeight*fit*zoom-h)/2);
 panX=clamp(panX,-limitX,limitX);panY=clamp(panY,-limitY,limitY);
 sheet.style.transform='translate('+panX+'px,'+panY+'px) scale('+zoom+')';
 navigation.layout();
 positionTrack();
}
function fitMap(){
 pointer=null;zoom=1;panX=panY=0;sheet.style.transform='';navigation.layout();positionTrack();
}
function zoomMap(factor,cx=0,cy=0){
 const next=clamp(zoom*factor,1,16),ratio=next/zoom;
 panX=cx+(panX-cx)*ratio;panY=cy+(panY-cy)*ratio;
 zoom=next;positionMap();
}
const field=renderer.domElement;
let clickTimer;
function look(){
 field.focus({preventScroll:true});
 if(touch.enabled)return;
 // Fall back to ordinary mouse movement if the browser denies pointer lock.
 if(!document.pointerLockElement)field.requestPointerLock?.()?.catch(()=>{});
}
function showMap(open,setting=false){
 clearTimeout(clickTimer);clickTimer=null;pointer=null;
 touch.reset();document.body.classList.toggle('map-open',open);
 map.hidden=!open;
 navigation.mode(setting);
 if(open){
  if(document.pointerLockElement)document.exitPointerLock();
  positionMap();
 }else look();
}
function toggleMap(){showMap(map.hidden)}
function toggleBearing(){
 const enter=!navigation.setting;
 showMap(enter,enter);
}
view.addEventListener('wheel',e=>{
 e.preventDefault();
 const r=view.getBoundingClientRect();
 zoomMap(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-200,200)*.0025),
         e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
},{passive:false});
view.onpointerdown=e=>{
 if(pointer||e.button!==0)return;
 view.setPointerCapture(e.pointerId);
 pointer={id:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX-panX,y:e.clientY-panY};
};
view.onpointermove=e=>{
 if(pointer?.id!==e.pointerId)return;
 if(!pointer.moved&&Math.hypot(e.clientX-pointer.startX,e.clientY-pointer.startY)<4)return;
 pointer.moved=true;
 panX=e.clientX-pointer.x;panY=e.clientY-pointer.y;positionMap();
};
view.onpointerup=e=>{
 if(pointer?.id!==e.pointerId||pointer.moved)return;
 if(navigation.setting)navigation.pick(e);
 else if(e.pointerType!=='touch')handleClick();
};
view.onlostpointercapture=()=>pointer=null;
el('plus').onclick=()=>zoomMap(1.5);
el('minus').onclick=()=>zoomMap(1/1.5);
el('fit').onclick=fitMap;
el('close').onclick=toggleMap;
sheet.onload=positionMap;
window.addEventListener('resize',positionMap);
el('title').textContent=el('place').textContent=world.name;
document.title=world.name+' · Orienteering';
el('scale').textContent=Math.round(W)+' × '+Math.round(H)+' m';
el('contours').textContent=world.interval?world.interval+' m contours':g?'Height grid':'Flat preview';
el('intro').textContent='Start at the triangle. '+(controls.length>1?'Visit the numbered flags in order, then punch':'Punch')+' the double circle to finish. Your position stays hidden.';
function reset(){
 x=spawn.x;z=spawn.z; yaw=0;pitch=-.056;index=0;start=performance.now();last=start;until=0;
 route.reset(x,z);trace.setAttribute('hidden','');document.body.classList.remove('finished');
 clearTimeout(clickTimer);clickTimer=null;navigation.reset();keys.clear();touch.reset();msg.hidden=true;fitMap();
}
const touch=touchControls({field,pad:el('move'),knob:el('knob'),
 buttons:[[el('touch-map'),toggleMap],[el('touch-bearing'),toggleBearing],
 [el('restart'),()=>{if(active){reset();showMap(false)}}]],
 look:(dx,dy)=>{
  if(!active||!map.hidden)return;
  yaw+=dx*.004;pitch=clamp(pitch-dy*.004,-1.3,1.3);
 }});
reset();
el('start').onclick=()=>{
 reset();active=true;panel.hidden=true;foot.hidden=false;map.hidden=true;
 document.body.classList.remove('map-open');
 document.body.classList.add('running');look();
};
function distance(p){return Math.hypot(p.x-x,p.z-z)}
function inRange(){return distance(controls[index])<=5}
function clock(ms){
 const s=Math.floor(ms/1000);return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function punch(){
 if(++index===controls.length){
  route.add(x,z,true);
  clearTimeout(clickTimer);navigation.mode(false);document.exitPointerLock?.();
  active=false;touch.reset();panel.hidden=false;foot.hidden=true;map.hidden=false;msg.hidden=true;fitMap();
  document.body.classList.remove('running');document.body.classList.add('finished');
  trace.setAttribute('viewBox','0 0 '+W+' '+H);
  for(const path of trace.querySelectorAll('path'))path.setAttribute('d',trackPath(route.points,H));
  trace.removeAttribute('hidden');positionTrack();el('mapHint').textContent='Your track · Drag to pan';
  el('tag').textContent='COURSE COMPLETE';
  const elapsed=Math.max(1,Math.round(performance.now()-start));
  el('heading').textContent=el('time').textContent=clock(elapsed);
  if(parent!==window)parent.postMessage({type:'course-finished',elapsed,track:route.points},'*');
  el('intro').textContent='All '+controls.length+' flags punched. Your track is shown in blue on the map.';
  el('start').textContent='Run again →';el('next').textContent='Finished';
 }else{until=performance.now()+1200;msg.textContent='Control '+index+' punched'}
}
window.onkeydown=e=>{
 if(!active)return;
 if(e.code.startsWith('Arrow'))e.preventDefault();
 keys.add(e.code); if(e.repeat)return;
 if(e.code==='KeyM')toggleMap();
 if(e.code==='KeyB')toggleBearing();
 if(e.code==='KeyR'){reset();showMap(false)}
};
window.onkeyup=e=>keys.delete(e.code);
window.onblur=()=>{keys.clear();pointer=null;clearTimeout(clickTimer);clickTimer=null};
window.oncontextmenu=e=>{if(active)e.preventDefault()};
field.onclick=e=>{if(e.pointerType!=='touch'&&!e.sourceCapabilities?.firesTouchEvents)handleClick()};
function handleClick(){
 if(!active)return;
 if(clickTimer){toggleBearing();return}
 clickTimer=setTimeout(()=>{clickTimer=null;toggleMap()},300);
}
field.onmousemove=e=>{
 if(e.sourceCapabilities?.firesTouchEvents||!active||!map.hidden||clickTimer)return;
 yaw+=e.movementX*.004;pitch=clamp(pitch-e.movementY*.004,-1.3,1.3);
};
function advance(dt){
  const walking=touch.walking||keys.has('ShiftLeft')||keys.has('ShiftRight');
  const step=dt*speedKmh(surface(x,z),walking)/3.6;
  const forward=keys.has('KeyW')||keys.has('ArrowUp');
  const backward=keys.has('KeyS')||keys.has('ArrowDown');
  const a=forward-backward+(map.hidden?touch.forward:0);
  const b=keys.has('KeyD')-keys.has('KeyA')+(map.hidden?touch.side:0);
  yaw+=dt*1.7*(keys.has('ArrowRight')-keys.has('ArrowLeft'));
  if(a||b){
   const fromX=x,fromZ=z;
   const v=step/Math.max(1,Math.hypot(a,b));
   x+=(a*Math.sin(yaw)+b*Math.cos(yaw))*v;z+=(a*Math.cos(yaw)-b*Math.sin(yaw))*v;
   const i=Math.floor(x/12),j=Math.floor(z/12);
   for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++){
    const nearby=obstacles.get(a+','+b);
    if(nearby)for(const p of nearby){
     const d=distance(p),r=p.r+.22;
     if(d<r&&d>.001){x=p.x+(x-p.x)*r/d;z=p.z+(z-p.z)*r/d}
    }
   }
   ({x,z}=limits.slide(fromX,fromZ,clamp(x,0,W),clamp(z,0,H)));
   route.add(x,z);
  }
  if(inRange())punch();
}
function frame(t){
 requestAnimationFrame(frame);
 const steps=frameSteps((t-last)/1000);last=t;
 if(active)el('time').textContent=clock(Math.max(0,t-start));
 if(active&&!navigation.setting){
  for(const dt of steps){
   advance(dt);
   if(!active)break;
  }
  if(active)el('next').textContent=index===controls.length-1?'Finish':'Control '+(index+1);
  msg.hidden=!active||t>until;
 }
 const heading=((Math.round(yaw*180/Math.PI)%360)+360)%360;
 navigation.update(navigation.setting?0:heading);
 el('bearing').textContent=['N','NE','E','SE','S','SW','W','NW'][Math.round(heading/45)%8]+' '+String(heading).padStart(3,'0')+'°';
 camera.position.set(x,at(x,z)+1.72,-z);camera.rotation.set(pitch,-yaw,0,'YXZ');
 const pose=[x,z,yaw,pitch,innerWidth,innerHeight].join();
 if(frame.pose!==pose||stale){
  frame.pose=pose;
  camera.updateMatrixWorld();
  for(const {mesh,x:u,z:v,radius} of cells)mesh.visible=Math.hypot(u-x,v-z)<level.reach+radius;
  stale=terrainNear(x,z);
  renderer.render(scene,camera);
 }
}
requestAnimationFrame(frame);
