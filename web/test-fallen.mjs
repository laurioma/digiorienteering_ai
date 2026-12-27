import test from 'node:test';
import assert from 'node:assert/strict';
import {fallen,trunks,windfall} from './fallen.mjs';

// Dense forest west of a path, sparse forest east of it.
function world(extra={}){
  const values=Array.from({length:300*300},(_,i)=>Math.abs(i%300-150)<2?5:0),trees=[];
  for(let x=1.5;x<300;x+=3)for(let z=1.5;z<300;z+=3)if(x<145||x%9===1.5&&z%9===1.5)trees.push({x,z,height:4});
  return {width:300,height:300,land:{cols:300,rows:300,values},trees,spawn:{x:40,z:40},controls:[{x:80,z:200}],...extra};
}
const points=s=>Array.from({length:21},(_,k)=>({x:s.x+s.dx*k/20,z:s.z+s.dz*k/20}));
test('trunks lie in dense forest only, off paths and flags and apart from each other',()=>{
  const list=fallen(world()),all=list.map(points);
  assert.ok(list.length>40,String(list.length));
  assert.deepEqual(fallen(world()),list);
  for(const p of all.flat()){
    assert.ok(p.x<148.1-windfall.edge+1,String(p.x));
    assert.ok(Math.hypot(p.x-40,p.z-40)>=9.5&&Math.hypot(p.x-80,p.z-200)>=6.5);
  }
  for(let i=0;i<all.length;i++)for(let j=0;j<i;j++)
    assert.ok(all[i].every(p=>all[j].every(q=>Math.hypot(p.x-q.x,p.z-q.z)>2)));
  assert.ok(fallen(world(),{blocked:x=>x>60}).every(s=>points(s).every(p=>p.x<=60)));
});
test('scrub on the map counts as dense and open land never does',()=>{
  const of=value=>fallen(world({trees:[],land:{cols:1,rows:1,values:[value]}})).length;
  assert.ok(of(3)>100);
  assert.deepEqual([of(0),of(1),of(4)],[0,0,0]);
});
test('a trunk stops a runner who holds one direction but never catches one',()=>{
  const move=trunks([{x:0,z:10,dx:10,dz:0,length:10,r:.3}]),run=(x,z,dx,dz,aside)=>{
    let stopped=null;for(let i=0;i<200;i++)({x,z,stopped}=move(x,z,x+dx*.5,z+dz*.5,aside));return {x,z,stopped};
  };
  const ahead=run(5,0,0,1);
  assert.ok(ahead.stopped&&ahead.x===5&&ahead.z>9&&ahead.z<=9.5);
  assert.ok(run(0,0,.6,.8).stopped);
  // With a sideways key, at a shallow angle, past the end, and away from it.
  assert.ok(run(0,0,.6,.8,true).z>20&&run(1,8,.95,.31).z>20&&run(12,0,0,1).z>20);
  assert.ok(run(ahead.x,ahead.z,0,-1).z<-20&&run(ahead.x,ahead.z,1,0).x>20);
  // A runner who somehow stands on it can leave.
  assert.ok(run(5,10.1,0,1).z>20);
  // One who lands on it, before its middle, runs on.
  assert.ok(run(5,9.8,0,1).z>20);
  // Long steps do not jump over it.
  assert.ok(move(5,0,5,40).stopped);
});
