import * as T from 'three';
import {air} from './look.mjs';

// Snowflakes or falling leaves in a box around the camera. A particle that leaves on
// one side returns on the other, so a few hundred are enough for the whole map.
export function drift(scene,camera,renderer){
 const count=420,box=new T.Vector3(26,13,26),places=new Float32Array(count*3),kinds=new Float32Array(count);
 for(let i=0;i<count;i++){
  for(let k=0;k<3;k++)places[3*i+k]=((i*[.7548777,.5698403,.4301597][k])%1)*box.getComponent(k);
  kinds[i]=i/count;
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.BufferAttribute(places,3));geo.setAttribute('order',new T.BufferAttribute(kinds,1));
 const uniforms={time:air.time,snow:air.snow,box:{value:box},amount:{value:0},scale:{value:1},light:{value:1}};
 const points=new T.Points(geo,new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms,
  vertexShader:`uniform float time,snow,amount,scale;uniform vec3 box;attribute float order;varying float vOrder;
void main(){
 float fall=snow>.5?.9+.5*fract(order*37.):.55+.4*fract(order*37.);
 vec3 p=position+vec3(time*.5+sin(time*.9+order*90.)*.5,-time*fall,sin(time*.7+order*60.)*.6);
 p=mod(p-cameraPosition,box)-box*.5;
 vec4 view=viewMatrix*vec4(p+cameraPosition,1.);
 gl_Position=order<amount&&view.z<-.6?projectionMatrix*view:vec4(2.,2.,2.,1.);
 gl_PointSize=scale*(snow>.5?.016+.014*fract(order*53.):.05)/max(.6,-view.z);
 vOrder=order;
}`,
  fragmentShader:`uniform float snow,light,time;varying float vOrder;
void main(){
 vec2 q=gl_PointCoord-.5;
 float turn=time*2.+vOrder*70.;q=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q;
 if(snow<.5)q.y*=1.6+1.1*sin(turn*1.7);
 float a=smoothstep(.5,snow>.5?.1:.38,length(q));
 if(a<.05)discard;
 vec3 leaf=mix(vec3(.86,.6,.12),vec3(.7,.28,.08),fract(vOrder*91.));
 gl_FragColor=vec4((snow>.5?vec3(.97,.98,1.):leaf)*light,a*(snow>.5?.85:1.));
}`}));
 points.frustumCulled=false;points.renderOrder=2;scene.add(points);
 return {update(on,night){
  uniforms.amount.value=on?air.snow.value?1:air.autumn.value?.09:0:0;
  uniforms.light.value=night?.22:1;uniforms.scale.value=renderer.domElement.height;
  points.visible=uniforms.amount.value>0;
 }};
}
