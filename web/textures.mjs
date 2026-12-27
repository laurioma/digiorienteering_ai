import {air,weathered} from './look.mjs';
import * as T from 'three';
import {noise} from './terrain.mjs';

// Ground classes: forest, grass, rough, sand, water, paved, gravel, dirt, yard.
// Eight dry classes fill two RGBA textures. Water is the remainder.
// Wet ground (9) is half rough grass and half water, which the shader gathers in pools.
const slot=[0,1,2,3,-1,4,5,6,7,2];
export const fromLand=[0,1,2,2,4,7];
// Dark, light and blotch colour of every dry class.
const tones=[
 [0x5f7037,0xb9bc70,0x928552],[0x7d8740,0xe0d583,0xa3ab56],[0x4f7031,0xa3bb60,0x7f8d45],[0xb9a06c,0xe6d5a2,0xc9b27c],
 [0x5b5e60,0x85888a,0x6b6e6e],[0x7f786b,0xc4bba7,0x9b917d],[0x7c5e3f,0xb79468,0x937650],[0x748147,0xb9b777,0x9b9068]];

// Blur one cell so class edges stay soft at every map size.
export function weights({cols,rows,values}){
 const a=new Uint8Array(cols*rows*4),b=new Uint8Array(cols*rows*4);
 for(let j=0,k=0;j<rows;j++)for(let i=0;i<cols;i++,k++){
  const s=slot[values[k]]??0;
  if(s<0)continue;
  const data=s<4?a:b,c=s&3,part=values[k]===9?8:16;
  for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
   const x=Math.max(0,Math.min(cols-1,i+u)),y=Math.max(0,Math.min(rows-1,j+v));
   const q=(y*cols+x)*4+c;
   data[q]=Math.min(255,data[q]+(u?1:2)*(v?1:2)*part);
  }
 }
 return [a,b];
}

// Seeded, wrapping detail. Each channel is the brightness of one ground class.
export function tiles(size,seed=71){
 const random=()=>{seed=seed*16807%2147483647;return seed/2147483647};
 const wrap=size-1,unit=size/512,n=size*size;
 function field(freq,octaves){
  const out=new Float32Array(n);
  for(let o=0,gain=.5;o<octaves;o++,gain*=.55,freq*=2){
   const grid=Float32Array.from({length:freq*freq},random),step=freq/size;
   for(let y=0;y<size;y++){
    const v=y*step,j=Math.floor(v),fy=(v-j)*(v-j)*(3-2*(v-j)),r0=j%freq*freq,r1=(j+1)%freq*freq;
    for(let x=0;x<size;x++){
     const u=x*step,i=Math.floor(u),fx=(u-i)*(u-i)*(3-2*(u-i)),i0=i%freq,i1=(i+1)%freq;
     const p=grid[r0+i0]+(grid[r0+i1]-grid[r0+i0])*fx,q=grid[r1+i0]+(grid[r1+i1]-grid[r1+i0])*fx;
     out[y*size+x]+=gain*(p+(q-p)*fy-.5);
    }
   }
  }
  return out;
 }
 function strokes(f,count,length,strength,spread=Math.PI){
  for(let k=0;k<count;k++){
   const angle=Math.PI/2+(random()-.5)*2*spread,len=length*unit*(.5+random()),value=(random()-.42)*strength;
   let x=random()*size,y=random()*size,bend=(random()-.5)*.05/unit,t=angle;
   for(let i=0;i<len;i++){
    const p=(y&wrap)*size+(x&wrap);
    f[p]=f[p]*.35+value;
    // A dark line below each blade separates it from the ground.
    f[(y-1&wrap)*size+(x+1&wrap)]-=strength*.12;
    x+=Math.cos(t);y+=Math.sin(t);t+=bend;
   }
  }
 }
 function stones(f,count,radius,strength){
  for(let k=0;k<count;k++){
   const r=Math.max(1,radius*unit*(.35+random()*random()*1.3)),x=random()*size,y=random()*size;
   const value=(random()-.4)*strength,flat=.65+random()*.35;
   for(let j=Math.floor(-r-1);j<=r+1;j++)for(let i=Math.floor(-r-1);i<=r+1;i++){
    const d=Math.hypot(i,j/flat)/r,p=(y+j&wrap)*size+(x+i&wrap);
    if(d<1)f[p]=value+(j-i)/r*strength*.22*d;
    else if(d<1.35)f[p]-=strength*.16;
   }
  }
 }
 const forest=field(5,5),grass=field(6,4),rough=field(8,5),sand=field(7,5),paved=field(9,5),gravel=field(9,3),dirt=field(5,6),yard=field(5,5);
 for(const f of [forest,grass,rough,dirt,yard])for(let i=0;i<n;i++)f[i]*=.6;
 strokes(forest,5200,17,.62);stones(forest,130,5,.5);
 strokes(grass,11000,15,.7,.75);
 stones(rough,3200,5,.6);strokes(rough,3500,16,.6,1.2);
 for(let i=0;i<n;i++){
  sand[i]=sand[i]*.6+(random()-.5)*.2+.07*Math.sin((i%size*3+(i/size|0)*5)*Math.PI*2/size*2+sand[i]*9);
  paved[i]=paved[i]*.45+(random()-.5)*.45;
  dirt[i]+=(random()-.5)*.16;
 }
 stones(gravel,5200,8,.75);stones(dirt,520,5,.42);
 strokes(yard,5200,11,.5,.9);stones(yard,220,4,.35);
 const gains=[1.15,1.15,1.1,.8,.6,1.15,1,1];
 const pack=group=>{
  const out=new Uint8Array(n*4);
  group.forEach((f,c)=>{
   let mean=0,square=0;
   for(const v of f){mean+=v;square+=v*v}
   mean/=n;const scale=.21*gains[c+(group===first?0:4)]/Math.sqrt(square/n-mean*mean);
   for(let i=0;i<n;i++)out[4*i+c]=255*Math.max(0,Math.min(1,.5+(f[i]-mean)*scale));
  });
  return out;
 };
 const first=[forest,grass,rough,sand];
 return [pack(first),pack([paved,gravel,dirt,yard])];
}

// Canopy shade, darker thickets and tall forest baked once for the whole map.
export function shadeMap(world,cols,rows){
 const {width:W,height:H,land,canopy}=world,shade=new Float32Array(cols*rows).fill(1);
 for(const {x,z,crown,height} of world.trees){
  if(!crown)continue;
  const u=(x+height*.03)*cols/W,v=(z+height*.1)*rows/H;
  const r=Math.max(1,crown*.7*cols/W);
  for(let j=Math.max(0,Math.floor(v-r));j<=Math.min(v+r,rows-1);j++)
   for(let i=Math.max(0,Math.floor(u-r));i<=Math.min(u+r,cols-1);i++){
    const falloff=Math.max(0,1-((u-i)**2+(v-j)**2)/(r*r)),index=j*cols+i;
    shade[index]=Math.max(.58,shade[index]*(1-.29*falloff));
   }
 }
 const dense=land&&land.cols===cols&&land.rows===rows;
 const data=new Uint8Array(cols*rows);
 for(let j=0,k=0;j<rows;j++)for(let i=0;i<cols;i++,k++){
  let value=shade[k];
  if(canopy?.values?.length){
   const u=Math.max(0,Math.min(canopy.cols-1,(i+.5)*W/cols/canopy.cell-.5)),v=Math.max(0,Math.min(canopy.rows-1,(j+.5)*H/rows/canopy.cell-.5));
   const x=Math.min(canopy.cols-2,Math.floor(u)),y=Math.min(canopy.rows-2,Math.floor(v)),p=y*canopy.cols+x,a=u-x,b=v-y,h=canopy.values;
   const tall=(h[p]*(1-a)+h[p+1]*a)*(1-b)+(h[p+canopy.cols]*(1-a)+h[p+canopy.cols+1]*a)*b;
   value*=1-.13*Math.min(1,Math.max(0,tall-2)/12);
  }
  if(dense&&land.values[k]===3)value*=.86;
  data[k]=255*Math.max(.55,value);
 }
 return data;
}
function texture(data,w,h,format,tiled,renderer,sharp=1){
 const tex=new T.DataTexture(data,w,h,format);
 tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;
 if(tiled)tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.anisotropy=Math.min(sharp,renderer.capabilities.getMaxAnisotropy());
 tex.unpackAlignment=1;tex.needsUpdate=true;
 return tex;
}
const linear=list=>list.flat().map(c=>new T.Color(c));

export function groundMaterials(world,renderer,level){
 const {ground,land}=world,values=ground?.values?.length?ground:land&&{...land,values:land.values.map(v=>fromLand[v]??0)};
 const [tileA,tileB]=tiles(level.tile).map(d=>texture(d,level.tile,level.tile,T.RGBAFormat,true,renderer,[2,4,8][level.detail]));
 const uniforms={tileA:{value:tileA},tileB:{value:tileB},detail:{value:level.detail}};
 const plain=()=>new T.MeshLambertMaterial({vertexColors:true});
 let soil,shadeAt=()=>1;
 if(values){
  soil=new T.MeshLambertMaterial();
  const [a,b]=weights(values).map(d=>texture(d,values.cols,values.rows,T.RGBAFormat,false,renderer));
  const {cols,rows}=land||values,baked=shadeMap(world,cols,rows);
  shadeAt=(x,z)=>(baked[Math.min(rows-1,Math.floor(z/world.height*rows))*cols+Math.min(cols-1,Math.floor(x/world.width*cols))]/255)**1.45;
  Object.assign(uniforms,{splatA:{value:a},splatB:{value:b},tones:{value:linear(tones)},
   shadeMap:{value:texture(baked,cols,rows,T.RedFormat,false,renderer)},
   extent:{value:new T.Vector2(world.width,world.height)}});
  soil.onBeforeCompile=shader=>{
   Object.assign(shader.uniforms,uniforms,air);
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vGround;')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nvGround=vec2(position.x,-position.z);');
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec2 vGround;
uniform sampler2D tileA,tileB,splatA,splatB,shadeMap;
uniform vec3 tones[24];uniform vec2 extent;uniform int detail;uniform float snow,autumn;`)
    .replace('#include <map_fragment>',`
vec4 da=texture2D(tileA,vGround*.27),db=texture2D(tileB,vGround*.27);
vec4 patches=vec4(.5);
if(detail>0)patches=texture2D(tileA,vGround*mat2(.031,.013,-.013,.031));
if(detail>1){
 vec2 fine=vGround*mat2(.61,.42,-.42,.61);
 float near=.45*(1.-smoothstep(4.,14.,length(vViewPosition)));
 da=mix(da,texture2D(tileA,fine),near);db=mix(db,texture2D(tileB,fine),near);
}
vec2 at=(vGround+(patches.rb+da.br*.3-.65)*2.2)/extent;
vec4 wa=texture2D(splatA,at),wb=texture2D(splatB,at);
float wet=max(0.,1.-dot(wa+wb,vec4(1.)));
if(wet>.3&&wet<.7)wet*=mix(.25,1.9,smoothstep(.46,.58,patches.r*.55+patches.b*.3+da.b*.15));
wa*=da+.25;wb*=db+.25;
float total=dot(wa+wb,vec4(1.))+wet*.75;
float blotch=smoothstep(.38,.72,patches.g*.6+patches.b*.4)*.8;
vec3 soil=vec3(.055,.27,.42)*wet*.75;
for(int i=0;i<4;i++){
 if(wa[i]>.004)soil+=wa[i]*mix(mix(tones[i*3],tones[i*3+1],da[i]),tones[i*3+2],blotch*(1.-da[i]*.6));
 if(wb[i]>.004)soil+=wb[i]*mix(mix(tones[i*3+12],tones[i*3+13],db[i]),tones[i*3+14],blotch*(1.-db[i]*.6));
}
soil/=total;
if(autumn>0.){
 float grown=(wa.r+wa.g+wa.b)/total,litter=wa.r/total*smoothstep(.4,.62,da.r*.6+patches.b*.4);
 soil*=mix(vec3(1.),vec3(1.2,.95,.66),autumn*grown);
 soil=mix(soil,vec3(.33,.155,.04)*(.6+.8*da.r),autumn*.6*litter);
}
if(snow>0.){
 // Used ground is trodden or cleared, so paths stay as clear as in summer.
 float cover=(dot(wa,vec4(.86,.97,.92,.94))+dot(wb,vec4(.24,.4,.3,.8))+wet*.4)/total;
 soil=mix(soil,vec3(.78,.84,.92)*(.84+.3*da.g),snow*cover);
}
float shade=texture2D(shadeMap,vGround/extent).r;
diffuseColor.rgb*=soil*pow(shade,1.45-.7*snow)*(.88+.28*patches.a);`);
  };
 }else soil=weathered(plain(),'plain',.95);
 // Road strips keep their mapped colour. The attribute picks a detail channel.
 const road=plain();
 road.side=T.DoubleSide;
 road.polygonOffset=true;road.polygonOffsetFactor=road.polygonOffsetUnits=-2;
 road.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms,air);
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec2 strip;varying vec4 vRoad;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\nvRoad=vec4(position.x,-position.z,strip);');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec4 vRoad;uniform sampler2D tileB;uniform float snow;')
   .replace('#include <map_fragment>',`
if(vRoad.w>=0.){
 vec4 grain=texture2D(tileB,vRoad.xy*.31);
 int kind=int(vRoad.w+.5);
 float value=kind==0?grain.r:kind==1?grain.g:grain.b;
 // Trodden edges are uneven. Asphalt keeps a clean kerb.
 if(kind>0&&abs(vRoad.z)>.74+.4*grain.b)discard;
 diffuseColor.rgb*=.62+.76*value;
}`)
   .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.75,.8),snow*(vRoad.w<0.?.45:.2));');
 };
 return {soil,road,uniforms,shadeAt,tint:values?0:0x899954};
}
// Channel in the second tile for each mapped road surface, or -1 for solid colour.
export const grain=(surface,bridge)=>bridge||surface==='steps'?-1:surface==='paved'?0:surface==='gravel'?1:2;
