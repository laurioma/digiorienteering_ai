import test from 'node:test';
import assert from 'node:assert/strict';
import {speedKmh,frameSteps} from './movement.mjs';

test('only running gets the road and open ground bonuses',()=>{
  assert.equal(speedKmh(5,false),52.5);
  assert.equal(speedKmh(1,false),40.25);
  for(const [surface,factor] of [1,1,.78,.48,.35,1].entries()){
    assert.equal(speedKmh(surface,true),15*factor);
    if(surface!==1&&surface!==5)assert.equal(speedKmh(surface,false),35*factor);
  }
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
