import test from 'node:test';
import assert from 'node:assert/strict';
import {woodland} from './woodland.mjs';

// Forest with an open strip in the west and a path across the middle.
function world(extra={}){
  const values=Array.from({length:512*512},(_,i)=>i%512<100?1:Math.abs(Math.floor(i/512)-256)<2?5:0);
  return {width:500,height:500,centre:{},land:{cols:512,rows:512,values},trees:[],features:[],
    spawn:{x:200,z:100},controls:[{x:300,z:300}],...extra};
}
test('mapped forest without a survey is filled at a natural density, off paths and flags',()=>{
  const trees=woodland(world()),forest=500*500*412/512;
  assert.ok(forest/trees.length>52&&forest/trees.length<68,String(forest/trees.length));
  assert.ok(trees.every(t=>t.x>98&&Math.abs(t.z-250)>1.3));
  assert.ok(trees.every(t=>Math.hypot(t.x-200,t.z-100)>=2.5&&Math.hypot(t.x-300,t.z-300)>=2.5));
  assert.ok(trees.every(t=>t.height>=12&&t.height<=25&&t.crown>3&&t.crown<12));
  const conifers=trees.filter(t=>t.conifer).length/trees.length;
  assert.ok(conifers>.6&&conifers<.74,String(conifers));
  assert.deepEqual(woodland(world()),trees);
});
test('mapped trees keep their place and surveyed or imported worlds are left alone',()=>{
  const mapped=woodland(world({trees:[{x:400,z:100}]}));
  assert.ok(mapped.length&&mapped.every(t=>Math.hypot(t.x-400,t.z-100)>=4));
  assert.deepEqual(woodland(world({trees:[{x:400,z:100,height:20,crown:6}]})),[]);
  assert.deepEqual(woodland(world({centre:undefined})),[]);
});
test('large forests stay within the tree limit',()=>{
  const count=woodland(world(),1000).length;
  assert.ok(count>700&&count<=1100,String(count));
});
