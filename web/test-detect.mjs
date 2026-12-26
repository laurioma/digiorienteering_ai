import test from 'node:test';
import assert from 'node:assert/strict';
import {detect} from './detect.mjs';

function sheet(width=160,height=80) {
  const data = new Uint8ClampedArray(width*height*4).fill(255);
  const rect=(x,y,w,h,rgba)=>{
    for (let b=y;b<y+h;b++) for (let a=x;a<x+w;a++)
      data.set(rgba,4*(a+b*width));
  };
  return {rect,measure(){
    const result=detect({width,height,data});
    return {...result,at:(x,y)=>result.labels[y*width+x]};
  }};
}

test('terrain palette adapts to source and ignores course overprint and speckles',()=>{
  const {rect,measure}=sheet();
  [[255,255,255],[254,218,162],[195,226,192],[137,202,139],[0,174,239]]
    .forEach((colour,c)=>rect(30*c,0,30,80,colour));
  rect(0,39,159,2,[194,97,47]); // contour
  rect(71,0,2,80,[170,15,155]); // purple course
  rect(10,10,1,1,[60,195,26]); // noise
  rect(3,10,1,1,[0,0,0,0]);
  const {palette,at,labels,paths}=measure();
  assert.ok(labels instanceof Uint8Array);
  assert.equal(labels.length,160*80);
  assert.deepEqual(palette.slice(0,5),['#ffffff','#fedaa2','#c3e2c0','#89ca8b','#00aeef']);
  for (let c=0;c<5;c++) assert.equal(at(c*30+15,39),c);
  assert.equal(at(71,10),2);
  assert.equal(at(10,10),0);
  assert.equal(at(3,10),0);
  assert.deepEqual(paths,[]);
});

test('scanned colours and connected thin blue water remain recognisable',()=>{
  const {rect,measure}=sheet();
  rect(0,0,160,80,[239,235,223]);
  rect(20,10,40,50,[190,244,176]);
  rect(70,10,40,50,[126,235,100]);
  rect(110,10,40,50,[250,192,60]);
  rect(10,70,100,1,[70,225,225]);
  const {at}=measure();
  assert.deepEqual([at(2,2),at(30,40),at(90,40),at(130,40),at(30,70)],[0,2,3,1,4]);
});

test('dashed strokes bridge breaks and reduce to a single centreline',()=>{
  const {rect,measure}=sheet();
  for (let x=10;x<145;x+=12) {
    rect(x,29,8,4,[184,181,177]);
    rect(x,30,8,2,[35,31,32]);
  }
  rect(50,60,2,6,[8,8,8]);
  rect(60,60,4,4,[8,8,8]);
  const {paths,at}=measure();
  assert.equal(paths.length,1);
  assert.ok(paths[0][0].x<17 && paths[0].at(-1).x>141);
  assert.ok(paths[0].every(p=>Math.abs(p.y-30.5)<1));
  assert.equal(at(19,30),5);
  assert.equal(at(50,60),0);
});

test('diagonal trail through purple and brown lines',()=>{
  const {rect,measure}=sheet();
  for(let n=0;n<125;n++) if(n%9<6) rect(20+n,6+Math.floor(n/2),1,1,[45,42,45]);
  rect(0,10,160,1,[174,87,35]);
  rect(67,0,1,80,[170,29,158]);
  const {paths}=measure();
  assert.ok(paths.some(p=>Math.abs(p[0].x-p.at(-1).x)>90));
});

test('size checks, tiny inputs and black-sheet guard',()=>{
  assert.throws(()=>detect({width:2000,height:1,data:[]}),RangeError);
  assert.throws(()=>detect({width:16,height:2,data:[]}),RangeError);
  assert.equal(sheet(1,1).measure().at(0,0),0);
  const {rect,measure}=sheet();
  rect(0,0,160,80,[0,0,0]);
  assert.deepEqual(measure().paths,[]);
});
