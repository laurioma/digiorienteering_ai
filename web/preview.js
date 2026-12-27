import {compass} from './compass.js';
import {detailModels,surfaces} from './details.mjs';
import {barriers} from './barriers.mjs';
import {architecture,waterways} from './structures.mjs';
import {speedKmh,frameSteps,bump,bumps,leap,fly} from './movement.mjs';
import {touchControls} from './touch.mjs';
import {track,trackPath} from './track.mjs';
import {mapView} from './mapview.mjs';
import {legs,clock as precise} from './splits.mjs';
import {levels,chooseLevel,adjustLevel,frameMeter} from './quality.mjs';
import {chunkGrid,chunkGeometry,jump,noise} from './terrain.mjs';
import {groundMaterials,fromLand,grain} from './textures.mjs';
import {plants,groundCover} from './foliage.mjs';
import {outdoors} from './sky.mjs';
import {air,moodOf,seasons,seasonNow,setSeason,weathered} from './look.mjs';
import {drift} from './drift.mjs';
import {pacer,soundscape} from './sound.mjs';
import {sunShadows} from './shadows.mjs';
import {nightRun,reflective,readNight,saveNight} from './night.mjs';
import {woodland} from './woodland.mjs';
import {fallen,trunks} from './fallen.mjs';
import * as T from 'three';
const el=id=>document.getElementById(id);
const world=JSON.parse(el('data').textContent),{width:W,height:H,controls,features,spawn,elevation:g,land}=world;
world.trees=world.trees.concat(woodland(world));
const scene=new T.Scene(), camera=new T.PerspectiveCamera(69,1,.05,480);
const renderer=new T.WebGLRenderer({antialias:true});
document.body.appendChild(renderer.domElement);
renderer.domElement.tabIndex=-1;
const gl=renderer.getContext(),gpu=gl.getExtension('WEBGL_debug_renderer_info');
let level=levels[chooseLevel({gpu:String(gl.getParameter(gpu?gpu.UNMASKED_RENDERER_WEBGL:gl.RENDERER)),
 cores:navigator.hardwareConcurrency,memory:navigator.deviceMemory,
 touch:matchMedia('(pointer: coarse)').matches,shortSide:Math.min(screen.width,screen.height)})];
let stale=true;
function resize(){
 renderer.setPixelRatio(Math.min(level.ratio,devicePixelRatio));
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
const ground=world.ground?.values?.length?world.ground:land&&{...land,values:land.values.map(v=>fromLand[v]??0)};
function classAt(x,z){
 if(!ground)return -1;
 const col=clamp(Math.floor(x/W*ground.cols),0,ground.cols-1),row=clamp(Math.floor(z/H*ground.rows),0,ground.rows-1);
 return ground.values[row*ground.cols+col];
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
const mat=weathered(new T.MeshLambertMaterial({flatShading:true}),'things',.8);
const batches=new Map(), dummy=new T.Object3D();
function add(key,geo,x,y,z,w,h,d,c,rot=0,tilt=0){
 if(key==='growth'){
  dummy.position.set(x,y,-z);dummy.scale.set(w,h,d);dummy.rotation.set(0,noise(x,z)*6.3,0,'YXZ');dummy.updateMatrix();
  return flora.bush(x,z,dummy.matrix.clone(),new T.Color(c));
 }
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
const {soil,road,uniforms,shadeAt,tint}=groundMaterials(world,renderer,level);
const terrain=chunkGrid(g,W,H);
function terrainNear(x,z){
 let ahead=true;
 for(const chunk of terrain){
  const d=Math.hypot(chunk.x-x,chunk.z-z)-chunk.radius;
  // Build what is visible now, and one chunk per frame just beyond the haze.
  if(!chunk.mesh&&(d<level.reach||ahead&&d<level.reach+70)){
   if(d>=level.reach)ahead=false;
   chunk.mesh=new T.Mesh(chunkGeometry(g,W,H,chunk,tint),soil);
   chunk.mesh.receiveShadow=true;chunk.mesh.matrixAutoUpdate=false;scene.add(chunk.mesh);
  }
  if(chunk.mesh)chunk.mesh.visible=d<level.reach;
 }
 return !ahead;
}
const obstacles=new Map(),roads=new Map();
function obstacle(x,z,r,brush=0){
 const key=Math.floor(x/12)+','+Math.floor(z/12);
 if(!obstacles.has(key))obstacles.set(key,[]);
 obstacles.get(key).push({x,z,r,brush});
}
const crown=new T.IcosahedronGeometry(1,1);
const flora=plants(scene,uniforms.tileA);
const cover=groundCover(scene,uniforms.tileA,{at,classAt,shadeAt,width:W,height:H});
function tree({x,z,height,crown:width,conifer,species}){
 const h=height||8+rand()*11,y=at(x,z),r=height?clamp(h*.009,.08,.32):.13+rand()*.16;
 // Branches of low trees reach the ground.
 obstacle(x,z,r,width&&height<9?Math.min(.9,width*.38):0);
 rand();const shade=rand(),broad=width&&!conifer;
 if(broad){rand();rand()}
 flora.tree(x,y,z,h,r,width?width/2:h*.166,!broad,shade,species);
}
world.trees.forEach(tree);
const wires=detailModels({world,add,box,log,crown,rock,at,tree,obstacle,surface,rand});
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
const facade=weathered(new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),'facade',.95);
const limits=barriers(world);
const housing=architecture({add,box,at,scene});
const lying=world.rules>=3?fallen(world,{blocked:limits.blocked,at}):[],pastTrunks=trunks(lying);
const spike=new T.CylinderGeometry(.35,1,1,5);
for(const s of lying){
 const {x,z,dx,dz,length:n,r,conifer}=s,y0=at(x,z),y1=at(x+dx,z+dz),turn=Math.atan2(dz,dx);
 const bark=new T.Color(conifer?0x5d4634:0x8d877a).multiplyScalar(.8+.35*s.shade),lean=Math.atan2(y1-y0,n);
 add('fallen',log,x+dx/2,(y0+y1)/2+r*.85,z+dz/2,r,n,r,bark,turn,lean-Math.PI/2);
 // The roots came up with a plate of soil.
 add('roots',rock,x,y0+r*1.5,z,.3,r*3.1,r*3.4,0x4a3a2b,turn,.25);
 // Dead branches stand up from the upper half.
 for(let i=0;i<7;i++){
  const t=.35+.09*i,side=i%2?1:-1,h=.5+.9*noise(x+i,z,57),u=x+dx*t-dz/n*side*.16,v=z+dz*t+dx/n*side*.16;
  add('stubs',spike,u,y0+(y1-y0)*t+r*1.3+h*.4,v,.045,h,.045,bark,turn+side*.9,side*(.5+.6*noise(x,z+i,58)));
 }
}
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
 part.castShadow=part.receiveShadow=true;local(part);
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
   const kind=grain(f.surface,f.bridge);
   for(let j=0;j<n;j++){
    const key=Math.floor((a.x+dx*j/n)/64)+','+Math.floor((a.z+dz*j/n)/64);
    if(!roads.has(key))roads.set(key,{ribbon:[],colors:[],strips:[]});
    const {ribbon,colors,strips}=roads.get(key);
    const width=f.width?f.width/2:s<=505?1.2:.69;
    function edge(t,side){
     const x=a.x+dx*t+side*width*dz/L,z=a.z+dz*t-side*width*dx/L;
     return [x,at(x,z)+(f.bridge?.19:.045),-z];
    }
    const t0=(j===0?-.3/L:j/n),t1=j+1===n?1+.3/L:(j+1)/n;
    const left=edge(t0,-1),right=edge(t0,1),endLeft=edge(t1,-1),endRight=edge(t1,1);
    ribbon.push(...left,...right,...endLeft,...right,...endRight,...endLeft);
    for(let k=0;k<6;k++)colors.push(color.r,color.g,color.b);
    for(const side of [-1,1,-1,1,1,-1])strips.push(side,kind);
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
for(const {ribbon,colors,strips} of roads.values()){
 const part=mesh(ribbon,colors,road);
 part.geometry.setAttribute('strip',new T.Float32BufferAttribute(strips,2));
 part.receiveShadow=true;local(part);
}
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
// The map maker sets the season and weather. Without a season it follows the calendar.
// Speeds never change.
const season=seasons.includes(world.season)?world.season:seasonNow(new Date(),world.centre?.lat??59);
setSeason(season);
const sky=outdoors(scene,camera,level),shadows=sunShadows({sun:sky.sun,renderer,at,level});
const night=nightRun({scene,camera,renderer,world,at,level,sky,shadows,on:readNight(()=>localStorage),daylight:()=>moodOf(season,world.weather)}),flakes=drift(scene,camera,renderer);
const cloth=reflective(new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}),night.mood);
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
 const label=new T.Sprite(reflective(new T.SpriteMaterial({map:new T.CanvasTexture(plaque)}),night.mood));
 label.scale.set(.62,.27,1);label.position.set(x,y+2.31,-z);scene.add(label);
 for(let i=0;i<4;i++){
  const flag=new T.BufferGeometry();
  flag.setAttribute('position',new T.Float32BufferAttribute([-.33,0,.33,.33,.65,.33,-.33,.65,.33,-.33,0,.33,.33,0,.33,.33,.65,.33],3));
  flag.setAttribute('color',new T.Float32BufferAttribute([1,1,1,1,1,1,1,1,1,1,.095,.005,1,.095,.005,1,.095,.005],3));
  const mesh=new T.Mesh(flag,cloth);
  mesh.position.set(x,y+1.43,-z);mesh.rotation.y=i*Math.PI/2;scene.add(mesh);
 }
}
if(!world.sources&&W*H<300000)for(let i=0;i<4500;i++){
 const x=rand()*W,z=rand()*H;
 if(surface(x,z)>=4)continue;
 add('grass',cone,x,at(x,z)+.02,z,.08,.08+rand()*.25,.095,rand()>.5?0x728137:0xacb466);
}
for(const [key,{geo,items}] of batches){
 const squares=new Map(),flat=key==='glass'||key==='frames';
 for(const entry of items){
  const m=entry[0].elements,key=Math.floor(m[12]/32)+','+Math.floor(m[14]/32);
  if(!squares.has(key))squares.set(key,[]);
  squares.get(key).push(entry);
 }
 for(const items of squares.values()){
 const mesh=new T.InstancedMesh(geo,mat,items.length);
 items.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c)});mesh.computeBoundingSphere();
 mesh.castShadow=!flat;local(mesh);
 }
}
batches.clear();
flora.finish();
// Everything except the camera, its lamp and the sun stays where it is.
scene.updateMatrixWorld();scene.matrixWorldAutoUpdate=false;
const keys=new Set(),panel=el('panel'),map=el('map'),msg=el('msg'),foot=document.querySelector('footer');
let x,z,yaw,pitch,index,start,last,active=false,until=0;
// slowed: seconds left after a bump. twist: turn still to come. struck: the last tree hit.
const firm=world.rules>=2;
let slowed=0,twist=0,struck=null,brushing=false,held=null,warned=false;
// hop: the jump under way. wish: seconds for which a press still counts, so one just before
// landing or during a bump is not lost.
let hop={height:0,rise:0},wish=0;
const ask=()=>{if(active)wish=.3};
const view=el('map-view'),sheet=el('sheet');
const route=track(),trace=el('track');
const showHeading=compass();
function positionTrack(){
 if(trace.hasAttribute('hidden')||!sheet.naturalWidth)return;
 const r=sheet.getBoundingClientRect(),v=view.getBoundingClientRect();
 const fit=Math.min(r.width/sheet.naturalWidth,r.height/sheet.naturalHeight);
 const w=sheet.naturalWidth*fit,h=sheet.naturalHeight*fit;
 Object.assign(trace.style,{left:r.left-v.left+(r.width-w)/2+'px',
  top:r.top-v.top+(r.height-h)/2+'px',width:w+'px',height:h+'px'});
}
// The sheet is independent of the runner's coordinates and heading.
const sight=mapView(),fingers=new Map();
// following: keep showing the current leg, also after the next punch.
let moved=false,following=false,tap=null;
// aligned: turn the map so that up is the runner's heading. The result is north up.
let aligned=true,turned=null;
const turnNow=()=>aligned&&active?-yaw:null;
// reading: the map is open. Otherwise it stays in the corner during a run, scaled down
// by CSS as a whole, so it shows exactly the part that was open.
let reading=true;
const sizes=()=>[{width:view.clientWidth,height:view.clientHeight},{width:sheet.naturalWidth,height:sheet.naturalHeight}];
function positionMap(){
 // Narrow phones hide the map before the start. Without a size there is no position.
 if(!sheet.naturalWidth||!view.clientWidth)return;
 turned=turnNow();sight.turn(turned);
 const t=sight.settle(...sizes()),turn=turned===null?'':'rotate('+turned+'rad) ';
 const out=sight.overhang();
 view.style.overflow=out?'visible':'';view.style.clipPath=out?'inset('+-100*out+'%)':'';
 sheet.style.transform=turn+'translate('+t.x+'px,'+t.y+'px) scale('+t.zoom+')';
 positionTrack();
}
function follow(on){following=on;el('leg').setAttribute('aria-pressed',String(on))}
function fitMap(){
 fingers.clear();follow(false);sight.fit();sheet.style.transform='';positionTrack();
 if(aligned)positionMap();
}
function zoomMap(factor,cx=0,cy=0){
 follow(false);sight.scale(factor,cx,cy,...sizes());positionMap();
}
function showLeg(){
 const leg=[index?controls[index-1]:spawn,controls[index]].map(p=>({x:p.x/W,y:1-p.z/H}));
 follow(true);sight.show(leg,140/Math.max(W,H),...sizes());positionMap();
}
const field=renderer.domElement;
function look(){
 field.focus({preventScroll:true});
 if(touch.enabled)return;
 // Fall back to ordinary mouse movement if the browser denies pointer lock.
 if(!document.pointerLockElement)field.requestPointerLock?.()?.catch(()=>{});
}
function showMap(open){
 fingers.clear();tap=null;
 touch.reset();document.body.classList.toggle('map-open',open);
 reading=open;
 el('mapHint').textContent=touch.enabled?'Pinch or double-tap to zoom':'Drag to pan · Scroll to zoom · L for this leg';
 if(open){
  if(document.pointerLockElement)document.exitPointerLock();
  if(following)showLeg();else positionMap();
 }else look();
}
function toggleMap(){showMap(!reading)}
const sound=soundscape(),paced=pacer();
let audible=true;
function setAudible(on){
 audible=on;sound.set(on&&active);
 el('mute').textContent=on?'🔊':'🔇';el('mute').setAttribute('aria-label',on?'Turn sound off':'Turn sound on');
}
// Fingers are handled by touchControls.
map.onclick=e=>{if(active&&!reading&&e.target===map&&e.pointerType!=='touch'&&!e.sourceCapabilities?.firesTouchEvents)toggleMap()};
// A page that embeds the game remembers the choice, because a sandboxed frame has no
// storage.
function option(name,on,apply){
 const given=document.body.dataset[name];
 try{on=(given||localStorage.getItem('fieldwork-'+name)||(on?'1':'0'))==='1'}catch{on=given?given==='1':on}
 function set(value){el(name).checked=value;apply(value)}
 set(on);
 el(name).onchange=e=>{
  const on=e.target.checked;set(on);
  try{localStorage.setItem('fieldwork-'+name,on?'1':'0')}catch{}
  if(parent!==window)parent.postMessage({type:'course-option',name,on},'*');
 };
}
option('sound',true,setAudible);
el('mute').onclick=()=>{el('sound').checked=!el('sound').checked;el('sound').onchange({target:el('sound')});if(!touch.enabled&&!reading)look()};
document.addEventListener('visibilitychange',()=>sound.set(audible&&active&&!document.hidden));
option('aligned',true,on=>{aligned=on;document.body.classList.toggle('aligned',on);if(active)following?showLeg():positionMap()});
view.addEventListener('wheel',e=>{
 e.preventDefault();
 zoomMap(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-200,200)*.0025),
         ...offset(e.clientX,e.clientY));
},{passive:false});
// Offset from the middle of the map window, where zooming is anchored.
function offset(x,y){
 const r=view.getBoundingClientRect();
 return [x-r.left-r.width/2,y-r.top-r.height/2];
}
function pair(){
 const [a,b]=fingers.values();
 return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,apart:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
view.onpointerdown=e=>{
 if(e.button!==0||fingers.size===2)return;
 view.setPointerCapture(e.pointerId);
 moved=fingers.size>0;
 fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY});
};
view.onpointermove=e=>{
 const finger=fingers.get(e.pointerId);
 if(!finger)return;
 if(!moved&&Math.hypot(e.clientX-finger.startX,e.clientY-finger.startY)<4)return;
 const before=fingers.size===2?pair():{...finger};
 moved=true;finger.x=e.clientX;finger.y=e.clientY;
 const after=fingers.size===2?pair():finger;
 sight.pan(after.x-before.x,after.y-before.y,...sizes());
 zoomMap(fingers.size===2?after.apart/before.apart:1,...offset(after.x,after.y));
};
view.onpointerup=e=>{
 if(!fingers.delete(e.pointerId)||moved)return;
 if(e.pointerType!=='touch')handleClick();
 else if(tap&&e.timeStamp-tap.time<320&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)<30){
  tap=null;
  if(sight.zoom>=5)fitMap();else zoomMap(2.2,...offset(e.clientX,e.clientY));
 }else tap={time:e.timeStamp,x:e.clientX,y:e.clientY};
};
view.onpointercancel=view.onlostpointercapture=e=>fingers.delete(e.pointerId);
el('plus').onclick=()=>zoomMap(1.5);
el('minus').onclick=()=>zoomMap(1/1.5);
el('fit').onclick=fitMap;
el('leg').onclick=()=>following?fitMap():showLeg();
el('close').onclick=toggleMap;
// The map window takes the shape of the sheet, so no empty bars remain beside it.
function shapeMap(){
 if(!sheet.naturalWidth)return;
 map.style.setProperty('--ratio',sheet.naturalWidth/sheet.naturalHeight);positionMap();
}
sheet.onload=shapeMap;shapeMap();
window.addEventListener('resize',positionMap);
el('title').textContent=el('place').textContent=world.name;
document.title=world.name+' · Orienteering';
el('scale').textContent=Math.round(W)+' × '+Math.round(H)+' m';
el('contours').textContent=world.interval?world.interval+' m contours':g?'Height grid':'Flat preview';
el('intro').textContent='Start at the triangle. '+(controls.length>1?'Visit the numbered flags in order, then punch':'Punch')+' the double circle to finish. Your position stays hidden.'+(world.rules>=2?' Trees turn you when you bump into them, so check the compass.':'')+(lying.length?' Fallen trees are not on the map. Jump over them or go round.':'');
function reset(){
 x=spawn.x;z=spawn.z; yaw=0;slowed=twist=0;struck=held=null;brushing=warned=false;hop={height:0,rise:0};wish=0;pitch=-.056;index=0;start=performance.now();last=start;until=0;
 route.reset(x,z);trace.setAttribute('hidden','');el('legs').hidden=true;document.body.classList.remove('finished');
 keys.clear();touch.reset();msg.hidden=true;fitMap();
}
const touch=touchControls({field,also:[[map,()=>{if(active&&!reading)toggleMap()}]],pad:el('move'),knob:el('knob'),
 look:(dx,dy)=>{
  if(!active||reading)return;
  yaw+=dx*.004;pitch=clamp(pitch-dy*.004,-1.3,1.3);
 }});
el('jump').onpointerdown=e=>{e.preventDefault();ask()};
// Nobody keeps running behind the request to turn the phone.
matchMedia('(orientation:portrait)').addEventListener('change',()=>touch.reset());
reset();
el('start').onclick=()=>{
 reset();active=true;panel.hidden=true;foot.hidden=false;reading=false;
 document.body.classList.remove('map-open');
 document.body.classList.add('running');look();sound.set(audible);
 if(parent!==window)parent.postMessage({type:'course-started',night:night.on},'*');
};
function distance(p){return Math.hypot(p.x-x,p.z-z)}
function inRange(){return distance(controls[index])<=5}
function clock(ms){
 const s=Math.floor(ms/1000);return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function ran(){return Math.max(1,Math.round(performance.now()-start))}
function punch(){
 if(++index===controls.length){
  route.add(x,z,ran(),true);
  document.exitPointerLock?.();
  active=false;touch.reset();sound.punch(true);setTimeout(()=>{if(!active)sound.set(false)},1500);panel.hidden=false;foot.hidden=true;reading=true;msg.hidden=true;fitMap();
  document.body.classList.remove('running');document.body.classList.add('finished');
  trace.setAttribute('viewBox','0 0 '+W+' '+H);
  for(const path of trace.querySelectorAll('path'))path.setAttribute('d',trackPath(route.points,H));
  trace.removeAttribute('hidden');positionTrack();el('mapHint').textContent='Your track · Drag to pan';
  el('tag').textContent='COURSE COMPLETE';
  const elapsed=ran(),metres=Math.round(route.distance);
  route.finish(elapsed);
  el('heading').textContent=el('time').textContent=clock(elapsed);
  if(parent!==window)parent.postMessage({type:'course-finished',elapsed,night:night.on,device:touch.enabled?'phone':'computer',
   splits:route.splits,distance:metres,track:route.points},'*');
  el('intro').textContent='All '+controls.length+' flags punched in '+metres+' m. Your track is shown in red on the map.';
  el('legs').replaceChildren(...legs(route.splits).map((ms,i,all)=>{
   const leg=document.createElement('span'),name=document.createElement('b');
   name.textContent=i===all.length-1?'Finish':i+1;leg.append(name,' '+precise(ms));return leg;
  }));el('legs').hidden=false;
  el('start').textContent='Run again →';el('next').textContent='Finished';
 }else{sound.punch(false);route.split(ran());until=performance.now()+1200;msg.textContent='Control '+index+' punched';
  if(following)showLeg()}
}
window.onkeydown=e=>{
 if(!active)return;
 if(e.code.startsWith('Arrow'))e.preventDefault();
 // With the map open, Space still presses a button that has the focus.
 const space=e.code==='Space'&&!(reading&&e.target.matches?.('button,input'));
 if(space)e.preventDefault();
 keys.add(e.code); if(e.repeat)return;
 if(space)ask();
 if(e.code==='KeyM')toggleMap();
 if(e.code==='KeyN')el('mute').click();
 if(reading){
  if(e.key==='+'||e.key==='=')zoomMap(1.5);
  if(e.key==='-')zoomMap(1/1.5);
  if(e.key==='0')fitMap();
  if(e.code==='KeyL')el('leg').click();
 }
};
window.onkeyup=e=>keys.delete(e.code);
window.onblur=()=>{keys.clear();fingers.clear()};
window.oncontextmenu=e=>{if(active)e.preventDefault()};
// While the mouse is captured, Chromium also sends a click for the right button.
field.onclick=e=>{if(e.button===0&&e.pointerType!=='touch'&&!e.sourceCapabilities?.firesTouchEvents)handleClick()};
function handleClick(){if(active)toggleMap()}
field.onmousemove=e=>{
 if(e.sourceCapabilities?.firesTouchEvents||!active||reading)return;
 yaw+=e.movementX*.004;pitch=clamp(pitch-e.movementY*.004,-1.3,1.3);
};
function showNext(){
 const last=controls.length-1;
 el('next').textContent=index===last?'Finish':'Control '+(index+1)+' of '+last;
}
showNext();
function advance(dt){
  const step=dt*speedKmh(surface(x,z))/3.6*(slowed>0?bumps.speed:brushing?bumps.brush:1);
  brushing=false;
  slowed-=dt;
  if(wish>0){
   if(!hop.height&&slowed<=0){hop={height:0,rise:leap.speed};wish=0}else wish-=dt;
  }
  if(hop.rise||hop.height){
   hop=fly(hop,dt);
   if(!hop.height){slowed=leap.landing;sound.step(surface(x,z)===4?4:Math.max(0,classAt(x,z)),air.snow.value)}
  }
  if(twist){const turn=Math.abs(twist)<1e-4?twist:twist*Math.min(1,dt*6);yaw+=turn;twist-=turn}
  const forward=keys.has('KeyW')||keys.has('ArrowUp');
  const backward=keys.has('KeyS')||keys.has('ArrowDown');
  const a=forward-backward+(reading?0:touch.forward);
  const b=keys.has('KeyD')-keys.has('KeyA')+(reading?0:touch.side);
  yaw+=dt*1.7*(keys.has('ArrowRight')-keys.has('ArrowLeft'));
  if(a||b){
   const fromX=x,fromZ=z;
   const v=step/Math.max(1,Math.hypot(a,b)),pace=Math.hypot(a,b),ahead=a>0;
   const mx=(a*Math.sin(yaw)+b*Math.cos(yaw))/pace,mz=(a*Math.cos(yaw)-b*Math.sin(yaw))/pace;
   x+=(a*Math.sin(yaw)+b*Math.cos(yaw))*v;z+=(a*Math.cos(yaw)-b*Math.sin(yaw))*v;
   const i=Math.floor(x/12),j=Math.floor(z/12);
   for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++){
    const nearby=obstacles.get(a+','+b);
    if(nearby)for(const p of nearby){
     const big=firm&&p.r>=bumps.from,d=distance(p),r=p.r+.22+(big?bumps.extra:0);
     if(firm&&d<p.brush+.2)brushing=true;
     if(d<r&&d>.001){
      const hit=firm&&struck!==p&&bump(p.x-x,p.z-z,mx,mz,big);
      if(hit){struck=p;if(ahead)twist+=hit.turn;if(big){slowed=hit.seconds;sound.bump()}}
      x=p.x+(x-p.x)*r/d;z=p.z+(z-p.z)*r/d}
    }
   }
   if(hop.height>=leap.clear)held=null;
   else if(lying.length){
    const way=pastTrunks(fromX,fromZ,x,z,Math.abs(b)>.3);
    x=way.x;z=way.z;
    if(way.stopped&&way.stopped!==held){
     sound.bump();
     if(!warned){warned=true;until=performance.now()+2200;msg.textContent='A fallen tree. '+(touch.enabled?'Tap Jump':'Press Space to jump')+' or go round it.'}
    }
    held=way.stopped;
   }
   ({x,z}=limits.slide(fromX,fromZ,clamp(x,0,W),clamp(z,0,H)));
   route.add(x,z,ran());
   if(!hop.height&&paced(Math.hypot(x-fromX,z-fromZ),speedKmh(surface(x,z))))sound.step(surface(x,z)===4?4:Math.max(0,classAt(x,z)),air.snow.value);
  }
  if(inRange())punch();
}
const meter=frameMeter();
// The runner sees one change at most. Shadows fade out and materials stay compiled.
function setLevel(name){
 if(name===level.name)return;
 level=levels[name];uniforms.detail.value=level.detail;resize();
}
function setLight(value){
 night.set(value==='night');saveNight(()=>localStorage,night.on);frame.compiled=false;stale=true;
}
for(const input of document.querySelectorAll('[name=daylight]')){
 input.checked=input.value===(night.on?'night':'day');
 input.onchange=()=>setLight(input.value);
}
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
function frame(t){
 requestAnimationFrame(frame);
 const elapsed=t-last,steps=frameSteps(elapsed/1000),followed=frame.drawn;last=t;frame.drawn=false;
 if(active)el('time').textContent=clock(Math.max(0,t-start));
 if(active){
  for(const dt of steps){
   advance(dt);
   if(!active)break;
  }
  if(active)showNext();
  msg.hidden=!active||t>until;
 }
 const heading=((Math.round(yaw*180/Math.PI)%360)+360)%360;
 showHeading(heading);
 if(turnNow()!==turned)positionMap();
 camera.position.set(x,at(x,z)+1.72+hop.height,-z);camera.rotation.set(pitch,-yaw,0,'YXZ');
 const pose=[x,z,hop.height,yaw,pitch,innerWidth,innerHeight].join();
 // Wind and snowfall go on while the runner stands still, at half the frame rate.
 const lively=active&&!reading&&level.wind&&!calm;
 if(frame.pose!==pose||stale||lively&&t-frame.at>30){
  frame.at=t;air.time.value=t/1000;air.wind.value=lively?1:0;
  const times=active&&!reading&&followed?meter.add(elapsed):null;
  if(times)setLevel(adjustLevel(level.name,times));
  frame.pose=pose;frame.drawn=true;
  camera.updateMatrixWorld();
  for(const {mesh,x:u,z:v,radius} of cells)mesh.visible=Math.hypot(u-x,v-z)<level.reach+radius;
  const building=terrainNear(x,z);
  flora.update(x,z,level);cover.update(x,z,level);
  sound.update(t,{night:night.on,winter:air.snow.value>0});
  sky.update();night.update(x,z,level);flakes.update(!calm,night.on);
  stale=shadows.update(x,z,level,Math.min(.1,elapsed/1000))||building;
  // Start every shader at once, so the driver can build them side by side.
  if(!frame.compiled){frame.compiled=true;renderer.compile(scene,camera)}
  renderer.render(scene,camera);
 }
}
requestAnimationFrame(frame);
if(parent!==window){
 document.body.classList.add('embedded');
 el('exit').onclick=()=>parent.postMessage({type:'course-exit'},'*');
 parent.postMessage({type:'course-ready'},'*');
}
