import test from 'node:test';
import assert from 'node:assert/strict';
import {routeChecker} from './route.mjs';
import {barriers} from './barriers.mjs';

const square=(x,z,r)=>[[x-r,z-r],[x+r,z-r],[x+r,z+r],[x-r,z+r],[x-r,z-r]].map(([x,z])=>({x,z}));
const world=extra=>({width:200,height:200,land:{cols:100,rows:100,values:[],deep:[]},...extra});
const start={x:20,z:20},finish={x:180,z:20};
const check=(extra,...controls)=>routeChecker(world(extra))([start,...controls,finish]).map(i=>[i.index,i.level,i.text]);

test('an open route passes and a yard is only a note',()=>{
  assert.deepEqual(check({},{x:100,z:100}),[]);
  const values=Array(100*100).fill(0);values[50*100+50]=8;
  assert.deepEqual(check({ground:{cols:100,rows:100,values}},{x:101,z:101}),[[1,'note','Control 1 is in a private yard.']]);
});
test('controls inside buildings fail when out of reach and need fixing near a wall',()=>{
  const buildings=[{points:square(100,100,15)}];
  assert.deepEqual(check({buildings},{x:100,z:100}),[[1,'fail','Control 1 cannot be reached. It is inside a building.']]);
  assert.deepEqual(check({buildings},{x:87,z:100}),[[1,'fix','Control 1 is inside a building.']]);
});
test('closed fences block, low fences and gates do not',()=>{
  const fence=(height,extra)=>({fences:[{height,points:square(100,100,20)}],...extra});
  assert.deepEqual(check(fence(1.5),{x:100,z:100}),[[1,'fail','Control 1 cannot be reached. It is closed in by fences, walls or water.']]);
  assert.deepEqual(check(fence(1.5),{x:82,z:100}),[[1,'fix','Control 1 is behind a fence or wall.']]);
  assert.deepEqual(check(fence(1),{x:100,z:100}),[]);
  assert.deepEqual(check(fence(1.5,{fixtures:[{kind:'gate',x:100,z:80}]}),{x:100,z:100}),[]);
});
test('deep water and a closed-in start are reported',()=>{
  const deep=[];for(let j=40;j<60;j++)for(let i=40;i<60;i++)deep.push(j*100+i);
  const land={cols:100,rows:100,values:[],deep};
  assert.deepEqual(check({land},{x:100,z:100}),[[1,'fail','Control 1 cannot be reached. It is in deep water.']]);
  assert.deepEqual(check({land},{x:82,z:100}),[[1,'fix','Control 1 is in deep water.']]);
  assert.deepEqual(check({fences:[{points:square(20,20,8)}]},{x:100,z:100}),[[0,'fail','Start is closed in by fences, walls or water.']]);
});
test('the grid agrees with what stops the runner, also along a diagonal',()=>{
  const w=world({fences:[{points:[{x:0,z:60},{x:200,z:171}]}]});
  assert.deepEqual(routeChecker(w)([start,{x:20,z:180}]).map(i=>i.level),['fail']);
  const {slide}=barriers(w);
  assert.ok(slide(20,20,20,180).z<75);
});
