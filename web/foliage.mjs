import * as T from 'three';
import {noise} from './terrain.mjs';
import {air,weathered} from './look.mjs';

// Tree shapes use unit height and unit crown radius with the trunk base at zero.
function shape(){
 const position=[],normal=[],color=[];
 const a=new T.Vector3(),b=new T.Vector3(),n=new T.Vector3();
 function face(points,tones,centre,round=0){
  n.crossVectors(a.subVectors(points[1],points[0]),b.subVectors(points[2],points[0])).normalize();
  points.forEach((p,i)=>{
   position.push(p.x,p.y,p.z);color.push(tones[i],tones[i],tones[i]);
   if(round)a.subVectors(p,centre).normalize().lerp(n,1-round).normalize();else a.copy(n);
   normal.push(a.x,a.y,a.z);
  });
 }
 function finish(){
  const geo=new T.BufferGeometry();
  for(const [name,list] of Object.entries({position,normal,color}))geo.setAttribute(name,new T.Float32BufferAttribute(list,3));
  return geo;
 }
 return {face,finish};
}
const vec=(x,y,z)=>new T.Vector3(x,y,z);
// Drooping tiers with uneven tips. Points and gaps make the outline read as branches.
function spruce(tiers,sides,low,ragged){
 const {face,finish}=shape(),centre=vec(0,.4,0);
 for(let k=0;k<tiers;k++){
  const t=k/tiers,base=low+(1-low)*t*.94,top=Math.min(1,base+(1-low)/tiers*1.95+.03),radius=(1-t)**.85*(1-.06*(k%2))+.04;
  const ring=[];
  for(let i=0;i<sides;i++){
   const angle=(i+k*.37)*Math.PI*2/sides,vary=noise(i,k,3),tip=i%2===0||!ragged;
   const r=radius*(tip?.88+.18*vary:.62+.1*vary);
   ring.push(vec(Math.cos(angle)*r,base+(tip?-.018:.022)*(1+vary),Math.sin(angle)*r));
  }
  const apex=vec(0,top,0);
  for(let i=0;i<sides;i++)face([apex,ring[(i+1)%sides],ring[i]],[.66+.2*t,1.02,.98].map(v=>v*(.86+.2*t)),centre,.35);
 }
 return finish();
}
function blobs(list,detail){
 const {face,finish}=shape();
 for(const [x,y,z,rx,ry,rz,jitter=.2] of list){
  const geo=detail<0?new T.OctahedronGeometry(1):new T.IcosahedronGeometry(1,detail),p=geo.attributes.position,centre=vec(x,y-ry*.35,z);
  for(let i=0;i<p.count;i+=3){
   const points=[0,1,2].map(j=>{
    const q=vec(p.getX(i+j),p.getY(i+j),p.getZ(i+j));
    q.multiplyScalar(1-jitter/2+jitter*noise(q.x*3+x*9,q.y*3+q.z*17+y*5));
    return vec(x+q.x*rx,y+q.y*ry,z+q.z*rz);
   });
   face(points,points.map(q=>.74+.3*Math.max(0,Math.min(1,(q.y-y)/ry*.5+.5))),centre,detail<0?.3:.6);
  }
 }
 return finish();
}
const pines=[[0,.9,0,.62,.095,.6],[.42,.8,.12,.58,.07,.5],[-.36,.77,.3,.6,.075,.52],[-.08,.7,-.46,.6,.065,.5],[.3,.65,-.18,.48,.05,.44],[-.42,.62,-.1,.42,.045,.4],[.18,.84,-.3,.5,.07,.5]];
const flat=[[0,.86,0,.68,.13,.66],[.36,.75,.2,.62,.085,.55],[-.34,.72,-.2,.64,.085,.58],[-.1,.65,.3,.5,.05,.48]];
const oak=[[0,.76,0,.8,.24,.8],[.46,.62,-.2,.56,.17,.58],[-.42,.62,.26,.6,.18,.58],[-.1,.57,-.44,.54,.14,.5],[.16,.6,.48,.52,.15,.48]];
const birch=[[0,.82,0,.52,.18,.52],[.24,.64,.1,.6,.17,.55],[-.26,.58,-.1,.6,.17,.58],[.04,.48,-.24,.56,.12,.52],[-.02,.46,.3,.5,.11,.46]];
const slim=[[0,.86,0,.5,.13,.5],[.12,.72,.08,.74,.13,.7],[-.14,.6,-.1,.82,.12,.8],[.1,.49,.12,.66,.1,.7]];
const lime=[[0,.7,0,.9,.3,.9],[.14,.88,-.08,.52,.13,.52],[-.2,.5,.16,.74,.14,.74],[.36,.54,-.26,.58,.15,.56]];
export const kinds={
 spruce:()=>[spruce(8,16,.17,true),spruce(5,8,.18,false),spruce(3,5,.18,false)],
 fir:()=>[spruce(6,14,.22,true),spruce(4,7,.22,false),spruce(2,5,.22,false)],
 pine:()=>[blobs(pines,1),blobs(pines.slice(0,5),0),blobs([[0,.86,0,.75,.13,.72],[0,.71,0,.92,.09,.88]],-1)],
 flat:()=>[blobs(flat,1),blobs(flat,0),blobs([[0,.8,0,.9,.17,.88]],0)],
 oak:()=>[blobs(oak,1),blobs(oak.slice(0,4),0),blobs([[0,.7,0,1,.3,1]],0)],
 birch:()=>[blobs(birch,1),blobs(birch.slice(0,4),0),blobs([[0,.78,0,.6,.22,.6],[0,.56,0,.78,.2,.78]],-1)],
 aspen:()=>[blobs(birch,1),blobs(birch.slice(0,4),0),blobs([[0,.78,0,.6,.22,.6],[0,.56,0,.78,.2,.78]],-1)],
 alder:()=>[blobs(slim,1),blobs(slim.slice(0,3),0),blobs([[0,.72,0,.85,.27,.85]],0)],
 lime:()=>[blobs(lime,1),blobs(lime.slice(0,3),0),blobs([[0,.7,0,.98,.3,.98]],0)]
};
// Choose by place so the same tree looks the same after every restart.
const known={MA:['pine','flat'],KU:['spruce','fir'],KS:['birch'],HB:['aspen'],LM:['alder'],LV:['alder'],TA:['oak'],SA:['lime'],PN:['lime'],VA:['lime']};
export function treeKind(x,z,height,conifer,species){
 const v=noise(x,z,1),kind=known[species];
 if(kind)return kind[Math.floor(noise(x,z,2)*kind.length)];
 if(conifer){
  if(v<(height>9?.58:.2))return noise(x,z,2)<.62?'pine':'flat';
  return noise(x,z,2)<.55?'spruce':'fir';
 }
 return v<.34?'birch':v<.7?'oak':'lime';
}
export function trunk(sides,pine){
 const geo=new T.CylinderGeometry(.7,1,1,sides,pine?4:1,true),p=geo.attributes.position,colors=[];
 for(let i=0;i<p.count;i++){
  const t=Math.max(0,Math.min(1,(p.getY(i)+.1)/.35));
  if(pine)colors.push(.5+.42*t,.42+.14*t,.35-.03*t);else colors.push(1,1,1);
 }
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 return geo;
}
// Bushes are open sprays of leaves, so they never pass for smooth grey boulders.
function spray(stems,rings){
 const {face,finish}=shape(),centre=vec(0,-1.6,0);
 for(let i=0;i<stems;i++){
  const a=i*2.4,lean=.25+.75*((i%rings)+noise(i,4)*.6)/rings,h=(1.15-.55*lean)*(.8+.4*noise(i,5)),w=.1+.08*noise(i,6);
  const x=Math.cos(a),z=Math.sin(a),foot=vec(x*lean*.25,-.5,z*lean*.25),tip=vec(x*lean*1.15,h,z*lean*1.15);
  const mid=foot.clone().lerp(tip,.62),left=vec(mid.x-z*w,mid.y+.1,mid.z+x*w),right=vec(mid.x+z*w,mid.y+.1,mid.z-x*w);
  face([foot,right,left],[.5,.85,.8],centre,.7);face([left,right,tip],[.8,.85,1.15],centre,.7);
 }
 return finish();
}
const bush=()=>[spray(34,5),spray(11,3)];
function tuft(){
 const {face,finish}=shape();
 for(let i=0;i<9;i++){
  const a=i*2.4,r=noise(i,1),h=.45+.55*noise(i,2),x=Math.cos(a)*r*.7,z=Math.sin(a)*r*.7,b=a+noise(i,3)*2,w=.055;
  face([vec(x-Math.sin(b)*w,0,z+Math.cos(b)*w),vec(x+Math.sin(b)*w,0,z-Math.cos(b)*w),vec(x+Math.cos(b)*h*.4,h,z+Math.sin(b)*h*.4)],[.8,.8,1.2],vec(0,-9,0),1);
 }
 return finish();
}
// How far the wind moves each kind of plant, by its height above the ground. The trunk
// uses the same rule as the crown, so they stay together.
const sway={leaf:['transformed.y','span.y*.012*lift*lift'],needle:['transformed.y','span.y*.009*lift*lift'],bark:['transformed.y*.8+.37','span.y*.013*lift*lift'],
 bush:['max(0.,transformed.y+.5)','span.y*.05*lift'],grass:['transformed.y','span.y*.4*lift']};
// Colours of autumn and winter, applied after the usual colour. Bare crowns keep their
// size, so nobody sees further in winter.
const turning={
 leaf:`if(autumn>0.||snow>0.){
 float tone=clamp(max(vColor.g,vColor.r)*2.1,.45,1.3)*(.5+.85*leaves);
 vec3 fall=mix(mix(vec3(.74,.45,.06),vec3(.66,.24,.03),smoothstep(.4,.7,vTurn)),vec3(.42,.1,.04),smoothstep(.82,.94,vTurn));
 diffuseColor.rgb=mix(diffuseColor.rgb,fall*tone,autumn*smoothstep(.05,.2,vTurn));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.23,.21)*tone,snow);
}`,
 bush:'diffuseColor.rgb=mix(mix(diffuseColor.rgb,vec3(.4,.23,.07)*(.45+leaves),autumn*.75*vTurn),vec3(.25,.2,.17)*(.45+leaves),snow*.8);',
 grass:'diffuseColor.rgb=mix(mix(diffuseColor.rgb,vec3(.5,.38,.17),autumn*.6),vec3(.66,.64,.56),snow*.8);'
};
// Leaves break up near the camera. The pattern fades into plain colour with distance.
export function foliageMaterial(tile,kind){
 const reach={value:180},leafy=kind!=='bark'&&kind!=='grass',tree=kind==='leaf'||kind==='needle',material=new T.MeshLambertMaterial({vertexColors:true,side:kind==='bark'?T.FrontSide:T.DoubleSide,shadowSide:T.DoubleSide});
 material.userData.reach=reach;
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,air,{reach,tile});
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nuniform float reach,time,wind;varying vec2 vLeaf;varying float vAway,vTurn;')
   .replace('#include <begin_vertex>',`#include <begin_vertex>
vec3 rooted=(modelMatrix*instanceMatrix[3]).xyz;
vAway=distance(rooted.xz,cameraPosition.xz);
transformed*=1.-smoothstep(reach*.82,reach,vAway);
vTurn=fract(sin(dot(floor(rooted.xz*2.),vec2(12.9898,78.233)))*43758.5453);
if(wind>0.){
 vec3 span=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
 float lift=${sway[kind][0]},gust=wind*(.6+.4*sin(time*.31+rooted.x*.021-rooted.z*.017));
 transformed.xz+=gust*${sway[kind][1]}*vec2(sin(time*1.3+rooted.x*.17+rooted.z*.11),.6*cos(time*1.07+rooted.z*.19))/span.xz;
}
vec4 leafed=instanceMatrix*vec4(transformed,1.);
vLeaf=${leafy?'vec2(leafed.x+leafed.z*.61,leafed.y*.9-leafed.z*.43)*.42':'vec2((leafed.x+leafed.z)*1.4,leafed.y*.22)'};`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D tile;uniform float snow,autumn;varying vec2 vLeaf;varying float vAway,vTurn;')
   .replace('#include <map_fragment>',leafy?`
float leaves=texture2D(tile,vLeaf).b;
${tree?`float thin=${kind==='leaf'?'snow':'0.'};if(leaves<mix(.36,.56,thin)*(1.-smoothstep(8.,mix(38.,90.,thin),vAway)))discard;`:''}
diffuseColor.rgb*=.55+.9*leaves;`:'diffuseColor.rgb*=.6+.8*texture2D(tile,vLeaf).a;')
   .replace('#include <color_fragment>','#include <color_fragment>\n'+(turning[kind]||''));
  // Both sides of a blade take the light of the ground they stand on.
  if(kind==='grass'||kind==='bush')shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
 };
 return weathered(material,'foliage-'+kind,{leaf:.5,needle:.85,bark:0,bush:.75,grass:.5}[kind]);
}

// One instanced mesh for each shape and distance level. Only plants near the runner
// are copied in, so the draw count stays fixed however dense the forest is.
export function scatter(scene,size=32){
 const shapes=new Map(),cells=new Map();
 let last,limit;
 function kind(name,geometries,material,limits,shadow=false){
  shapes.set(name,{geometries,material,limits,shadow,pools:[]});
 }
 function add(name,x,z,matrix,color){
  const key=Math.floor(x/size)+','+Math.floor(z/size);
  if(!cells.has(key))cells.set(key,{x:(Math.floor(x/size)+.5)*size,z:(Math.floor(z/size)+.5)*size,items:[]});
  cells.get(key).items.push([shapes.get(name),x,z,matrix,color]);
 }
 // Pack the objects into flat arrays before the first frame.
 function finish(){
  for(const cell of cells.values()){
   const {items}=cell,n=items.length;
   cell.shapes=items.map(i=>i[0]);cell.places=new Float32Array(2*n);cell.matrices=new Float32Array(16*n);cell.colors=new Float32Array(3*n);
   items.forEach(([,x,z,m,c],i)=>{
    cell.places[2*i]=x;cell.places[2*i+1]=z;m.toArray(cell.matrices,16*i);c.toArray(cell.colors,3*i);
   });
   delete cell.items;
  }
 }
 function pool(shape,lod,capacity=128){
  const mesh=new T.InstancedMesh(shape.geometries[lod],shape.material,capacity);
  mesh.setColorAt(0,new T.Color());
  mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;
  mesh.castShadow=shape.shadow&&lod<2;mesh.count=0;
  scene.add(mesh);
  return mesh;
 }
 function put(shape,lod,matrices,colors,i){
  let mesh=shape.pools[lod]??=pool(shape,lod);
  const n=mesh.count,capacity=mesh.instanceMatrix.count;
  if(n===capacity){
   const next=pool(shape,lod,capacity*2);
   next.instanceMatrix.array.set(mesh.instanceMatrix.array);next.instanceColor.array.set(mesh.instanceColor.array);
   next.count=n;scene.remove(mesh);mesh.dispose();mesh=shape.pools[lod]=next;
  }
  const a=mesh.instanceMatrix.array,b=mesh.instanceColor.array;
  for(let k=0;k<16;k++)a[16*n+k]=matrices[16*i+k];
  for(let k=0;k<3;k++)b[3*n+k]=colors[3*i+k];
  mesh.count=n+1;
 }
 function update(x,z,level){
  if(last&&limit===level&&Math.hypot(x-last.x,z-last.z)<3)return;
  last={x,z};limit=level;let reach=0;
  for(const shape of shapes.values()){
   shape.at=shape.limits(level).map(v=>v*v);
   for(const mesh of shape.pools)if(mesh)mesh.count=0;
   const far=Math.sqrt(shape.at.at(-1));
   shape.material.userData.reach.value=far;reach=Math.max(reach,far);
  }
  const u=Math.floor(x/size),v=Math.floor(z/size),r=Math.ceil(reach/size);
  for(let i=u-r;i<=u+r;i++)for(let j=v-r;j<=v+r;j++){
   const cell=cells.get(i+','+j);
   if(!cell)continue;
   const {shapes:list,places,matrices,colors}=cell;
   for(let k=0;k<list.length;k++){
    const d=(places[2*k]-x)**2+(places[2*k+1]-z)**2,at=list[k].at;
    let lod=0;while(lod<at.length&&d>=at[lod])lod++;
    if(lod<at.length)put(list[k],lod,matrices,colors,k);
   }
  }
  for(const shape of shapes.values())for(const mesh of shape.pools){
   if(!mesh)continue;
   mesh.visible=mesh.count>0;
   for(const [attribute,width] of [[mesh.instanceMatrix,16],[mesh.instanceColor,3]]){
    attribute.clearUpdateRanges();attribute.addUpdateRange(0,mesh.count*width);attribute.needsUpdate=true;
   }
  }
 }
 return {kind,add,finish,update};
}

export function plants(scene,tile){
 const place=scatter(scene),leaf=foliageMaterial(tile,'leaf'),needle=foliageMaterial(tile,'needle'),bark=foliageMaterial(tile,'bark'),low=foliageMaterial(tile,'bush');
 const trees=l=>[...l.near,l.reach];
 for(const [name,make] of Object.entries(kinds))place.kind(name,make(),['spruce','fir','pine','flat'].includes(name)?needle:leaf,trees,true);
 place.kind('trunk',[trunk(8),trunk(5),trunk(3)],bark,trees,true);
 place.kind('pineTrunk',[trunk(8,true),trunk(5,true),trunk(3,true)],bark,trees,true);
 place.kind('bush',bush(),low,l=>[l.shrubs*.45,l.shrubs]);
 const turn=new T.Euler(),spin=new T.Quaternion(),origin=new T.Vector3(),grow=new T.Vector3(),matrix=new T.Matrix4(),local=new T.Matrix4();
 const palette={spruce:[0x2b4f38,0x365c3c,0x2f5540],fir:[0x3b6640,0x49703f,0x3f6a4a],pine:[0x4d7549,0x5b7f4d,0x476f50],flat:[0x4f7547,0x5f8250,0x557a55],
  oak:[0x638240,0x587a3b,0x6f8e46],birch:[0x7fa04f,0x8cab58,0x749648],lime:[0x5b8041,0x6a8f45,0x527a40],
  aspen:[0x71985c,0x7da566,0x688f58],alder:[0x3f6b3a,0x4a7741,0x3a6338]};
 const barks={birch:0xd9d6c8,oak:0x6b5644,lime:0x71604e,spruce:0x6a5240,fir:0x73604f,aspen:0x9a9c86,alder:0x574a3f};
 // The base and radius match the collision circle. Lean stays under two degrees.
 function tree(x,y,z,height,radius,crown,conifer,shade,species){
  const kind=treeKind(x,z,height,conifer,species),pine=kind==='pine'||kind==='flat';
  turn.set((noise(x,z,4)-.5)*.06,noise(x,z,5)*Math.PI*2,(noise(x,z,6)-.5)*.06);
  spin.setFromEuler(turn);origin.set(x,y,-z);
  matrix.compose(origin,spin,grow.set(crown,height,crown));
  const tint=new T.Color(palette[kind][Math.floor(shade*3)%3]).multiplyScalar(.9+.22*noise(x,z,7));
  tint.r*=.94+.14*noise(x,z,8);
  place.add(kind,x,z,matrix.clone(),tint);
  matrix.compose(origin,spin,grow.set(1,1,1)).multiply(local.makeScale(radius,height*.8,radius).setPosition(0,height*.37-.4,0));
  place.add(pine?'pineTrunk':'trunk',x,z,matrix.clone(),new T.Color(pine?0xffffff:barks[kind]).multiplyScalar(.85+.3*noise(x,z,9)));
 }
 return {tree,bush:(x,z,matrix,color)=>place.add('bush',x,z,matrix,color),finish:place.finish,update:place.update};
}

// Low growth close to the runner only. Each square is generated once and cached.
export function groundCover(scene,tile,{at,classAt,shadeAt,width,height}){
 const size=6,cache=new Map(),material=foliageMaterial(tile,'grass'),capacity=6500;
 const mesh=new T.InstancedMesh(tuft(),material,capacity);
 mesh.setColorAt(0,new T.Color());mesh.count=0;mesh.visible=mesh.frustumCulled=mesh.matrixAutoUpdate=false;scene.add(mesh);
 // Amount, height and colours for each ground class that grows something.
 const growth={0:[26,.15,0x7c8f45,0xb1ab62],1:[70,.21,0x97a54c,0xd2cb78],2:[64,.34,0x64873e,0x97b058],8:[22,.1,0x8b9a50,0xb5b468],9:[68,.42,0x8a8c42,0xb9a95c]};
 const item=new T.Object3D(),a=new T.Color(),b=new T.Color();
 item.rotation.order='YXZ';
 function square(i,j){
  const key=i+','+j;
  if(cache.has(key))return cache.get(key);
  const matrices=[],colors=[];
  for(let k=0;k<70;k++){
   const x=(i+noise(i*3+k,j,21))*size,z=(j+noise(i,j*3+k,22))*size;
   if(x<0||z<0||x>width||z>height)continue;
   const g=growth[classAt(x,z)];
   if(!g||k>=g[0])continue;
   const s=noise(x,z,23),h=g[1]*(.55+.8*s);
   item.position.set(x,at(x,z)-.015,-z);item.rotation.set(0,s*50,0);item.scale.set(h*1.25,h,h*1.25);item.updateMatrix();
   matrices.push(...item.matrix.elements);
   a.set(g[2]).lerp(b.set(g[3]),noise(x,z,24)).multiplyScalar(shadeAt(x,z));colors.push(a.r,a.g,a.b);
  }
  const made={matrices:Float32Array.from(matrices),colors:Float32Array.from(colors)};
  if(cache.size>900)cache.delete(cache.keys().next().value);
  cache.set(key,made);
  return made;
 }
 let last,limit;
 function update(x,z,level){
  if(last&&limit===level&&Math.hypot(x-last.x,z-last.z)<1.5)return;
  last={x,z};limit=level;let n=0;const r=level.tufts;
  if(r){
   material.userData.reach.value=r;
   const u=Math.floor(x/size),v=Math.floor(z/size),k=Math.ceil(r/size);
   for(let i=u-k;i<=u+k;i++)for(let j=v-k;j<=v+k;j++){
    if(Math.hypot((i+.5)*size-x,(j+.5)*size-z)>r+size*.7)continue;
    const {matrices,colors}=square(i,j),count=Math.min(colors.length/3,capacity-n);
    mesh.instanceMatrix.array.set(matrices.subarray(0,count*16),n*16);mesh.instanceColor.array.set(colors.subarray(0,count*3),n*3);n+=count;
   }
  }
  mesh.count=n;mesh.visible=n>0;
  for(const [attribute,width] of [[mesh.instanceMatrix,16],[mesh.instanceColor,3]]){
   attribute.clearUpdateRanges();attribute.addUpdateRange(0,n*width);attribute.needsUpdate=true;
  }
 }
 return {update};
}
