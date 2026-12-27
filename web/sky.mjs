import * as T from 'three';
import {sunDirection} from './shadows.mjs';
import {air,moodOf} from './look.mjs';

// Sky, haze and the two outdoor lights. The dome fades into the haze at the horizon.
export function outdoors(scene,camera,level){
 const first=moodOf('summer');
 scene.fog=new T.FogExp2(first.fog,first.density);
 const ambient=new T.HemisphereLight(),sun=new T.DirectionalLight();
 sun.position.copy(sunDirection);scene.add(ambient,sun,sun.target);
 const uniforms={high:{value:new T.Color()},low:{value:new T.Color()},stars:{value:0},clouds:{value:0},bright:{value:1},
  sunWay:{value:sunDirection},sunTint:{value:new T.Color()},time:air.time};
 const dome=new T.Mesh(new T.SphereGeometry(420,24,12),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,uniforms,
  defines:{OCTAVES:level.detail+2},
  vertexShader:'varying vec3 way;void main(){way=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`uniform vec3 high,low,sunWay,sunTint;uniform float stars,clouds,bright,time;varying vec3 way;
float dots(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float soft(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(dots(i),dots(i+vec2(1.,0.)),f.x),mix(dots(i+vec2(0.,1.)),dots(i+vec2(1.,1.)),f.x),f.y);
}
float puffs(vec2 p){
 float sum=0.,size=.5;
 for(int i=0;i<OCTAVES;i++){sum+=size*soft(p);p=p*2.07+17.;size*=.5;}
 return sum/(1.-2.*size*.5);
}
void main(){
 vec3 d=normalize(way);
 vec3 c=mix(low,high,pow(clamp(d.y*1.35-.03,0.,1.),.62));
 if(clouds>0.){
  float near=max(0.,dot(d,sunWay));
  c+=sunTint*.22*bright*pow(near,9.)*smoothstep(-.02,.12,d.y+.06);
  if(d.y>.03){
   vec2 at=d.xz/(d.y+.16)*1.25+time*vec2(.0042,.0016);
   float body=puffs(at),lit=puffs(at-sunWay.xz*.22);
   float cover=smoothstep(1.-clouds,1.18-clouds,body)*smoothstep(.03,.2,d.y);
   // Clouds part around the sun, so it can always be found.
   cover*=1.-bright*smoothstep(.965,.996,near);
   vec3 cloud=mix(mix(low,high,.35)*.86,vec3(1.)*.55+sunTint*.5,clamp(.62+(body-lit)*2.6+.25*near,0.,1.));
   c=mix(c,cloud,cover*.82);
  }
  if(bright>0.){
   // A wide warm glow, a bright ring and the disc, 3.4 degrees across.
   vec3 warm=sunTint*vec3(1.,.93,.72);
   c=mix(c,warm,.42*pow(near,60.));
   c=mix(c,mix(warm,vec3(1.),.45),.8*pow(near,700.));
   c=mix(c,vec3(1.,.995,.95),smoothstep(.99945,.99963,near));
  }
 }
 if(stars>.5&&d.y>.05){
  vec3 q=d*110.,cell=floor(q);
  float r=fract(sin(dot(cell,vec3(12.98,78.23,37.72)))*43758.5);
  if(r>.991)c+=vec3(.75,.8,.9)*(r-.991)*90.*smoothstep(.34,.1,length(fract(q)-.5))*smoothstep(.05,.35,d.y);
 }
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}`}));
 dome.renderOrder=1;dome.frustumCulled=false;scene.add(dome);
 function paint(mood){
  scene.fog.color.set(mood.fog);scene.fog.density=mood.density;
  uniforms.high.value.set(mood.sky);uniforms.low.value.set(mood.fog);uniforms.stars.value=mood.stars||0;
  uniforms.clouds.value=mood.clouds||0;uniforms.bright.value=mood.overcast?0:1;uniforms.sunTint.value.set(mood.sun[0]);
  ambient.color.set(mood.hemisphere[0]);ambient.groundColor.set(mood.hemisphere[1]);ambient.intensity=mood.hemisphere[2];
  sun.color.set(mood.sun[0]);sun.intensity=mood.sun[1];
 }
 paint(first);
 return {sun,paint,update(){dome.position.copy(camera.position);dome.updateMatrixWorld()}};
}
