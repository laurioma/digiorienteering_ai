import {noise} from './terrain.mjs';
// Codes of the forest register: how often the main species stands alone, and what grows
// with it. Conifers are narrower. MA pine, KU spruce, KS birch, HB aspen, LM and LV alder.
const mixed={MA:['KU',.86],KU:['KS',.8],KS:['KU',.8],HB:['KU',.8],LM:['KS',.82],LV:['KS',.82]};
// Species and age of the registered stand at a place, or nothing.
export function standAt(stands=[]){
  const list=stands.map(s=>{
    const xs=s.rings[0].map(p=>p.x),zs=s.rings[0].map(p=>p.z);
    return {...s,box:[Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs)]};
  });
  return (x,z)=>list.find(({box,rings})=>{
    if(x<box[0]||x>box[1]||z<box[2]||z>box[3])return false;
    let inside=false;
    for(const ring of rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[i],b=ring[j];
      if((a.z>z)!==(b.z>z)&&x<(b.x-a.x)*(z-a.z)/(b.z-a.z)+a.x)inside=!inside;
    }
    return inside;
  });
}
// Without surveyed trees the data says where forest is, but not where its trees stand.
// Fill it at the density and sizes measured in the Nõmme survey: one tree per
// 58 m², mostly 13 to 24 m tall, two thirds of them conifers. Positions depend
// only on the place, so every runner meets the same trees. With a canopy model the
// trees take its heights, leave its gaps open and also stand in parks and gardens. They
// then stand as close as is usual for their height, or closer if the forest register says
// so, with young trees and saplings between them. Worlds without measured heights keep
// the wider spacing they were run with.
export function woodland({width,height,land,trees,features,spawn,controls,centre,canopy,stands,ground},limit=canopy?90000:40000){
  if(!centre||!land||trees.some(t=>t.crown))return [];
  const type=(x,z)=>x>=0&&z>=0&&x<width&&z<height?
    land.values[Math.floor(z/height*land.rows)*land.cols+Math.floor(x/width*land.cols)]:4;
  // Bogs and stony forest move like undergrowth, but their trees grow wild.
  const floor=(x,z)=>ground?.values?.[Math.floor(z/height*ground.rows)*ground.cols+Math.floor(x/width*ground.cols)];
  // So does every registered stand, however young or thick.
  const stand=standAt(stands);
  const natural=(x,z)=>type(x,z)===0||type(x,z)===2&&[0,9].includes(floor(x,z))||[2,3].includes(type(x,z))&&!!stand(x,z);
  const tall=canopy&&((x,z)=>canopy.values[Math.min(canopy.rows-1,Math.floor(z/canopy.cell))*canopy.cols+Math.min(canopy.cols-1,Math.floor(x/canopy.cell))]);
  const free=canopy?(x,z)=>type(x,z)<4:(x,z)=>type(x,z)===0;
  const wooded=canopy?canopy.values.reduce((n,v)=>n+(v>=3),0)*canopy.cell**2:
    land.values.reduce((n,v)=>n+(v===0),0)*width*height/land.values.length;
  const least=Math.max(canopy?8:58,wooded/limit),step=Math.sqrt(least),result=[];
  // Square metres for each tree: 19 at 20 m, closer where the register counts more trunks.
  // Parks are more open.
  const room=(x,z)=>natural(x,z)?Math.max(least,Math.min(stand(x,z)?.room||30,.95*tall(x,z))):58;
  // Smooth noise, so young trees come in groups of 20 to 40 m.
  function patch(x,z){
    const u=x/22,v=z/22,i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,n=(p,q)=>noise(p,q,35);
    return (n(i,j)*(1-a)+n(i+1,j)*a)*(1-b)+(n(i,j+1)*(1-a)+n(i+1,j+1)*a)*b;
  }
  // Keep clear of flags and of trees and rocks that are really mapped.
  const taken=new Map(),key=(x,z)=>Math.floor(x/5)+','+Math.floor(z/5);
  const keep=(p,r)=>{const k=key(p.x,p.z);if(!taken.has(k))taken.set(k,[]);taken.get(k).push({x:p.x,z:p.z,r})};
  for(const p of [spawn,...controls])keep(p,2.5);
  for(const p of trees)keep(p,4);
  for(const f of features)if(f.kind==='point')keep(f.points[0],4);
  function clear(x,z){
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)
      if(taken.get(key(x+5*i,z+5*j))?.some(p=>Math.hypot(p.x-x,p.z-z)<p.r))return false;
    return true;
  }
  function plant(x,z,a,b){
    // The margin keeps trunks off paths, water and buildings.
    if(![[0,0],[1.3,0],[-1.3,0],[0,1.3],[0,-1.3]].every(([dx,dz])=>free(x+dx,z+dz))||!clear(x,z))return false;
    const top=tall?.(x,z);
    if(top<3)return false;
    const wild=natural(x,z),h=tall?Math.max(3,top*(.86+.28*(noise(a,b,23)+noise(a,b,24))/2)):12+13*(noise(a,b,23)+noise(a,b,24))/2;
    const registered=stand(x,z);
    if(registered){
      const [other,share]=mixed[registered.species]||['KS',.85],species=noise(a,b,26)<share?registered.species:other;
      const conifer=species==='MA'||species==='KU';
      result.push({x,z,height:h,crown:Math.max(1.6,h*((conifer?.2:.25)+.11*noise(a,b,25))),conifer,species});
      return true;
    }
    // Trees with room around them grow wider, and in towns most are broadleaf.
    result.push({x,z,height:h,crown:h*(wild?.32+.14*noise(a,b,25):.42+.2*noise(a,b,25)),conifer:noise(a,b,26)<(wild?.67:.15)});
    return true;
  }
  // Single trees and avenues can fall between the points below, so their tops come first.
  if(canopy)for(let j=0;j<canopy.rows;j++)for(let i=0;i<canopy.cols;i++){
    const {cell,cols,rows,values}=canopy,k=j*cols+i,v=values[k];
    if(v<3||natural((i+.5)*cell,(j+.5)*cell))continue;
    let top=true;
    for(let y=Math.max(0,j-1);y<=Math.min(rows-1,j+1);y++)for(let x=Math.max(0,i-1);x<=Math.min(cols-1,i+1);x++){
      const n=y*cols+x;
      if(values[n]>v||values[n]===v&&n<k)top=false;
    }
    const x=(i+.3+.4*noise(i,j,27))*cell,z=(j+.3+.4*noise(i,j,28))*cell;
    if(top&&plant(x,z,i+7000,j))keep({x,z},5);
  }
  for(let row=0;row*step<height;row++)for(let col=0;col*step<width;col++){
    const x=(col+.5+.76*(noise(col,row,21)-.5))*step,z=(row+.5+.76*(noise(col,row,22)-.5))*step;
    // Low forest is planted below.
    if(!canopy||x<width&&z<height&&!(natural(x,z)&&tall(x,z)<7)&&noise(col,row,29)*room(x,z)<least)plant(x,z,col,row);
  }
  // Young and low forest. Under tall trees it comes in groups, more in stands with a
  // registered second storey. Bogs carry small pines, and clearings grow again.
  if(canopy)for(let row=0,gap=Math.max(3.2,step);row*gap<height&&result.length<limit*1.3;row++)for(let col=0;col*gap<width;col++){
    const x=(col+noise(col,row,36))*gap,z=(row+noise(col,row,37))*gap;
    if(x>=width||z>=height||!natural(x,z))continue;
    const top=tall(x,z),bog=floor(x,z)===9,own=stand(x,z),low=top>=1&&top<7;
    const share=low?.85:top<1?(own||!bog?.2:.05):Math.min(.8,Math.max(.08,.3+1.1*(patch(x,z)-.48))*(own?.layered?1.6:1));
    if(noise(col,row,38)>share)continue;
    if(![[1,0],[-1,0],[0,1],[0,-1]].every(([dx,dz])=>free(x+dx,z+dz))||!clear(x,z))continue;
    const h=low?Math.max(1.3,top*(.65+.6*noise(col,row,39))):1.2+(top<1?1.8:4.6)*noise(col,row,39)**1.5;
    const species=bog?'MA':low&&own?own.species:noise(col,row,40)<.72?'KU':'KS',conifer=species==='MA'||species==='KU';
    result.push({x,z,height:h,crown:Math.max(.9,h*(species==='MA'?.36:conifer?.44:.46)),conifer,species});
  }
  return result;
}
// Bushes for ground that slows the runner as dense growth, so it never looks like grass.
// Each covers 9 m², more in very large areas. They stay off paths and flags.
export function thickets({width,height,land,spawn,controls,canopy},limit=25000){
  if(!land)return [];
  const area=land.values.reduce((n,v)=>n+(v===3),0)*width*height/land.values.length;
  const step=Math.max(3,Math.sqrt(area/limit)),result=[];
  const dense=(x,z)=>x>=0&&z>=0&&x<width&&z<height&&
    land.values[Math.floor(z/height*land.rows)*land.cols+Math.floor(x/width*land.cols)]===3;
  for(let row=0;row*step<height;row++)for(let col=0;col*step<width;col++){
    const x=(col+noise(col,row,31))*step,z=(row+noise(col,row,32))*step;
    if(![[0,0],[1,0],[-1,0],[0,1],[0,-1]].every(([dx,dz])=>dense(x+dx,z+dz)))continue;
    if([spawn,...controls].some(p=>Math.hypot(p.x-x,p.z-z)<2.5))continue;
    const top=canopy?.values[Math.min(canopy.rows-1,Math.floor(z/canopy.cell))*canopy.cols+Math.min(canopy.cols-1,Math.floor(x/canopy.cell))]??0;
    result.push({x,z,height:Math.max(1+1.5*noise(col,row,33)**1.5,Math.min(3.5,top)*(.7+.3*noise(col,row,33))),shade:noise(col,row,34)});
  }
  return result;
}
