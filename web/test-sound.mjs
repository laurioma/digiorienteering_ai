import assert from 'node:assert/strict';
import test from 'node:test';
import {pacer,stepSound} from './sound.mjs';

test('Steps follow the distance run, whatever the frame rate',()=>{
 const count=(metres,parts,kmh)=>{const step=pacer();let n=0;for(let i=0;i<parts;i++)if(step(metres/parts,kmh))n++;return n};
 assert.ok(Math.abs(count(200,300,35)-count(200,2000,35))<=1);
 assert.ok(count(200,1000,17)>count(200,1000,52));
 assert.equal(count(0,100,35),0);
});
test('Snow changes the sound of natural ground only',()=>{
 for(const ground of [0,1,2,3,8])assert.deepEqual(stepSound(ground,1),stepSound(0,1));
 for(const ground of [4,5,6,7])assert.deepEqual(stepSound(ground,1),stepSound(ground,0));
 assert.notDeepEqual(stepSound(5,0),stepSound(6,0));
 assert.ok(stepSound(-1,0));
});
