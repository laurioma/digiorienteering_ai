import test from 'node:test';
import assert from 'node:assert/strict';
import {surveyLayer} from './survey.mjs';
import {cropSurvey} from './keskus.mjs';
import {clipLine,clipRing,ringArea} from './geometry.mjs';
import {barriers} from './barriers.mjs';
import {region,empty,area} from './survey-fixture.mjs';

test('lines and rings are cut at the square without shortcuts',()=>{
  assert.deepEqual(clipLine([[-10,5],[5,5],[5,-5],[8,-5],[8,5]],10),[[[0,5],[5,5],[5,0]],[[8,0],[8,5]]]);
  assert.deepEqual(clipLine([[-5,-1],[20,-1]],10),[]);
  const u=[[-5,2],[15,2],[15,4],[2,4],[2,6],[15,6],[15,8],[-5,8],[-5,2]];
  const ring=clipRing(u,10);
  assert.equal(ringArea(ring),10*2+2*2+10*2);
  assert.ok(ring.flat().every(v=>v>=0&&v<=10));
  assert.deepEqual(ring[0],ring.at(-1));
  assert.deepEqual(clipRing([[20,20],[30,20],[30,30],[20,20]],10),[]);
  assert.equal(ringArea(clipRing([[1,1],[9,1],[9,9],[1,1]],10)),32);
});
test('landforms are cropped to the square, older packs simply lack them',()=>{
  const data=region({landforms:[['knoll',[[1050,1050],[1056,1050],[1056,1056],[1050,1050]],1.2],
    ['depression',[[1,1],[5,1],[5,5],[1,1]],1]],lines:[['gully',[[0,1050],[2100,1050]],1.5]]});
  for(const metres of [500,2000]){
    const pack=cropSurvey(area(metres),data);
    assert.equal(pack.landforms.length,1);
    assert.deepEqual(pack.lines,[['gully',[[0,metres/2],[metres,metres/2]],1.5]]);
    const {landforms,lines}=surveyLayer(area(metres),pack,empty());
    assert.equal(landforms[0].kind,'knoll');
    assert.ok(Math.abs(landforms[0].points[0].x-512)<1&&Math.abs(landforms[0].points[0].y-512)<1);
    assert.equal(lines[0].kind,'gully');
  }
  const pack=cropSurvey(area(500),region());
  assert.ok(!('lines' in pack||'landforms' in pack));
  const layer=surveyLayer(area(500),pack,{...empty(),lines:undefined});
  assert.deepEqual([layer.lines,layer.landforms],[[],[]]);
});
test('malformed landforms and lines are rejected, unknown kinds are ignored',()=>{
  const pack=cropSurvey(area(500),region()),ring=[[0,0],[9,0],[9,9],[0,0]];
  const load=extra=>surveyLayer(area(500),{...pack,...extra},empty());
  for(const extra of [
    {landforms:{}},{landforms:[['knoll',ring.slice(1),1]]},{landforms:[['knoll',ring,-1]]},{lines:['steep']},
    {lines:[['steep',[[0,0]],null]]},{lines:[['steep',[[0,0],[1,NaN]],null]]},{lines:[['steep',[[0,0],[1,1]],'high']]}])
    assert.throws(()=>load(extra),undefined,JSON.stringify(extra));
  const layer=load({lines:[['tram',[[0,0],[1,1]],null]],landforms:[['crater',ring,2]]});
  assert.deepEqual([layer.lines,layer.landforms],[[],[]]);
});
test('mapped ground details never block the runner',()=>{
  const points=[{x:10,z:0},{x:10,z:50}];
  const limits=barriers({details:['rail','bank','culvert','steep'].map(kind=>({kind,points,height:5}))});
  assert.ok(!limits.blocked(10,20));
});
