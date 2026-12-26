import test from 'node:test';
import assert from 'node:assert/strict';
import {speedKmh,frameSteps} from './movement.mjs';

test('roads and open ground are faster than forest, vegetation and water slower',()=>{
  assert.deepEqual([0,1,2,3,4,5].map(speedKmh),[1,1.15,.78,.48,.35,1.5].map(factor=>35*factor));
});

test('slow frames cover the full elapsed time in short steps',()=>{
  for(const seconds of [1/60,.05,.1,.27]){
    const steps=frameSteps(seconds);
    assert.ok(Math.abs(steps.reduce((a,b)=>a+b,0)-seconds)<1e-9);
    assert.ok(steps.every(dt=>dt<=.05+1e-9));
  }
  assert.deepEqual(frameSteps(-1),[]);
  assert.ok(Math.abs(frameSteps(60).reduce((a,b)=>a+b,0)-.5)<1e-9);
});
