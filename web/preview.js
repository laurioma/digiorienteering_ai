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
function resize(){
 renderer.setPixelRatio(Math.min(1.65,devicePixelRatio));
 renderer.setSize(innerWidth,innerHeight);
 camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
}
window.addEventListener('resize',resize);resize();
const clamp=T.MathUtils.clamp;
const movement=[1,1,.78,.48,.35,1];
function surface(x,z){
 if(!land)return 0;
 const col=clamp(Math.floor(x/W*land.cols),0,land.cols-1);
 const row=clamp(Math.floor(z/H*land.rows),0,land.rows-1);
 return land.values[row*land.cols+col];
}
function terrainTexture(){
 // Plane UV (0,0) is southwest after the X rotation. DataTexture starts at that same corner.
 const colors=[0x899954,0xc6b663,0x759448,0x486b36,0x4596c8,0xb3996d];
 const data=new Uint8Array(land.cols*land.rows*4);
 for(let i=0;i<land.values.length;i++){
  const c=colors[land.values[i]]??colors[0];
  data[4*i]=c>>16;data[4*i+1]=c>>8;data[4*i+2]=c;data[4*i+3]=255;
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
let seed=9;
function rand(){seed=seed*16807%2147483647;return seed/2147483647}
const mat=new T.MeshLambertMaterial({flatShading:true});
const batches=new Map(), dummy=new T.Object3D();
function add(key,geo,x,y,z,w,h,d,c,rot=0){
 if(!batches.has(key)) batches.set(key,{geo,items:[]});
 dummy.position.set(x,y,-z);dummy.scale.set(w,h,d);dummy.rotation.set(0,rot,0);dummy.updateMatrix();
 batches.get(key).items.push([dummy.matrix.clone(),new T.Color(c)]);
}
const cone=new T.ConeGeometry(1,1,8),log=new T.CylinderGeometry(.7,1,1,7),rock=new T.DodecahedronGeometry(1),box=new T.BoxGeometry();
const ground=new T.PlaneGeometry(W,H,(g?.cols||2)-1,(g?.rows||2)-1);
ground.rotateX(-Math.PI/2);ground.translate(W/2,0,-H/2);
const pos=ground.attributes.position,colors=[];
for(let i=0;i<pos.count;i++){
 const x=pos.getX(i),z=-pos.getZ(i); pos.setY(i,at(x,z));
 colors.push(...new T.Color(land?0xffffff:0x899954).multiplyScalar(.84+.08*Math.sin(x/6)+.21*rand()).toArray());
}
ground.setAttribute('color',new T.Float32BufferAttribute(colors,3));
ground.computeVertexNormals();
scene.add(new T.Mesh(ground,new T.MeshLambertMaterial({vertexColors:true,map:land?terrainTexture():null})));
const obstacles=new Map(),ribbon=[];
function obstacle(x,z,r){
 const key=Math.floor(x/12)+','+Math.floor(z/12);
 if(!obstacles.has(key))obstacles.set(key,[]);
 obstacles.get(key).push({x,z,r});
}
function tree({x,z}){
 let h=8+rand()*11, y=at(x,z),r=.13+rand()*.16;
 obstacle(x,z,r);
 add('logs',log,x,y+h*.37-.4,z,r,h*.8,r,rand()<.26?0x998473:0x624437);
 const hue=rand(), leaves=hue<.3?0x244934:hue<.65?0x366540:0x476c37;
 for(let j=0;j<3;j++){
  const radius=h*(.166-.028*j);
  add('needles',cone,x,y+h*(.50+j*.152),z,radius,h*.47,radius,leaves,j);
 }
}
world.trees.forEach(tree);
for(const f of features){
 const s=Math.floor(f.symbol/1000),p=f.points;
 if(f.kind==='point'){
  const {x,z}=p[0],y=at(x,z);
  if(s===419)tree(p[0]);
  if(s>=204&&s<=207){
   const r=s===207?2:1.25;
   add('rock',rock,x,y+.31,z,r,r*.91,r*.9,0x777976,rand()*3);
   obstacle(x,z,r*.85);
  }
 }
 if(f.kind==='line'&&s>=504&&s<=509){
  for(let i=1;i<p.length;i++){
   const a=p[i-1],b=p[i],dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz),n=g?Math.ceil(L/1.2):Number(L>0);
   for(let j=0;j<n;j++){
    const width=s<=505?1.2:.69;
    function edge(t,side){
     const x=a.x+dx*t+side*width*dz/L,z=a.z+dz*t-side*width*dx/L;
     return [x,at(x,z)+.045,-z];
    }
    const t0=(j===0?-.3/L:j/n),t1=j+1===n?1+.3/L:(j+1)/n;
    const left=edge(t0,-1),right=edge(t0,1),endLeft=edge(t1,-1),endRight=edge(t1,1);
    ribbon.push(...left,...right,...endLeft,...right,...endRight,...endLeft);
   }
  }
 }
}
const trail=new T.BufferGeometry();
trail.setAttribute('position',new T.Float32BufferAttribute(ribbon,3));
trail.computeVertexNormals();
scene.add(new T.Mesh(trail,new T.MeshLambertMaterial({color:0xb3996d,side:T.DoubleSide})));
for(const {x,z} of controls){
 const y=at(x,z);
 add('posts',log,x,y+1,z,.047,2,.047,0x302728);
 for(let i=0;i<4;i++){
  const flag=new T.BufferGeometry();
  flag.setAttribute('position',new T.Float32BufferAttribute([-.33,0,.33,.33,.65,.33,-.33,.65,.33,-.33,0,.33,.33,0,.33,.33,.65,.33],3));
  flag.setAttribute('color',new T.Float32BufferAttribute([1,1,1,1,1,1,1,1,1,1,.095,.005,1,.095,.005,1,.095,.005],3));
  const mesh=new T.Mesh(flag,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}));
  mesh.position.set(x,y+1.43,-z);mesh.rotation.y=i*Math.PI/2;scene.add(mesh);
 }
}
if(W*H<300000)for(let i=0;i<4500;i++){
 const x=rand()*W,z=rand()*H;
 if(surface(x,z)>=4)continue;
 add('grass',cone,x,at(x,z)+.02,z,.08,.08+rand()*.25,.095,rand()>.5?0x728137:0xacb466);
}
for(const {geo,items} of batches.values()){
 const cells=new Map();
 for(const entry of items){
  const m=entry[0].elements,key=Math.floor(m[12]/32)+','+Math.floor(m[14]/32);
  if(!cells.has(key))cells.set(key,[]);
  cells.get(key).push(entry);
 }
 for(const items of cells.values()){
 const mesh=new T.InstancedMesh(geo,mat,items.length);
 items.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c)});mesh.computeBoundingSphere();
 mesh.userData.cell=true;
 scene.add(mesh);
 }
}
batches.clear();
const keys=new Set(),panel=el('panel'),map=el('map'),msg=el('msg'),foot=document.querySelector('footer');
let x,z,yaw,pitch,index,start,last,active=false,drag=false,until=0;
const view=el('map-view'),sheet=el('sheet');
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
}
function fitMap(){
 pointer=null;zoom=1;panX=panY=0;sheet.style.transform='';
}
function zoomMap(factor,cx=0,cy=0){
 const next=clamp(zoom*factor,1,16),ratio=next/zoom;
 panX=cx+(panX-cx)*ratio;panY=cy+(panY-cy)*ratio;
 zoom=next;positionMap();
}
function toggleMap(){
 pointer=null;drag=false;map.hidden=!map.hidden;
 positionMap();renderer.domElement.focus({preventScroll:true});
}
view.addEventListener('wheel',e=>{
 e.preventDefault();
 const r=view.getBoundingClientRect();
 zoomMap(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-200,200)*.0025),
         e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
},{passive:false});
view.onpointerdown=e=>{
 if(pointer)return;
 view.setPointerCapture(e.pointerId);
 pointer={id:e.pointerId,x:e.clientX-panX,y:e.clientY-panY};
};
view.onpointermove=e=>{
 if(pointer?.id!==e.pointerId)return;
 panX=e.clientX-pointer.x;panY=e.clientY-pointer.y;positionMap();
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
 keys.clear();msg.hidden=true;fitMap();
}
reset();
el('start').onclick=()=>{
 reset();active=true;panel.hidden=true;foot.hidden=false;map.hidden=true;
 document.body.classList.add('running');renderer.domElement.focus({preventScroll:true});
};
function distance(p){return Math.hypot(p.x-x,p.z-z)}
function clock(ms){
 const s=Math.floor(ms/1000);return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function punch(){
 if(distance(controls[index])>5){until=performance.now()+1400;msg.textContent='Move within 5 m of the next flag';return}
 if(++index===controls.length){
  active=false;panel.hidden=false;foot.hidden=true;map.hidden=false;msg.hidden=true;fitMap();
  document.body.classList.remove('running');el('tag').textContent='COURSE COMPLETE';
  el('heading').textContent=el('time').textContent=clock(performance.now()-start);
  el('intro').textContent='All '+controls.length+' flags punched. Try a different route to improve your time.';
  el('start').textContent='Run again →';el('next').textContent='Finished';
 }else{until=performance.now()+1200;msg.textContent='Control '+index+' punched'}
}
window.onkeydown=e=>{
 if(!active)return;
 keys.add(e.code); if(e.repeat)return;
 if(e.code==='KeyF')punch();
 if(e.code==='KeyM')toggleMap();
 if(e.code==='KeyR')reset();
};
window.onkeyup=e=>keys.delete(e.code);
window.onblur=()=>{keys.clear();drag=false;pointer=null};
renderer.domElement.onpointerdown=e=>{drag=true;e.target.setPointerCapture(e.pointerId)};
window.onpointerup=()=>drag=false;
window.onpointermove=e=>{if(active&&drag){yaw+=e.movementX*.004;pitch=clamp(pitch-e.movementY*.004,-1.3,1.3)}};
function frame(t){
 requestAnimationFrame(frame);
 const dt=clamp((t-last)/1000,0,.05);last=t;
 if(active){
  const step=dt*(keys.has('ShiftLeft')||keys.has('ShiftRight')?7:3.7)*(movement[surface(x,z)]??1);
  const a=keys.has('KeyW')-keys.has('KeyS'),b=keys.has('KeyD')-keys.has('KeyA');
  yaw+=dt*1.7*(keys.has('ArrowRight')-keys.has('ArrowLeft'));
  if(a||b){
   const v=step/Math.hypot(a,b);
   x+=(a*Math.sin(yaw)+b*Math.cos(yaw))*v;z+=(a*Math.cos(yaw)-b*Math.sin(yaw))*v;
   const i=Math.floor(x/12),j=Math.floor(z/12);
   for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++){
    const nearby=obstacles.get(a+','+b);
    if(nearby)for(const p of nearby){
     const d=distance(p),r=p.r+.22;
     if(d<r&&d>.001){x=p.x+(x-p.x)*r/d;z=p.z+(z-p.z)*r/d}
    }
   }
   x=clamp(x,0,W);z=clamp(z,0,H);
  }
  el('time').textContent=clock(Math.max(0,t-start));
  el('next').textContent=index===controls.length-1?'Finish':'Control '+(index+1);
  if(t>until){
   msg.hidden=distance(controls[index])>5;
   msg.textContent='F · Punch '+el('next').textContent.toLowerCase();
  }else msg.hidden=false;
 }
 const heading=((Math.round(yaw*180/Math.PI)%360)+360)%360;
 el('bearing').textContent=['N','NE','E','SE','S','SW','W','NW'][Math.round(heading/45)%8]+' '+String(heading).padStart(3,'0')+'°';
 camera.position.set(x,at(x,z)+1.72,-z);camera.rotation.set(pitch,-yaw,0,'YXZ');
 const pose=[x,z,yaw,pitch,innerWidth,innerHeight].join();
 if(frame.pose!==pose){
  frame.pose=pose;
  for(const obj of scene.children)if(obj.userData.cell){
   obj.visible=camera.position.distanceTo(obj.boundingSphere.center)<140+obj.boundingSphere.radius;
  }
  renderer.render(scene,camera);
 }
}
requestAnimationFrame(frame);
