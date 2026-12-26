import * as T from 'three';
import {sunDirection} from './shadows.mjs';

export const day={sky:0x86b9dc,fog:0xdce9dd,density:.011,hemisphere:[0xfff9ee,0x879a73,1.8],sun:[0xffecc4,2.1]};
// Sky, haze and the two outdoor lights. The dome fades into the haze at the horizon.
export function outdoors(scene,camera){
 scene.fog=new T.FogExp2(day.fog,day.density);
 const ambient=new T.HemisphereLight(),sun=new T.DirectionalLight();
 sun.position.copy(sunDirection);scene.add(ambient,sun,sun.target);
 const uniforms={high:{value:new T.Color()},low:{value:new T.Color()},stars:{value:0}};
 const dome=new T.Mesh(new T.SphereGeometry(420,24,12),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,uniforms,
  vertexShader:'varying vec3 way;void main(){way=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`uniform vec3 high,low;uniform float stars;varying vec3 way;
void main(){
 vec3 d=normalize(way);
 vec3 c=mix(low,high,pow(clamp(d.y*1.35-.03,0.,1.),.62));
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
  ambient.color.set(mood.hemisphere[0]);ambient.groundColor.set(mood.hemisphere[1]);ambient.intensity=mood.hemisphere[2];
  sun.color.set(mood.sun[0]);sun.intensity=mood.sun[1];
 }
 paint(day);
 return {sun,paint,update(){dome.position.copy(camera.position);dome.updateMatrixWorld()}};
}
