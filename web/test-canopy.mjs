import test from 'node:test';
import assert from 'node:assert/strict';
import {surveyLayer} from './survey.mjs';
import {cropSurvey} from './keskus.mjs';
import {canopyPatches,openPatches} from './canopy.mjs';
import {region,empty,area} from './survey-fixture.mjs';

test('the canopy model is cropped to the square and checked',()=>{
  const canopy={cell:4,cols:525,rows:525,values:[]};
  for(let j=0;j<525;j++)for(let i=0;i<525;i++)canopy.values.push(i>=262?20:4);
  for(const metres of [500,1000,2000]){
    const pack=cropSurvey(area(metres),region({canopy}));
    assert.equal(pack.canopy.cols*4,metres);
    assert.deepEqual([pack.canopy.values[0],pack.canopy.values.at(-1)],[4,20]);
    assert.equal(surveyLayer(area(metres),pack,empty()).canopy,pack.canopy);
  }
  const pack=cropSurvey(area(500),region()),load=canopy=>surveyLayer(area(500),{...pack,canopy},empty());
  assert.equal(load(undefined).canopy,undefined);
  assert.equal(load(null).canopy,undefined);
  for(const [cols,values] of [[125,[1]],[125,Array(125**2).fill(61)],[12,Array(144).fill(1)]])
    assert.throws(()=>load({cell:4,cols,rows:cols,values}));
});
test('only large canopy patches inside forest change the land cover',()=>{
  const cols=125,values=Array(cols*cols).fill(20);
  const fill=(u,v,w,h,value)=>{for(let j=v;j<v+h;j++)for(let i=u;i<u+w;i++)values[j*cols+i]=value};
  fill(10,10,12,12,4);fill(40,10,3,3,4);fill(60,10,10,10,0);fill(90,90,12,12,4);
  const patches=canopyPatches({cell:4,cols,rows:cols,values},500,(x,y)=>y>300);
  assert.deepEqual(patches.map(p=>[p.type,p.rings.length]),[[2,1],[1,1]]);
  const centre=patches[0].rings[0].reduce((s,p,i,a)=>s+p.x/a.length,0)*500/1024;
  assert.ok(Math.abs(centre-64)<3);
});
test('scrub without bushes opens up and tree-covered parks become forest',()=>{
  const cols=100,values=Array(cols*cols).fill(0);
  const fill=(u,v,w,h,value)=>{for(let j=v;j<v+h;j++)for(let i=u;i<u+w;i++)values[j*cols+i]=value};
  // West is scrub with bushes in its southern half, east is lawn with a grove and a lone tree.
  fill(0,0,50,50,3);fill(60,60,20,20,15);fill(90,10,1,1,15);
  const patches=openPatches({cell:5,cols,rows:cols,values},500,x=>x<512,x=>x>=512);
  assert.deepEqual(patches.map(p=>[p.type,p.rings.length]),[[1,1],[0,1]]);
  const mean=(ring,key)=>ring.reduce((s,p)=>s+p[key]/ring.length,0);
  assert.ok(mean(patches[0].rings[0],'y')<512);
  assert.ok(Math.abs(mean(patches[1].rings[0],'x')-.7*1024)<15);
});
