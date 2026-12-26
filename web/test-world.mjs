import test from 'node:test';
import assert from 'node:assert/strict';
import {makeWorld,suggestCourse} from './world.mjs';
function fixture(){
  const width=100,labels=new Uint8Array(100*100);
  const box={x:20,y:10,w:60,h:80};
  const course=[{x:30,y:20},{x:70,y:80}];
  return {name:'test',width,labels,box,course,metres:120,paths:[],rocks:[]};
}

test('cropped image aligns with world coordinates, land cells start in the south',()=>{
  const f=fixture();
  f.labels.fill(4,0,5000);
  f.labels.fill(1,5000);
  const w=makeWorld(f);
  assert.deepEqual(w.spawn,{x:20,z:140});
  assert.deepEqual(w.controls,[{x:100,z:20}]);
  assert.equal(w.height,160);
  assert.equal(w.land.values[0],1);
  assert.equal(w.land.values.at(-1),4);
  assert.equal(w.trees.length,0);
});

test('corrected path is split, cropped and converted with its boulder',()=>{
  const f=fixture();
  f.labels.fill(5,5000,5100);
  f.labels.fill(0,5045,5055);
  f.paths=[[{x:1,y:50},{x:99,y:50}]];
  f.rocks=[{x:40,y:40},{x:99,y:40}];
  const w=makeWorld(f);
  assert.equal(w.features.length,3);
  assert.deepEqual(w.features[0].points,[{x:40,z:100}]);
  assert.ok(w.features[1].points.every(p=>p.x>=0 && p.x<50));
  assert.ok(w.features[2].points.every(p=>p.x>=70 && p.x<120));
  assert.deepEqual(makeWorld(f),w);
  assert.ok(w.trees.every(p=>Math.hypot(p.x-20,p.z-140)>=3));
});

test('rejects invalid scales and unfinished courses',()=>{
  const f=fixture();
  assert.throws(()=>makeWorld({...f,metres:0}));
  assert.throws(()=>makeWorld({...f,course:[f.course[0]]}));
  assert.throws(()=>makeWorld({...f,course:[...f.course,{x:90,y:60}]}));
});

test('prefer trails over empty title space',()=>{
  const f=fixture();
  f.paths=[Array.from({length:76},(_,i)=>({x:47,y:12+i}))];
  for(const p of f.paths[0])f.labels[p.y*100+p.x]=5;
  const course=suggestCourse(f);
  assert.equal(course.length,6);
  assert.equal(course[2].x,47);
  assert.deepEqual(suggestCourse(f),course);
});

test('avoid sparse isolated north lines in the border of an otherwise detailed map',()=>{
  const width=1000,labels=new Uint8Array(width*width);
  labels.fill(2);
  for(let y=0;y<490;y++){
    labels.fill(0,y*width,y*width+420);
    labels[y*width+290]=5;
    labels[y*width+430]=5;
  }
  const course=suggestCourse({box:{x:0,y:0,w:width,h:width},paths:[[{x:290,y:290}],[{x:430,y:290}]],rocks:[],width,labels});
  assert.equal(course[2].x,430);
});
