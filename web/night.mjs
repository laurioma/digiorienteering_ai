import * as T from 'three';
import {aimSun} from './shadows.mjs';

export const lampReach=75;
// Nearest lamps with their strength. A lamp has faded out by the time it leaves the pool.
export function nearestLamps(lamps,x,z,count){
 const near=lamps.map(lamp=>({lamp,distance:Math.hypot(lamp.x-x,lamp.z-z)}))
  .filter(l=>l.distance<lampReach).sort((a,b)=>a.distance-b.distance);
 const limit=Math.min(lampReach,near[count]?.distance??lampReach);
 return near.slice(0,count).map(({lamp,distance})=>({lamp,strength:Math.max(0,Math.min(1,(limit-distance)/(limit*.25)))}));
}
export function readNight(storage){
 try{return storage().getItem('fieldwork-night')==='1'}catch{return false}
}
export function saveNight(storage,on){
 try{storage().setItem('fieldwork-night',on?'1':'0')}catch{}
}
const dark={sky:0x03060f,fog:0x070c14,density:.012,stars:1,hemisphere:[0x6d86b4,0x2b3331,.3],sun:[0x9db6e6,.16]};

export function nightRun({scene,camera,renderer,world,at,level,sky,shadows,on,daylight}){
 const mood={value:0},lamps=(world.fixtures||[]).filter(f=>f.kind==='street_lamp').map(({x,z})=>({x:x+1,y:at(x,z)+5,z}));
 // The lamp sits just above the eyes, so close objects still show some shape.
 const head=new T.SpotLight(0xfff0d8,14,110,.72,.95,.7);
 head.position.set(0,.16,.1);head.target.position.set(0,-.3,-10);camera.add(head,head.target);scene.add(camera);
 const pool=Array.from({length:Math.min(level.lamps,lamps.length)},()=>new T.PointLight(0xffc27a,0,27,1.25));
 if(pool.length)scene.add(...pool);
 let bulbs,halos;
 if(lamps.length){
  bulbs=new T.InstancedMesh(new T.BoxGeometry(.7,.19,.38),new T.MeshBasicMaterial({color:0xffe2ac}),lamps.length);
  const m=new T.Matrix4();
  lamps.forEach(({x,y,z},i)=>bulbs.setMatrixAt(i,m.makeTranslation(x,y,-z)));
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(lamps.flatMap(({x,y,z})=>[x,y-.06,-z]),3));
  halos=new T.Points(geo,new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{scale:{value:1}},
   vertexShader:`uniform float scale;varying float glow;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;
gl_PointSize=min(scale*.2,scale*2.4/max(1.,-p.z));glow=1.-smoothstep(90.,175.,length(p.xyz));if(glow<=0.)gl_Position=vec4(2.,2.,2.,1.);}`,
   fragmentShader:`varying float glow;void main(){float d=length(gl_PointCoord-.5)*2.;float a=max(0.,1.-d);
gl_FragColor=vec4(vec3(1.,.72,.38)*(a*a*.55+smoothstep(.16,.05,d)*.6)*glow,1.);}`}));
  bulbs.frustumCulled=halos.frustumCulled=false;scene.add(bulbs,halos);
 }
 function set(value){
  on=value;mood.value=on?1:0;
  const light=daylight();
  if(!on)aimSun(light.sun[2],light.sun[3]);
  sky.paint(on?dark:light);shadows.turn();shadows.enable(!on&&!light.overcast);
  head.visible=on;for(const l of pool)l.visible=on;
  if(bulbs)bulbs.visible=halos.visible=on;
 }
 function update(x,z,level){
  if(!on)return;
  const near=nearestLamps(lamps,x,z,Math.min(pool.length,level.lamps));
  pool.forEach((light,i)=>{
   const l=near[i];light.intensity=l?17*l.strength:0;
   if(l){light.position.set(l.lamp.x,l.lamp.y-.25,-l.lamp.z);light.updateMatrixWorld()}
  });
  if(halos)halos.material.uniforms.scale.value=renderer.domElement.height;
 }
 set(on);
 return {set,update,mood,get on(){return on}};
}

// Flags are unlit by day. At night their cloth answers the headlamp like reflective tape.
export function reflective(material,mood){
 material.onBeforeCompile=shader=>{
  shader.uniforms.night=mood;
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vSeen;')
   .replace('#include <fog_vertex>','#include <fog_vertex>\nvSeen=mvPosition.xyz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float night;varying vec3 vSeen;')
   .replace('#include <opaque_fragment>',`if(night>.5){
 float away=length(vSeen),beam=smoothstep(.76,.95,-vSeen.z/away);
 outgoingLight*=.06+1.7*beam/(1.+pow(away/75.,2.));
}
#include <opaque_fragment>`)
   .replace('#include <fog_fragment>',`#ifdef USE_FOG
 float haze=vFogDepth*(night>.5?.62:1.);
 gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,1.-exp(-fogDensity*fogDensity*haze*haze));
#endif`);
 };
 return material;
}
