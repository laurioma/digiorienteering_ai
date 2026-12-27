import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'fflate';
import {track,trackPath,encodeTrack,decodeTrack,readTrack} from './track.mjs';

test('track samples movement, preserves endpoints and clears on restart',()=>{
 const route=track();
 route.reset(10,20);route.add(10,20,5);route.add(10.1,20,10);
 assert.equal(route.points.length,1);
 route.add(11,21,90);route.add(11.1,21,100,true);route.split(95);route.finish(101);
 assert.deepEqual(route.points,[{x:10,z:20,t:0},{x:11,z:21,t:90},{x:11.1,z:21,t:101}]);
 assert.deepEqual(route.splits,[95,101]);
 assert.equal(trackPath(route.points,100),'M10 80 L11 79 L11.1 79');
 route.reset(5,6);
 assert.deepEqual([route.points,route.splits,route.distance],[[{x:5,z:6,t:0}],[],0]);
});

test('long tracks stay bounded without losing the start, finish or distance',()=>{
 const route=track();
 route.reset(0,0);
 for(let x=1;x<40000;x++)route.add(x,x%2,x);
 route.add(40000,0,40000,true);route.finish(40001);
 assert.ok(route.points.length<=8192);
 assert.deepEqual(route.points[0],{x:0,z:0,t:0});
 assert.deepEqual(route.points.at(-1),{x:40000,z:0,t:40001});
 assert.ok(Math.abs(route.distance-40000*Math.SQRT2)<.01);
});

test('controls punched in one slow frame get increasing times within the finish time',()=>{
 const route=track();
 for(const t of [40,400,400,400])route.split(t);
 route.finish(400);
 assert.deepEqual(route.splits,[40,397,398,399,400]);
});

test('encoded tracks keep decimetres and tenths of a second without drifting',()=>{
 const points=Array.from({length:8192},(_,i)=>({x:500+400*Math.sin(i/97),z:Math.max(0,9000*Math.cos(i/31)),t:i*1234.5}));
 const text=encodeTrack(points),back=decodeTrack(text);
 assert.match(text,/^H4sI[A-Za-z0-9+/]+=*$/);
 assert.ok(text.length<=100000,String(text.length));
 assert.equal(back.length,points.length);
 back.forEach((p,i)=>{
  assert.ok(Math.abs(p.x-points[i].x)<.0501&&Math.abs(p.z-points[i].z)<.0501&&Math.abs(p.t-points[i].t)<=50);
 });
 assert.deepEqual(decodeTrack(encodeTrack([{x:0,z:0,t:0},{x:10000,z:.1,t:86400000},{x:0,z:0,t:86400000}])),
  [{x:0,z:0,t:0},{x:10000,z:.1,t:86400000},{x:0,z:0,t:86400000}]);
 assert.throws(()=>decodeTrack(btoa('nonsense')));
});

test('tracks from other players are checked before use',()=>{
 const map={width:100,height:100},read=points=>readTrack(encodeTrack(points),map,5000);
 const good=[{x:0,z:0,t:0},{x:100,z:100,t:5000}];
 assert.deepEqual(read(good),good);
 for(const bad of [[],[{x:200,z:0,t:0}],[{x:0,z:-5,t:0}],[{x:0,z:0,t:9000}],[{x:0,z:0,t:4000},{x:1,z:1,t:1000}]])assert.equal(read(bad),undefined);
 assert.equal(readTrack('nonsense!',map,5000),undefined);
 // Unpacks to 50 MB: refused by its size, also when it lies about it.
 const bomb=gzipSync(new Uint8Array(5e7)),text=b=>btoa(Array.from(b,v=>String.fromCharCode(v)).join(''));
 assert.equal(readTrack(text(bomb),map,5000),undefined);
 new DataView(bomb.buffer,bomb.byteOffset+bomb.length-4).setUint32(0,1000,true);
 const before=process.memoryUsage().arrayBuffers;
 assert.equal(readTrack(text(bomb),map,5000),undefined);
 assert.ok(process.memoryUsage().arrayBuffers-before<2e7);
});
