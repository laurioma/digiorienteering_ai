import test from 'node:test';
import assert from 'node:assert/strict';
import {symbols,lineWidth,sheet,baseOrder,inkOrder} from './symbols.mjs';
import {roadSymbol,lineSymbol,barrierSymbol,coverSymbol} from './paper.mjs';
import {contours,landformSymbols} from './relief.mjs';
import {cutCircle} from './geometry.mjs';
import {courseSizes,drawCourse} from './course.mjs';
import {barriers} from './barriers.mjs';
import {compose,layerAreas} from './layers.mjs';
import {osmLayer,demo} from './osm.mjs';

const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.06,actual+' is not '+expected);
test('symbol sizes follow ISSprOM at 500 m and ISOM on wider sheets',()=>{
  // Pixels at 500 m, 1 km and 2 km, raised to the thinnest legible line.
  for(const [id,...expected] of [[101,1.7,2.2,1.2],[102,2.5,3.8,1.9],[503,2.9,5.4,2.7],[506,2.2,2.8,1.4],
    [518,3.3,3.8,2.2],[516,1.7,2.2,1.5],[201,4.1,5.4,2.7],[305,1.7,2.8,1.5]])
    [500,1000,2000].forEach((metres,i)=>near(lineWidth(id,metres),expected[i]));
  [500,1000,2000].forEach((metres,i)=>{
    const {radius,line}=courseSizes(metres);
    near(2*radius,[49.2,76.8,38.4][i]);near(line,[2.9,5.4,2.7][i]);
    assert.ok(lineWidth(518,metres)>lineWidth(516,metres)&&lineWidth(201,metres)>lineWidth(202,metres));
  });
  assert.deepEqual([500,1000,2000].map(m=>[sheet(m).scale,sheet(m).interval]),[[4000,2.5],[10000,2.5],[15000,5]]);
  for(const id of [...baseOrder,...inkOrder].flat())if(id!=='cover')assert.ok(symbols[id],id);
});
test('objects map to their specification symbols',()=>{
  const road=(highway,surface,width,more)=>roadSymbol({highway,surface,width,...more},1000);
  assert.deepEqual([road('primary','paved',5),road('residential','paved',5),road('track','gravel',2.5),
    road('footway','trail',1.4),road('path','trail',1.4),road('path','trail',1.4,{faint:true}),road('steps','steps',1.4)],
    ['502','503','504','505','506','507','532']);
  assert.deepEqual([roadSymbol({type:'road',width:7,surface:'paved'},2000),roadSymbol({type:'path',width:1.4},500)],['502','506']);
  assert.deepEqual([roadSymbol({highway:'residential',surface:'paved',width:5},500),roadSymbol({highway:'track',surface:'gravel',width:2.5},500)],['501.s','505.s']);
  assert.deepEqual([{kind:'water',deep:true},{kind:'water',width:3},{kind:'water',width:1},{kind:'rail'},{kind:'steep'},{kind:'bank'},
    {kind:'gully',height:1.2},{kind:'gully',height:.7},{kind:'gully',height:.3},{kind:'culvert'}].map(l=>lineSymbol(l,1000)),
    ['301.line','304','305','509','104','105','107','108',null,null]);
  assert.deepEqual([{type:2,kind:'heath'},{type:2,kind:'wetland'},{type:3},{type:1,kind:'farmland'},{type:1,cover:'yard'},{type:2},{type:1,rough:true}].map(coverSymbol),
    ['403','308','408','412','520','406','403']);
});
test('a barrier has an uncrossable symbol exactly when the game blocks it',()=>{
  const points=[{x:10,z:0},{x:10,z:50}];
  for(const height of [undefined,.8,1.19,1.2,2]){
    const solid=barriers({fences:[{points,height}]}).blocked(10,20);
    assert.equal(barrierSymbol({kind:'Piirdeaed',height}),solid?'518':'516');
    assert.equal(barrierSymbol({kind:'Müür',height}),solid?'515':'513');
  }
  for(const height of [.8,1.2])
    assert.equal(lineSymbol({kind:'cliff',height},500)==='201',barriers({details:[{kind:'cliff',points,height}]}).blocked(10,20));
});
test('a gate opens its fence without shortening the ends',()=>{
  for(const middle of [[],[{x:10,y:0}]]){
    const parts=cutCircle([{x:0,y:0},...middle,{x:20,y:0}],{x:10,y:0},2);
    assert.deepEqual(parts.map(l=>l.map(p=>Math.round(p.x*1e6)/1e6)),[[0,8],[12,20]]);
  }
  const line=[{x:0,y:5},{x:20,y:5}];
  assert.deepEqual(cutCircle(line,{x:10,y:0},2),[line]);
});
test('only hollows get slope lines, pointing inwards, and small landforms become points',()=>{
  const n=101,bowl=sign=>({cols:n,rows:n,values:Array.from({length:n*n},(_,p)=>30-sign*Math.hypot(p%n-50,Math.floor(p/n)-50)/2)});
  const ring=g=>contours(g,2.5,[],15).find(l=>l.closed&&Math.abs(l.level-30)===5);
  assert.equal(ring(bowl(1)).slopes,undefined);
  const [[p,d]]=ring(bowl(-1)).slopes;
  assert.ok((512-p.x)*d.x+(512-p.y)*d.y>0);
  const square=(size,kind,r)=>({kind,size,points:[[-r,-r],[r,-r],[r,r],[-r,r],[-r,-r]].map(([x,y])=>({x:100+x,y:100+y}))});
  const flat={cols:2,rows:2,values:[1,1,1,1]},ids=(f,metres)=>landformSymbols([f],[],flat,metres).map(([id])=>id);
  assert.deepEqual(ids(square(1.2,'knoll',5),1000),['109']);
  assert.deepEqual(ids(square(1.2,'depression',5),1000),['111']);
  assert.deepEqual(ids(square(.8,'knoll',5),1000),[]);
  assert.deepEqual(ids(square(.8,'knoll',5),500),['109']);
  assert.deepEqual(ids(square(1.2,'depression',40),1000),['103','101.1']);
  assert.deepEqual(ids(square(1.2,'depression',40),2000),['111']);
});

// Record drawing calls. compose() creates the map, ink, movement mask and ground.
function recorded(area,layers){
  const canvases=[];
  globalThis.document={createElement(){
    const calls=[],state={};
    const c=new Proxy({},{set:(_,k,v)=>(state[k]=v,true),get:(_,k)=>k==='getImageData'?()=>({data:new Uint8ClampedArray(4*1024*1024)}):
      (...args)=>{if(k==='fill'||k==='stroke')calls.push([k,k==='fill'?state.fillStyle:state.strokeStyle,k==='stroke'?state.lineWidth:0]);return {width:9}}});
    const canvas={getContext:()=>c,calls};canvases.push(canvas);return canvas;
  }};
  try{return {scene:compose(area,layers),mask:canvases[2].calls,map:canvases[0].calls}}finally{delete globalThis.document}
}
test('symbols never reach the movement mask, which keeps true widths',()=>{
  const {lat,lon}=demo,line=[{lat,lon:lon-.001},{lat,lon:lon+.001}],ring=[...line,{lat:lat+.001,lon},line[0]];
  const way=(tags,geometry=line)=>({type:'way',geometry,tags});
  const osm=osmLayer(demo,{elements:[way({highway:'residential'}),way({highway:'path'}),way({waterway:'ditch'}),way({barrier:'fence'}),
    way({natural:'cliff'}),way({power:'line'}),way({natural:'heath'},ring),way({natural:'scrub'},ring),way({building:'yes'},ring)]});
  const survey={lines:['rail','bank','steep','gully','clearing'].map(kind=>({kind,height:2,points:[{x:1,y:1},{x:90,y:90}]}))};
  const {mask}=recorded(demo,[osm,survey]),k=1024/500;
  assert.deepEqual(mask,[['fill','#00ff00',0],['fill','#ffff00',0],['stroke','#0000ff',k],['stroke','#ff00ff',5*k],['stroke','#ff00ff',1.4*k],['fill','#00ffff',0]]);
});
test('woods inside a park stay forest on the map and in the movement mask',()=>{
  const {lat,lon}=demo,ring=[{lat,lon},{lat:lat+.001,lon},{lat,lon:lon+.001},{lat,lon}];
  const way=tags=>({type:'way',geometry:ring,tags});
  const osm=osmLayer(demo,{elements:[way({natural:'wood'}),way({leisure:'park'}),way({landuse:'meadow'})]});
  assert.deepEqual(osm.areas.map(f=>f.type),[0,1,1]);
  const {parks,mapped}=layerAreas(osm.areas);
  assert.deepEqual([parks.length,mapped.map(f=>f.type)],[1,[0,1]]);
  const park=recorded(demo,[{...osm,areas:osm.areas.slice(0,2)}]);
  assert.deepEqual(park.mask.map(c=>c[1]),['#ff0000','#000000']);
  assert.deepEqual(park.map.map(c=>c[1]),[symbols[401].area,symbols[405].area]);
  // Surveyed woods also show through a park, but not through other OSM areas.
  assert.deepEqual(recorded(demo,[{areas:osm.areas.slice(1,2)},{areas:[{type:0,cover:'forest',rings:osm.areas[0].rings??[osm.areas[0].points]}]}]).mask.map(c=>c[1]),['#ff0000','#000000']);
});
test('the course is drawn below the ink and numbers avoid the legs',()=>{
  const order=[],texts=[];
  const c=new Proxy({},{set:()=>true,get:(_,k)=>(...a)=>{if(k==='drawImage'||k==='fillText')order.push(k);if(k==='fillText')texts.push(a);return {width:30}}});
  drawCourse(c,{course:[{x:100,y:100},{x:300,y:300},{x:500,y:100}],box:{x:0,y:0,w:1024,h:1024},metres:500,ink:{}});
  assert.deepEqual(order,['drawImage','fillText']);
  const [,x,y]=texts[0];
  assert.ok(Math.abs(x-300)+Math.abs(y-300)>20);
});
