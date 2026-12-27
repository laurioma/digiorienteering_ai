import * as T from 'three';

// During a run the sun and its shadow camera keep one direction, so moving by whole texels
// leaves every static shadow exactly where it was.
export const sunDirection=new T.Vector3();
const right=new T.Vector3(),up=new T.Vector3();
// Compass direction and height of the sun in degrees. North is -z.
export function aimSun(direction,height){
 const a=direction*Math.PI/180,h=height*Math.PI/180;
 sunDirection.set(Math.sin(a)*Math.cos(h),Math.sin(h),-Math.cos(a)*Math.cos(h));
 right.crossVectors(new T.Vector3(0,1,0),sunDirection).normalize();up.crossVectors(sunDirection,right);
}
aimSun(205,46);
export function snapToTexel(p,texel){
 const v=new T.Vector3(p.x,p.y,p.z);
 const a=Math.round(v.dot(right)/texel)*texel,b=Math.round(v.dot(up)/texel)*texel,c=v.dot(sunDirection);
 return v.set(0,0,0).addScaledVector(right,a).addScaledVector(up,b).addScaledVector(sunDirection,c);
}
export function shadowTracker(radius,size,step=radius*.16){
 let last;
 return p=>{
  if(last&&Math.hypot(p.x-last.x,p.z-last.z)<step&&Math.abs(p.y-last.y)<step)return null;
  last={...p};
  return snapToTexel(p,2*radius/size);
 };
}
// Fade shadows at the edge of the map and skip the lookups once they are off.
export function softShadows(chunks){
 if(chunks.shadowmap_pars_fragment.includes('sunShadow'))return;
 const mark=chunks.shadowmap_pars_fragment.lastIndexOf('#endif');
 chunks.shadowmap_pars_fragment=chunks.shadowmap_pars_fragment.slice(0,mark)+`
#if NUM_DIR_LIGHT_SHADOWS > 0
float lit(sampler2D depths,vec2 uv,float z){return step(z,unpackRGBAToDepth(textureLod(depths,uv,0.)));}
float sunShadow(sampler2D depths,vec2 size,float strength,float bias,float soft,vec4 coord){
 vec3 p=coord.xyz/coord.w;p.z+=bias;
 vec2 edge=abs(p.xy-.5)*2.;
 float weight=strength*(1.-smoothstep(.72,.98,max(edge.x,edge.y)));
 if(weight<=0.||p.z>1.)return 1.;
 vec2 q=p.xy*size-.5,f=fract(q),texel=1./size;q=(floor(q)+.5)*texel;
 float sum=0.;
 if(soft>1.5){
  for(int j=-1;j<=2;j++)for(int i=-1;i<=2;i++){
   float wx=i<0?1.-f.x:i>1?f.x:1.,wy=j<0?1.-f.y:j>1?f.y:1.;
   sum+=wx*wy*lit(depths,q+vec2(i,j)*texel,p.z);
  }
  sum/=9.;
 }else sum=mix(mix(lit(depths,q,p.z),lit(depths,q+vec2(texel.x,0.),p.z),f.x),
  mix(lit(depths,q+vec2(0.,texel.y),p.z),lit(depths,q+texel,p.z),f.x),f.y);
 return mix(1.,sum,weight);
}
#endif
`+chunks.shadowmap_pars_fragment.slice(mark);
 chunks.lights_fragment_begin=chunks.lights_fragment_begin.replace('getShadow( directionalShadowMap','sunShadow( directionalShadowMap');
}

// Shadows follow the runner in whole steps. The map is only redrawn after a step.
export function sunShadows({sun,renderer,at,level}){
 if(!level.shadow)return {enable(){},turn(){},update:()=>false};
 softShadows(T.ShaderChunk);
 const view=sun.shadow.camera;
 let follow=shadowTracker(level.radius,level.shadow);
 renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;
 sun.shadow.mapSize.set(level.shadow,level.shadow);sun.shadow.radius=level.soft;
 sun.shadow.bias=-.0006;sun.shadow.normalBias=.06;
 Object.assign(view,{left:-level.radius,right:level.radius,top:level.radius,bottom:-level.radius,near:1,far:260});
 let fade=1;
 const size=level;
 function turn(){follow=shadowTracker(size.radius,size.shadow);renderer.shadowMap.needsUpdate=true}
 function enable(on){sun.castShadow=on;renderer.shadowMap.needsUpdate=true}
 enable(true);
 // A lower quality level fades the shadows out. Returns true while that lasts.
 function update(x,z,level,seconds){
  if(!sun.castShadow)return false;
  const target=level.shadow?1:0;
  fade+=Math.max(-seconds*1.5,Math.min(seconds*1.5,target-fade));
  sun.shadow.intensity=.6*fade;
  const centre=fade>0&&follow({x,y:at(x,z),z:-z});
  if(centre){
   sun.target.position.copy(centre);sun.position.copy(centre).addScaledVector(sunDirection,130);
   sun.target.updateMatrixWorld();sun.updateMatrixWorld();renderer.shadowMap.needsUpdate=true;
  }
  return fade!==target;
 }
 return {enable,turn,update};
}
