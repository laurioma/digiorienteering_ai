import test from 'node:test';
import assert from 'node:assert/strict';
import {clipWay,queryFor,osmLayer,demo,rings} from './osm.mjs';

test('a trail crossing the square with both ends outside is preserved',()=>{
  const [[a,b]]=clipWay([{x:-10,y:2},{x:30,y:2}],20);
  assert.deepEqual(a,{x:0,y:2});
  assert.ok(b.x<20&&b.x>19.99);
  assert.equal(b.y,2);
});
test('leaving and returning creates separate trails without a shortcut',()=>{
  const trails=clipWay([{x:1,y:3},{x:3,y:-5},{x:5,y:3}],10);
  assert.equal(trails.length,2);
  assert.equal(trails[0][1].y,0);
  assert.equal(trails[1][0].y,0);
  assert.deepEqual(clipWay([{x:-1,y:0},{x:-1,y:2}],10),[]);
  assert.deepEqual(clipWay([{x:1,y:2},null,{x:3,y:4}],10),[]);
});
test('Overpass query covers the course with a small margin and rejects arbitrary bounds',()=>{
  const q=queryFor(59.392584,24.690785,500);
  const [s,w,n,e]=q.split('bbox:')[1].split(']')[0].split(',').map(Number);
  assert.ok(s<59.3904&&n>59.3948&&w<24.6865&&e>24.6951);
  assert.ok(n-s<.006&&e-w<.012);
  assert.throws(()=>queryFor(59,25,100000));
  assert.throws(()=>queryFor(91,0,500));
});
test('only mapped tree nodes create trees, woods stay as polygons',()=>{
  const {lat,lon}=demo;
  const geometry=[{lat,lon},{lat:lat+.001,lon},{lat,lon:lon+.001},{lat,lon}];
  const layer=osmLayer(demo,{elements:[
    {type:'way',geometry,tags:{natural:'wood'}},
    {type:'way',geometry,tags:{building:'yes','building:levels':'3'}},
    {type:'node',id:7,lat,lon,tags:{natural:'tree'}}
  ]});
  assert.deepEqual(layer.trees,[{id:7,x:512,y:512}]);
  assert.equal(layer.areas[0].type,0);
  assert.equal(layer.buildings[0].height,9);
});
test('multipart boundaries join reversed edges and ignore incomplete outlines',()=>{
  const [a,b,c,d]=[1,2,3,4].map(lat=>({lat,lon:24}));
  assert.equal(rings([[a,b],[c,b],[c,d,a]])[0].length,5);
  assert.deepEqual(rings([[a,b],[b,c]]),[]);
});
