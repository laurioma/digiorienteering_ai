import {test} from 'node:test';
import assert from 'node:assert/strict';
import {track,trackPath} from './track.mjs';

test('track samples movement, preserves endpoints and clears on restart',()=>{
 const route=track();
 route.reset(10,20);route.add(10,20);route.add(10.1,20);
 assert.equal(route.points.length,1);
 route.add(11,21);route.add(11.1,21,true);
 assert.deepEqual(route.points,[{x:10,z:20},{x:11,z:21},{x:11.1,z:21}]);
 assert.equal(trackPath(route.points,100),'M10 80 L11 79 L11.1 79');
 route.reset(5,6);
 assert.deepEqual(route.points,[{x:5,z:6}]);
});

test('long tracks stay bounded without losing the start or finish',()=>{
 const route=track();
 route.reset(0,0);
 for(let x=1;x<40000;x++)route.add(x,0);
 route.add(40000,0,true);
 assert.ok(route.points.length<=8192);
 assert.deepEqual(route.points[0],{x:0,z:0});
 assert.deepEqual(route.points.at(-1),{x:40000,z:0});
});
