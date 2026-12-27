import {air,weathered} from './look.mjs';
import * as T from 'three';

// Architectural detail is illustrative. Surveyed building surfaces remain intact.
export function architecture({add,box,at,scene}){
 const roofs=[];
 function windows(a,b,base,top,door){
  const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
  if(length<3||length>180||top-base<2.1)return;
  const angle=Math.atan2(dz,dx),cols=Math.min(32,Math.floor(length/2.7));
  const rows=Math.min(10,Math.max(1,Math.floor((top-base)/3)));
  for(let col=0;col<cols;col++){
   const t=(col+.5)/cols,x=a.x+dx*t,z=a.z+dz*t;
   const floor=Math.max(base,at(x,z));
   for(let row=0;row<rows;row++){
    const entry=door&&row===0&&col===Math.floor(cols/2);
    const y=entry?floor+1.02:base+1.48+row*3;
    if(y<floor+.9||y+(entry?1.02:.68)>top)continue;
    add('frames',box,x,y,z,1.29,entry?2.08:1.28,.14,0xe6d7bd,angle);
    add('glass',box,x,y,z,1.1,entry?2:1.09,.18,entry?0x604332:0x435769,angle);
   }
  }
 }
 function building(f,modelled){
  const p=f.points;
  if(modelled){
   for(const [ring] of f.faces){
    const heights=ring.map(q=>q[2]),top=Math.max(...heights),base=Math.min(...heights);
    if(top-base<2.3)continue;
    const floor=ring.filter(q=>q[2]<base+.2);
    if(floor.length<2||!ring.every(q=>q[2]<base+.2||q[2]>top-.2))continue;
    const [a,b]=floor;
    if(Math.hypot(a[0]-b[0],a[1]-b[1])<3)continue;
    windows({x:a[0],z:a[1]},{x:b[0],z:b[1]},base,top,false);
   }
   return;
  }
  const base=Math.max(...p.map(q=>at(q.x,q.z))),top=base+f.height;
  if(!['garage','shed','roof','carport'].includes(f.kind)){
   for(let i=1;i<p.length;i++)windows(p[i-1],p[i],base,top,i===1);
  }
  if(p.length!==5||f.height>13||f.roof==='flat')return;
  const [a,b,c,d]=p;
  const len=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  const mid=(a,b)=>({x:(a.x+b.x)/2,z:(a.z+b.z)/2});
  const span=Math.min(len(a,b),len(b,c));
  if(span<2||span>22||len(mid(a,c),mid(b,d))>.5)return;
  const rise=Math.min(3,span*.3);
  const peak=(p,q)=>({...mid(p,q),h:rise});
  const [u,v,w,t]=len(a,b)<len(b,c)?[a,b,c,d]:[b,c,d,a];
  const l=peak(u,v),r=peak(w,t);
  for(const q of [u,v,l,w,t,r,v,w,r,r,l,v,t,u,l,l,r,t])
   roofs.push(q.x,top+(q.h||0),-q.z);
 }
 function flush(){
  if(!roofs.length)return;
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(roofs,3));
  geo.computeVertexNormals();
  scene.add(new T.Mesh(geo,weathered(new T.MeshLambertMaterial({color:0x914e39,side:T.DoubleSide}),'roof',.96)));
 }
 return {building,flush};
}

export function waterways({world,scene,at,add,rock}){
 const vertices=[];
 function strip(a,b,c,d){vertices.push(...a,...b,...c,...b,...d,...c)}
 const {land,width,height}=world;
 if(land?.deep?.length){
  const dx=width/land.cols,dz=height/land.rows;
  const pt=(x,z)=>[x,at(x,z)+.065,-z];
  for(const k of land.deep){
   const x=(k%land.cols)*dx,z=Math.floor(k/land.cols)*dz;
   strip(pt(x,z),pt(x+dx,z),pt(x,z+dz),pt(x+dx,z+dz));
  }
 }
 for(const f of world.details||[]){
  if(f.kind!=='water'&&f.kind!=='cliff')continue;
  for(let i=1;i<f.points.length;i++){
   const a=f.points[i-1],b=f.points[i],dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz);
   const count=Math.ceil(L/.9);
   for(let j=0;j<count;j++){
    const x=a.x+dx*j/count,z=a.z+dz*j/count;
    if(f.kind==='cliff'){
     const variation=Math.sin(x*13+z*7);
     const h=f.height*(1+.12*variation);
     add('cliffs',rock,x,at(x,z)+h*.38,z,1.05,h*.66,.58+variation*.14,variation>0?0x787970:0x696b64,Math.atan2(dz,dx),variation*.1);
    }else if(!f.deep){
     // Level across a ditch cut into the terrain, draped where the ground falls away.
     // Stay below path surfaces, which lie 4.5 cm above the ground.
     const bank=(step,side)=>{
      const p=x+step*dx/count,q=z+step*dz/count;
      const u=p+side*f.width*.5*dz/L,v=q-side*f.width*.5*dx/L;
      return [u,Math.min(at(p,q)+.04,at(u,v)+.03),-v];
     };
     // The middle row keeps the strip above a rounded bed.
     strip(bank(0,-1),bank(0,0),bank(1,-1),bank(1,0));
     strip(bank(0,0),bank(0,1),bank(1,0),bank(1,1));
    }
   }
  }
 }
 if(!vertices.length)return;
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 geo.computeVertexNormals();
 const water=new T.MeshPhongMaterial({color:0x2f7488,specular:0xbfe9ee,shininess:60,side:T.DoubleSide});
 water.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,air);
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vWater;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\nvWater=position.xz;');
  // Small waves tilt the surface. It mirrors the haze at flat angles and freezes in winter.
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vWater;uniform float time,snow;')
   .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
vec2 w=vWater;
vec2 slope=vec2(cos(w.x*2.3+w.y*.7+time*1.5)+.7*cos(w.x*5.1-w.y*3.3-time*2.3),cos(w.y*2.9-w.x*.9-time*1.2)+.7*cos(w.y*4.7+w.x*3.9+time*2.));
normal=normalize(normal+(viewMatrix*vec4(slope.x,0.,slope.y,0.)).xyz*.085*(1.-snow)*(1.-smoothstep(20.,90.,length(vViewPosition))));
float flat_=1.-abs(dot(normalize(vViewPosition),normal));
#ifdef USE_FOG
diffuseColor.rgb=mix(diffuseColor.rgb,fogColor*.8,.62*flat_*flat_*flat_);
#endif
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.66,.74)*(.9+.14*sin(w.x*1.7)*sin(w.y*2.1)),snow*.8);`);
 };
 scene.add(new T.Mesh(geo,water));
}
