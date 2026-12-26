import test from 'node:test';
import assert from 'node:assert/strict';
import {speedKmh} from './movement.mjs';

test('only running gets the road and open ground bonuses',()=>{
  assert.equal(speedKmh(5,false),52.5);
  assert.equal(speedKmh(1,false),40.25);
  for(const [surface,factor] of [1,1,.78,.48,.35,1].entries()){
    assert.equal(speedKmh(surface,true),15*factor);
    if(surface!==1&&surface!==5)assert.equal(speedKmh(surface,false),35*factor);
  }
});
