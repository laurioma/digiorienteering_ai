import assert from 'node:assert/strict';
import test from 'node:test';
import {weights,tiles,shadeMap,fromLand} from './textures.mjs';

test('Ground classes blend across an edge and add up to one',()=>{
 const cols=8,rows=6,values=Array.from({length:cols*rows},(_,i)=>i%cols<4?0:5);
 const [a,b]=weights({cols,rows,values}),at=(data,x,c)=>data[(3*cols+x)*4+c]/255;
 for(let x=0;x<cols;x++)assert(Math.abs(at(a,x,0)+at(b,x,0)-1)<.03);
 assert(at(a,1,0)>.97&&at(b,1,0)===0);
 assert(at(a,3,0)>at(a,4,0)&&at(a,4,0)>.1,'the edge should be a slope');
 const water=weights({cols,rows,values:values.map(()=>4)});
 assert(water.every(data=>data.every(v=>v===0)));
 assert(fromLand.every(v=>v>=0&&v<=8));
});

test('Detail tiles are repeatable, balanced and wrap at the border',()=>{
 const size=64,[a,b]=tiles(size),again=tiles(size);
 assert.deepEqual(a,again[0]);assert.deepEqual(b,again[1]);
 for(const data of [a,b])for(let c=0;c<4;c++){
  let sum=0,inner=0,seam=0;
  for(let i=0;i<size*size;i++)sum+=data[4*i+c];
  assert(Math.abs(sum/size/size-127.5)<12,'distant ground must keep its mean colour');
  for(let y=0;y<size;y++){
   const v=x=>data[(y*size+x)*4+c];
   seam+=Math.abs(v(0)-v(size-1));
   for(let x=1;x<size;x++)inner+=Math.abs(v(x)-v(x-1))/(size-1);
  }
  assert(seam<inner*1.8,`visible seam in channel ${c}`);
 }
});

test('Shade darkens canopy without going black and accepts missing layers',()=>{
 const world={width:100,height:100,trees:[{x:50,z:50,crown:12,height:18}]},plain=shadeMap(world,50,50);
 assert(plain[24*50+23]<230&&plain[0]===255);
 const values=Array(625).fill(0);values[0]=20;
 const tall=shadeMap({...world,canopy:{cell:4,cols:25,rows:25,values},land:{cols:50,rows:50,values:Array(2500).fill(3)}},50,50);
 assert(tall[0]<tall[2499]&&tall.every(v=>v>=140));
});