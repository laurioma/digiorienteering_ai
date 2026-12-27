import {noise} from './terrain.mjs';
// Without a survey the data says where forest is, but not where its trees stand.
// Fill it at the density and sizes measured in the Nõmme survey: one tree per
// 58 m², mostly 13 to 24 m tall, two thirds of them conifers. Positions depend
// only on the place, so every runner meets the same trees.
export function woodland({width,height,land,trees,features,spawn,controls,centre},limit=40000){
  if(!centre||!land||trees.some(t=>t.crown))return [];
  const cell=width*height/land.values.length,forest=land.values.reduce((n,v)=>n+(v===0),0)*cell;
  const step=Math.sqrt(Math.max(58,forest/limit)),result=[];
  const wooded=(x,z)=>x>=0&&z>=0&&x<width&&z<height&&
    land.values[Math.floor(z/height*land.rows)*land.cols+Math.floor(x/width*land.cols)]===0;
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
  for(let row=0;row*step<height;row++)for(let col=0;col*step<width;col++){
    const x=(col+.5+.76*(noise(col,row,21)-.5))*step,z=(row+.5+.76*(noise(col,row,22)-.5))*step;
    // The margin keeps trunks off paths, water and buildings.
    if(![[0,0],[1.3,0],[-1.3,0],[0,1.3],[0,-1.3]].every(([dx,dz])=>wooded(x+dx,z+dz))||!clear(x,z))continue;
    const tall=12+13*(noise(col,row,23)+noise(col,row,24))/2;
    result.push({x,z,height:tall,crown:tall*(.32+.14*noise(col,row,25)),conifer:noise(col,row,26)<.67});
  }
  return result;
}
// Bushes for ground that slows the runner as dense growth, so it never looks like grass.
// Each covers 9 m², more in very large areas. They stay off paths and flags.
export function thickets({width,height,land,spawn,controls},limit=25000){
  if(!land)return [];
  const area=land.values.reduce((n,v)=>n+(v===3),0)*width*height/land.values.length;
  const step=Math.max(3,Math.sqrt(area/limit)),result=[];
  const dense=(x,z)=>x>=0&&z>=0&&x<width&&z<height&&
    land.values[Math.floor(z/height*land.rows)*land.cols+Math.floor(x/width*land.cols)]===3;
  for(let row=0;row*step<height;row++)for(let col=0;col*step<width;col++){
    const x=(col+noise(col,row,31))*step,z=(row+noise(col,row,32))*step;
    if(![[0,0],[1,0],[-1,0],[0,1],[0,-1]].every(([dx,dz])=>dense(x+dx,z+dz)))continue;
    if([spawn,...controls].some(p=>Math.hypot(p.x-x,p.z-z)<2.5))continue;
    result.push({x,z,height:1+1.5*noise(col,row,33)**1.5,shade:noise(col,row,34)});
  }
  return result;
}
