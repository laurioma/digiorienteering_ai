import test from 'node:test';
import assert from 'node:assert/strict';
import {describe,overall} from './progress.mjs';

test('the bar follows each step by its weight and never waits for failed ones',()=>{
  const steps=[{weight:3,state:'done'},{weight:4,state:'working',loaded:1,total:4},{weight:2,state:'working',loaded:5,total:null},{weight:1,state:'failed'}];
  assert.equal(overall(steps),.5);
  assert.equal(overall(steps.map(s=>({...s,state:'done'}))),1);
});
test('steps say how far they are',()=>{
  assert.equal(describe({state:'working',unit:'bytes',loaded:2160000,total:4333064}),'2.2 of 4.3 MB');
  assert.equal(describe({state:'working',unit:'bytes',loaded:0,total:null}),'Working…');
  assert.equal(describe({state:'working',unit:'parts',loaded:3,total:14}),'3 of 14');
  assert.equal(describe({state:'failed',note:'Outside Estonia'}),'Outside Estonia');
});
