import assert from 'node:assert/strict';
import test from 'node:test';
import {nearestLamps,readNight,saveNight,lampReach} from './night.mjs';

test('The night choice is remembered and survives blocked storage',()=>{
 const data=new Map(),storage=()=>({getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)});
 assert.equal(readNight(storage),false,'day is the default');
 saveNight(storage,true);assert.equal(readNight(storage),true);
 saveNight(storage,false);assert.equal(readNight(storage),false);
 const blocked=()=>{throw Error('SecurityError')};
 assert.doesNotThrow(()=>saveNight(blocked,true));assert.equal(readNight(blocked),false);
});

test('Only the nearest lamps get a real light, without a jump when they change',()=>{
 const lamps=Array.from({length:40},(_,i)=>({x:i*25,y:5,z:0}));
 let before;
 for(let x=100;x<400;x+=.25){
  const near=nearestLamps(lamps,x,8,4),now=new Map(near.map(l=>[l.lamp.x,l.strength]));
  assert(near.length<=4&&near.every(l=>l.strength>=0&&l.strength<=1));
  if(before)for(const key of new Set([...before.keys(),...now.keys()]))
   assert(Math.abs((before.get(key)||0)-(now.get(key)||0))<.06,`lamp ${key} jumps at ${x}`);
  before=now;
 }
 assert.deepEqual(nearestLamps(lamps,-lampReach-1,0,4),[]);
 assert.deepEqual(nearestLamps([],0,0,4),[]);
});