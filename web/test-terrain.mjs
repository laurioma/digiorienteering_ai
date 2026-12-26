import assert from 'node:assert/strict';
import test from 'node:test';
import {spans,chunkGrid,chunkGeometry,jump} from './terrain.mjs';

test('Terrain chunks cover every grid once and stay small',()=>{
 for(const [cols,rows,metres] of [[501,501,500],[501,501,1000],[501,501,2000],[1001,1001,2000],[37,1201,900],[2,2,100],[3,2,50]]){
  for(const cells of [cols-1,rows-1]){
   const list=spans(cells,metres);
   assert.equal(list[0][0],0);assert.equal(list.at(-1)[1],cells);
   list.forEach(([from,to],i)=>{
    assert(to>from&&to-from<=128);
    if(i)assert.equal(from,list[i-1][1]);
   });
  }
  const chunks=chunkGrid({cols,rows},metres,metres);
  assert.equal(chunks.reduce((sum,c)=>sum+(c.x1-c.x0)*(c.z1-c.z0),0),(cols-1)*(rows-1));
 }
 assert(chunkGrid({cols:1001,rows:1001},2000,2000).every(c=>c.radius<75),'2 km chunks must be small enough to cull');
 assert.equal(chunkGrid(undefined,100,100).length,1);
});

test('Neighbouring chunks share heights and normals along their seam',()=>{
 const cols=161,rows=81,values=Array.from({length:cols*rows},(_,i)=>Math.sin(i%cols/5)*3+Math.cos(Math.floor(i/cols)/4)*2);
 const g={cols,rows,values},[a,b]=chunkGrid(g,160,80),left=chunkGeometry(g,160,80,a),right=chunkGeometry(g,160,80,b);
 assert.equal(a.x1,b.x0);
 for(let j=0;j<=a.z1-a.z0;j++){
  const p=j*(a.x1-a.x0+1)+a.x1-a.x0,q=j*(b.x1-b.x0+1);
  for(const name of ['position','normal'])for(const axis of ['getX','getY','getZ'])
   assert.equal(left.attributes[name][axis](p),right.attributes[name][axis](q));
 }
 // Rising ground to the east leans west. The surface always faces up.
 const slope={cols:3,rows:3,values:[0,1,2,0,1,2,0,1,2]},normal=chunkGeometry(slope,2,2,chunkGrid(slope,2,2)[0]).attributes.normal;
 assert(normal.getX(4)<-.7&&normal.getY(4)>.7&&Math.abs(normal.getZ(4))<1e-6);
});

test('Skipping generator values keeps later trunk sizes',()=>{
 let seed=9;for(let i=0;i<5000;i++)seed=seed*16807%2147483647;
 assert.equal(jump(9,5000),seed);assert.equal(jump(9,0),9);
});