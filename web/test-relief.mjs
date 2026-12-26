import test from 'node:test';
import assert from 'node:assert/strict';
import {trace} from './relief.mjs';
import {surveyLayer} from './survey.mjs';
import {cropSurvey} from './keskus.mjs';
import {region,cmAt,empty,area} from './survey-fixture.mjs';

test('two kilometre areas keep the two metre terrain, smaller ones 501 nodes',()=>{
  const data=region();
  for(const metres of [500,1000,2000]){
    const pack=cropSurvey(area(metres),data),n=metres===2000?1001:501,low=1050-metres/2;
    assert.equal(pack.cm.length,n*n);
    for(const [col,row] of [[0,0],[n-1,0],[7,n-2],[n-1,n-1]])
      assert.ok(Math.abs(pack.cm[row*n+col]-cmAt(low+col*metres/(n-1),low+row*metres/(n-1)))<=1);
    assert.equal(surveyLayer(area(metres),pack,empty()).elevation.cols,n);
  }
});
test('older sessions with 501 nodes across two kilometres still open',()=>{
  const pack=cropSurvey(area(1000),region());
  assert.equal(surveyLayer(area(2000),{...pack,area:[59.39038,24.67894,2000]},empty()).elevation.cols,501);
  assert.throws(()=>surveyLayer(area(1000),{...pack,cm:Array(1001**2).fill(0)},empty()));
});
test('contours join into complete lines',()=>{
  const n=101,values=[];
  for(let j=0;j<n;j++)for(let i=0;i<n;i++)values.push(30-Math.hypot(i-50,j-50)/2);
  const lines=trace({cols:n,rows:n,values},2.5);
  const ring=lines.filter(l=>l.level===20);
  assert.equal(ring.length,1);
  assert.ok(ring[0].closed);
  assert.ok(ring[0].points.every(([x,y])=>Math.abs(Math.hypot(x-50,y-50)-20)<.1));
  assert.ok(lines.some(l=>!l.closed));
});
