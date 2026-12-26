import assert from 'node:assert/strict';
import test from 'node:test';
import {levels,chooseLevel,adjustLevel,frameMeter} from './quality.mjs';
import {snapToTexel,shadowTracker,sunDirection} from './shadows.mjs';

test('Device hints choose a safe quality level',()=>{
 const phone={touch:true,shortSide:390};
 assert.equal(chooseLevel({gpu:'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070, D3D11)',cores:16,memory:8}),'high');
 assert.equal(chooseLevel({gpu:'ANGLE (Intel, Intel(R) UHD Graphics 770, D3D11)',cores:16}),'medium');
 assert.equal(chooseLevel({gpu:'Google SwiftShader',cores:32}),'low');
 assert.equal(chooseLevel({...phone,gpu:'Apple GPU',cores:4}),'medium');
 assert.equal(chooseLevel({...phone,gpu:'Adreno (TM) 740',cores:8,memory:8}),'medium');
 assert.equal(chooseLevel({...phone,gpu:'Mali-G57 MC2',cores:8,memory:8}),'low');
 assert.equal(chooseLevel({...phone,cores:8,memory:4}),'low');
 for(const gpu of ['','Unknown'])assert.notEqual(chooseLevel({...phone,gpu,cores:12,memory:8}),'high');
 assert.equal(levels.low.shadow,0);
 assert(levels.low.ratio<levels.medium.ratio&&levels.medium.ratio<levels.high.ratio);
});

test('Measured frame time lowers quality once and ignores single long frames',()=>{
 assert.equal(adjustLevel('high',[16,17,16,90,16]),'high');
 assert.equal(adjustLevel('high',[25,26,24]),'medium');
 assert.equal(adjustLevel('high',[45,50,60]),'low');
 assert.equal(adjustLevel('low',[90,90]),'low');
});

test('The meter reports exactly one result after its warm-up',()=>{
 const meter=frameMeter(3,2),results=[99,99,30,31,900,32,33,34].map(ms=>meter.add(ms)).filter(Boolean);
 assert.deepEqual(results.map(r=>[...r]),[[30,31,32]]);assert(meter.done);
});

test('Shadow centres move by whole texels and stay close to the runner',()=>{
 const texel=.08,right=snapToTexel({x:0,y:0,z:0},texel).set(0,1,0).cross(sunDirection).normalize();
 for(let i=0;i<50;i++){
  const p={x:100+i*.37,y:12+i*.05,z:-200+i*.21},q=snapToTexel(p,texel);
  const steps=q.dot(right)/texel;
  assert(Math.abs(steps-Math.round(steps))<1e-6);
  assert(q.distanceTo(p)<texel);
 }
 const follow=shadowTracker(40,1000);
 assert(follow({x:0,y:0,z:0}));
 assert.equal(follow({x:3,y:0,z:3}),null,'small moves reuse the shadow map');
 assert(follow({x:9,y:0,z:3}));
});