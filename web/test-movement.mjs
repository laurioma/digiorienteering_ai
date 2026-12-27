import test from 'node:test';
import assert from 'node:assert/strict';
import {speedKmh,frameSteps,bump,bumps} from './movement.mjs';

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
test('a bump turns the runner to the side on which they pass the tree',()=>{
  // Running north, a tree ahead and slightly to the right turns the heading left.
  const right=bump(.1,.4,0,1),left=bump(-.1,.4,0,1),centre=bump(0,.4,0,1);
  assert.ok(right.turn<0&&left.turn>0&&Math.abs(right.turn+left.turn)<1e-12);
  assert.ok(centre.seconds>right.seconds&&centre.seconds<=bumps.seconds+1e-9);
  // A thin tree turns less and does not slow.
  const thin=bump(.1,.4,0,1,false);
  assert.ok(thin.seconds===0&&thin.turn<0&&thin.turn>right.turn);
  // Running east, a tree ahead and to the south, on the right.
  assert.ok(bump(.4,-.1,1,0).turn<0);
  assert.equal(bump(.4,.05,0,1),null);
  assert.equal(bump(0,-.4,0,1),null);
});
