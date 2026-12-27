import test from 'node:test';
import assert from 'node:assert/strict';
import {mapView} from './mapview.mjs';

const sheet={width:1024,height:1024},tall={width:360,height:400},wide={width:430,height:230};
const near=(a,b,limit=1e-6)=>assert.ok(Math.abs(a-b)<limit,a+' is not '+b);
// Where a point of the sheet appears, measured from the middle of the window.
const at=(t,p,view)=>{const side=Math.min(view.width,view.height);return [(p.x-.5)*side*t.zoom+t.x,(p.y-.5)*side*t.zoom+t.y]};

test('zooming keeps the point under the fingers in place',()=>{
  const map=mapView(),spot={x:.6,y:.45};
  const before=at(map.settle(tall,sheet),spot,tall),after=at(map.scale(3,...before,tall,sheet),spot,tall);
  near(after[0],before[0]);near(after[1],before[1]);
});
test('the view survives closing the map and turning the phone',()=>{
  const map=mapView(),spot={x:.7,y:.3};
  map.show([spot],.2,tall,sheet);
  const zoom=map.zoom;
  map.settle(wide,sheet);
  assert.equal(map.settle(tall,sheet).zoom,zoom);
  for(const view of [wide,tall]){const [x,y]=at(map.settle(view,sheet),spot,view);near(x,0);near(y,0)}
});
test('a leg fits with a margin, short legs keep some surroundings',()=>{
  const map=mapView(),leg=[{x:.3,y:.6},{x:.5,y:.75}];
  const t=map.show(leg,.1,tall,sheet);
  for(const p of leg){const [x,y]=at(t,p,tall);assert.ok(Math.abs(x)<tall.width/2*.8&&Math.abs(y)<tall.height/2*.8)}
  assert.ok(t.zoom>2);
  assert.ok(map.show([{x:.5,y:.5},{x:.501,y:.5}],.2,tall,sheet).zoom<=5+1e-9);
});
test('the sheet cannot be dragged out of sight',()=>{
  const map=mapView();
  map.scale(4,0,0,tall,sheet);
  const t=map.pan(1e5,-1e5,tall,sheet);
  near(t.x,(360*4-360)/2);near(t.y,-(360*4-400)/2);
  map.fit();
  assert.deepEqual(map.settle(tall,sheet),{zoom:1,x:0,y:0});
});

test('a turned sheet follows the fingers and its corners can be reached',()=>{
 const m=mapView(),view={width:100,height:100},sheet={width:100,height:100},near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' '+b);
 // Facing east: the sheet is turned a quarter to the left and east is up.
 m.turn(-Math.PI/2);
 // Dragging down brings what lies further up, in the east, to the middle.
 let t=m.pan(0,30,view,sheet);near(t.x,-30);near(t.y,0);
 t=m.pan(0,900,view,sheet);near(t.x,-50);
 // Zooming keeps the point under the fingers, here 20 above the middle.
 m.fit();t=m.scale(2,0,-20,view,sheet);near(t.x,-20);near(t.y,0);
 // A leg stays inside whichever way the sheet turns.
 m.fit();t=m.show([{x:.4,y:.4},{x:.6,y:.6}],.1,view,sheet);
 assert.ok(Math.hypot(.2,.2)*100*t.zoom<75);
 m.turn(null);t=m.settle(view,sheet);assert.ok(Math.abs(t.x)<=(t.zoom-1)*50);
});
test('a turned sheet keeps its size and its corners have room beside the window',()=>{
 const m=mapView(),view={width:100,height:100};
 assert.equal(m.overhang(),0);
 for(const degrees of [0,20,45,90,200]){
  const a=degrees*Math.PI/180;m.turn(a);m.fit();
  assert.equal(m.settle(view,view).zoom,1);
  assert.ok(1+2*m.overhang()>=Math.abs(Math.cos(a))+Math.abs(Math.sin(a))-1e-9);
 }
 m.scale(1.5,0,0,view,view);assert.equal(m.overhang(),0);
});
