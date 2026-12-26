import test from 'node:test';
import assert from 'node:assert/strict';
import {suggestCourse} from './world.mjs';
function fixture(){
  const width=100,labels=new Uint8Array(100*100);
  const box={x:20,y:10,w:60,h:80};
  const course=[{x:30,y:20},{x:70,y:80}];
  return {name:'test',width,labels,box,course,metres:120,paths:[],rocks:[]};
}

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
