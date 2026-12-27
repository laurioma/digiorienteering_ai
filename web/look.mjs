// Season, light and wind. They change how the world looks, never how fast anyone runs.
// Shaders share these values, so a change needs no new materials.
export const air={time:{value:0},wind:{value:0},snow:{value:0},autumn:{value:0}};
export const seasons=['summer','autumn','winter'];
export function seasonNow(date,lat){
 if(Math.abs(lat)<35)return 'summer';
 const month=(date.getMonth()+(lat<0?6:0))%12;
 return month<3||month===11?'winter':month>=9?'autumn':'summer';
}
export function setSeason(name){
 air.snow.value=name==='winter'?1:0;air.autumn.value=name==='autumn'?1:0;
}
// Colours of the sky, haze and light. sun: colour, strength, direction and height in
// degrees. The haze is equally dense in all of them, so everyone sees equally far.
const summer={sky:0x79b0dc,fog:0xdce9dd,density:.011,hemisphere:[0xfff9ee,0x879a73,1.7],sun:[0xffefcf,2.3,205,46],clouds:.5};
const moods={
 summer:{day:summer,evening:{sky:0x6d8dc4,fog:0xf0cfa6,density:.011,hemisphere:[0xffe3c6,0x86805f,1.4],sun:[0xffae5e,2.5,285,12],clouds:.55}},
 autumn:{day:{sky:0x86aed0,fog:0xe5e1d2,density:.011,hemisphere:[0xfff3df,0x957a54,1.65],sun:[0xffdba6,2.3,200,27],clouds:.62},
  evening:{sky:0x6f86b6,fog:0xf1c49a,density:.011,hemisphere:[0xffdcbc,0x8d7050,1.35],sun:[0xff9d52,2.4,250,10],clouds:.62}},
 winter:{day:{sky:0x92b7d8,fog:0xe3e9ee,density:.011,hemisphere:[0xf3f6ff,0xbcc8d4,1.6],sun:[0xffeed6,1.7,192,17],clouds:.58},
  evening:{sky:0x7c8fc0,fog:0xeccbc2,density:.011,hemisphere:[0xf4dfe4,0xa9b0c6,1.35],sun:[0xffa678,1.8,222,9],clouds:.5}}
};
export const moodOf=(season,light)=>(moods[season]||moods.summer)[light==='evening'?'evening':'day'];

// Settled snow on everything that faces up. cap is the most it can cover.
export function weathered(material,name,cap){
 const before=material.onBeforeCompile;
 material.onBeforeCompile=(shader,renderer)=>{
  before?.call(material,shader,renderer);
  shader.uniforms.snow=air.snow;
  if(!shader.fragmentShader.includes('uniform float snow'))shader.fragmentShader='uniform float snow;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
if(snow>0.){
 float faced=dot(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.86,.93),snow*${cap.toFixed(2)}*smoothstep(.2,.75,faced));
}`);
 };
 material.customProgramCacheKey=()=>'weathered-'+name;
 return material;
}
