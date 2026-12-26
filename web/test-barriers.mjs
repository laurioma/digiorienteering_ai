import test from 'node:test';
import assert from 'node:assert/strict';
import {barriers} from './barriers.mjs';
import {osmLayer,demo} from './osm.mjs';

const line=[{x:10,z:0},{x:10,z:100}];
test('swept movement stops at tall fences, slides along them and crosses gates',()=>{
 const b=barriers({fences:[{points:line}],fixtures:[{kind:'gate',x:10,z:20}]});
 assert.ok(b.slide(9.6,10,10.33,10).x<10);
 const hit=b.slide(7,51,13,57);
 assert.ok(hit.x<10&&hit.z>56.9);
 assert.ok(b.slide(7,20,13,20).x>12.9);
 assert.ok(!barriers({fences:[{height:.8,points:line}]}).blocked(10,32));
});
test('deep water blocks while shallow water and crossing cells remain passable',()=>{
 const b=barriers({width:3,height:2,land:{values:[1,4,1,4,5,4],deep:[1,5],cols:3,rows:2}});
 assert.ok(b.blocked(1.5,.5));
 assert.ok(!b.blocked(.5,1.5));
 assert.ok(!b.blocked(1.5,1.5));
 assert.ok(b.slide(.4,.5,2.4,.5).x<1);
});
test('cliff and building edges block across spatial cell boundaries',()=>{
 for(const data of [{details:[{kind:'cliff',points:line,height:4}]},{buildings:[{points:line}]}]){
   const b=barriers(data);
   for(let z=0;z<100;z++)assert.ok(b.blocked(10,z));
   assert.ok(!b.blocked(11,10));
 }
});
test('mapped fixtures, power lines, cliffs, channels, bridge and fence attributes survive import',()=>{
 const {lat,lon}=demo,geometry=[{lat,lon},{lat:lat+.0005,lon}];
 const nodes=[{power:'tower'},{barrier:'gate'},{amenity:'bench'},{highway:'street_lamp'}];
 const ways=[{power:'line'},{natural:'cliff'},{waterway:'river'},{waterway:'ditch'},
   {waterway:'drain',tunnel:'culvert'},{highway:'track',surface:'gravel',bridge:'yes'},
   {barrier:'fence',height:'2',fence_type:'chain_link'}];
 const layer=osmLayer(demo,{elements:[...nodes.map(tags=>({type:'node',lat,lon,tags})),...ways.map(tags=>({type:'way',geometry,tags}))]});
 assert.deepEqual(layer.fixtures.map(p=>p.kind),['pylon','gate','bench','street_lamp']);
 assert.deepEqual(layer.lines.map(l=>l.kind),['line','cliff','water','water','road']);
 assert.equal(layer.lines[2].deep,true);
 assert.equal(layer.lines[3].deep,false);
 assert.equal(layer.lines[4].surface,'gravel');
 assert.equal(layer.lines[4].bridge,true);
 assert.equal(layer.fences[0].height,2);
 assert.equal(layer.fences[0].style,'chain_link');
});
