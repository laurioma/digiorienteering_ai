import test from 'node:test';
import assert from 'node:assert/strict';
import {surveyLayer} from './survey.mjs';
import {cropSurvey} from './keskus.mjs';
import {mergeLines} from './merge.mjs';
import {ringArea} from './geometry.mjs';
import {landGrid,groundGrid,suggestCourse} from './world.mjs';
import {region,empty,area} from './survey-fixture.mjs';

const line=(...p)=>p.map(([x,y])=>({x,y}));
const road=(...p)=>({kind:'road',width:1.4,points:line(...p)});
const path=(...p)=>({type:'path',kind:'road',width:1.4,points:line(...p)});
const merge=(base,survey)=>mergeLines(base,survey,1).lines;

test('a survey path beside an OSM path is skipped, crossing and new paths stay',()=>{
  const base=[road([0,100],[400,100])];
  assert.deepEqual(merge(base,[path([10,104],[200,96],[390,103])]),[]);
  const crossing=path([200,20],[200,180]);
  assert.deepEqual(merge(base,[crossing])[0].points,crossing.points);
  const apart=path([20,130],[380,130]);
  assert.deepEqual(merge(base,[apart])[0].points,apart.points);
});
test('a partly mapped path adds only the new stretch and joins it to the network',()=>{
  const added=merge([road([0,100],[200,100])],[path([0,103],[200,103],[300,160])]);
  assert.equal(added.length,1);
  const [first,...rest]=added[0].points;
  assert.equal(first.y,100);
  assert.ok(first.x>190&&first.x<=215);
  assert.deepEqual(rest.at(-1),{x:300,y:160});
  // A free end four metres short of a road is closed, a distant one is not.
  const [near]=merge([road([0,100],[400,100])],[path([200,0],[200,96])]);
  assert.deepEqual(near.points.at(-1),{x:200,y:100});
  assert.equal(near.points[0].y,0);
});
test('a wobble around an OSM path and short leftovers add nothing',()=>{
  const base=[road([0,100],[400,100])];
  assert.deepEqual(merge(base,[path([0,100],[150,101],[180,111],[210,111],[240,101],[400,100])]),[]);
  assert.deepEqual(merge(base,[path([300,102],[402,102],[416,102])]),[]);
});
test('only similar features are compared, parallel tracks of one source are kept',()=>{
  const row=[[0,10],[100,10]];
  const base=[{kind:'water',width:1,points:line(...row)}];
  assert.deepEqual(merge(base,[{type:'ditch',kind:'water',width:1,points:line([0,12],[100,12])}]),[]);
  assert.equal(merge(base,[path(...row)]).length,1);
  assert.equal(merge([],[0,4,8].map(y=>({type:'rail',kind:'rail',points:line([0,y],[100,y])}))).length,3);
});
test('areas keep their holes when cropped, and malformed ones are rejected',()=>{
  const data=region({credits:'Extra source',areas:[['open',[[[0,0],[2100,0],[2100,2100],[0,2100],[0,0]],[[1000,1000],[1100,1000],[1100,1100],[1000,1000]]]]]});
  const pack=cropSurvey(area(500),data);
  assert.deepEqual(pack.areas[0][1].map(ringArea),[500**2,5000]);
  const layer=surveyLayer(area(500),pack,empty());
  assert.equal(layer.areas[0].rings.length,2);
  assert.match(layer.credit,/Extra source$/);
  const ring=[[0,0],[9,0],[9,9],[0,0]];
  const load=extra=>surveyLayer(area(500),{...pack,...extra},empty());
  for(const extra of [{areas:[['open',[]]]},{areas:[['open',[ring,[[1,1]]]]]},{areas:['open']},{credits:7}])
    assert.throws(()=>load(extra),undefined,JSON.stringify(extra));
  assert.deepEqual(load({areas:[['toString',[ring]]]}).areas,[]);
  assert.deepEqual(surveyLayer(area(500),cropSurvey(area(500),region()),empty()).areas,[]);
});
test('slope lines turn their right side downhill and need support from the terrain',()=>{
  const pack=cropSurvey(area(500),region({lines:[['slope',[[1050,1000],[1050,1100]],3],['slope',[[1000,1050],[1100,1050]],3]]}));
  // Rising to the east: a southbound line has downhill on its right.
  pack.cm=pack.cm.map((_,i)=>i%501*10);
  const {lines}=surveyLayer(area(500),pack,empty());
  assert.equal(lines.length,1);
  assert.equal(lines[0].kind,'steep');
  assert.ok(lines[0].points[0].y<lines[0].points.at(-1).y);
});
test('ground follows roads and water, and marks built-up cells',()=>{
  const size=4,labels=new Uint8Array(16),classes=new Uint8Array(16),water=new Uint8Array(64);
  // Rows run north to south, the grid from the south-west.
  labels.set([5,0,1,1, 0,0,1,1, 4,4,0,0, 4,4,0,0]);
  classes.set([6,2,7,7, 2,2,7,7, 0,0,4,4, 0,0,4,4]);
  const {values}=landGrid(labels,water,size);
  assert.deepEqual(groundGrid(labels,classes,values,size),[4,8,6,1]);
});
test('suggested controls stay out of excluded places',()=>{
  const width=200,labels=new Uint8Array(width*width).fill(1);
  const options={box:{x:0,y:0,w:width,h:width},width,labels,paths:[],rocks:[]};
  const avoid=p=>p.x<80;
  assert.ok(suggestCourse(options).some(avoid));
  assert.ok(!suggestCourse({...options,avoid}).some(avoid));
});
