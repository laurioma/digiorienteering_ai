import test from 'node:test';
import assert from 'node:assert/strict';
import {woodland,thickets,standAt} from './woodland.mjs';

// Forest with an open strip in the west and a path across the middle.
function world(extra={}){
  const values=Array.from({length:512*512},(_,i)=>i%512<100?1:Math.abs(Math.floor(i/512)-256)<2?5:0);
  return {width:500,height:500,centre:{},land:{cols:512,rows:512,values},trees:[],features:[],
    spawn:{x:200,z:100},controls:[{x:300,z:300}],...extra};
}
test('mapped forest without a survey is filled at a natural density, off paths and flags',()=>{
  const trees=woodland(world()),forest=500*500*412/512;
  assert.ok(forest/trees.length>52&&forest/trees.length<68,String(forest/trees.length));
  assert.ok(trees.every(t=>t.x>98&&Math.abs(t.z-250)>1.3));
  assert.ok(trees.every(t=>Math.hypot(t.x-200,t.z-100)>=2.5&&Math.hypot(t.x-300,t.z-300)>=2.5));
  assert.ok(trees.every(t=>t.height>=12&&t.height<=25&&t.crown>3&&t.crown<12));
  const conifers=trees.filter(t=>t.conifer).length/trees.length;
  assert.ok(conifers>.6&&conifers<.74,String(conifers));
  assert.deepEqual(woodland(world()),trees);
});
test('mapped trees keep their place and surveyed or imported worlds are left alone',()=>{
  const mapped=woodland(world({trees:[{x:400,z:100}]}));
  assert.ok(mapped.length&&mapped.every(t=>Math.hypot(t.x-400,t.z-100)>=4));
  assert.deepEqual(woodland(world({trees:[{x:400,z:100,height:20,crown:6}]})),[]);
  assert.deepEqual(woodland(world({centre:undefined})),[]);
});
test('large forests stay within the tree limit',()=>{
  const count=woodland(world(),1000).length;
  assert.ok(count>700&&count<=1100,String(count));
});
test('dense growth is filled with bushes, off paths, flags and other ground',()=>{
  const values=Array.from({length:512*512},(_,i)=>i%512<256?1:Math.abs(Math.floor(i/512)-256)<2?5:3);
  const scrub=world({land:{cols:512,rows:512,values}}),bushes=thickets(scrub),area=500*250;
  assert.ok(area/bushes.length>8.5&&area/bushes.length<10,String(area/bushes.length));
  assert.ok(bushes.every(b=>b.x>250.9&&Math.abs(b.z-250)>1&&b.height>=1&&b.height<=2.5));
  assert.ok(bushes.every(b=>Math.hypot(b.x-300,b.z-300)>=2.5));
  assert.deepEqual(thickets(scrub),bushes);
  assert.ok(thickets(scrub,2000).length<=2200);
  assert.deepEqual(thickets(world()),[]);
});
test('measured heights decide where trees stand and how tall they are',()=>{
  // Tall forest in the north, a clearing in the south and one tree on the open strip.
  const cols=100,values=Array.from({length:cols*cols},(_,i)=>i>=5000&&i%cols>=20?20:0);
  values[10*cols+5]=9;
  const trees=woodland(world({canopy:{cell:5,cols,rows:cols,values}}));
  const forest=trees.filter(t=>t.x>100),open=trees.filter(t=>t.x<97);
  // One tall tree per 19 m² and young ones between them. The clearing only has saplings.
  const grown=forest.filter(t=>t.height>10&&t.z>=250),young=forest.filter(t=>t.height<=10&&t.z>=250),area=400*250;
  assert.ok(grown.every(t=>t.height>=17&&t.height<=23)&&young.every(t=>t.height>=1.2&&t.height<=5.8));
  assert.ok(forest.filter(t=>t.z<250).every(t=>t.height<=3));
  assert.ok(area/grown.length>17&&area/grown.length<24,String(area/grown.length));
  assert.ok(young.length>area/80&&young.length<area/20,String(young.length));
  assert.equal(open.length,1);
  assert.ok(Math.hypot(open[0].x-27.5,open[0].z-52.5)<2&&open[0].height>7&&open[0].height<11);
});
test('registered stands decide the species',()=>{
  const ring=(x0,x1)=>[[x0,0],[x1,0],[x1,500],[x0,500]].map(([x,z])=>({x,z}));
  const stands=[{species:'MA',age:110,rings:[ring(100,300)]},{species:'LM',age:80,rings:[ring(300,450)]}];
  assert.equal(standAt(stands)(50,50),undefined);
  const trees=woodland(world({stands})),share=(from,to,code)=>{
    const some=trees.filter(t=>t.x>from&&t.x<to);return some.filter(t=>t.species===code).length/some.length;
  };
  assert.ok(share(101,299,'MA')>.8&&share(301,449,'LM')>.75);
  assert.ok(trees.filter(t=>t.species==='MA').every(t=>t.conifer)&&trees.filter(t=>t.x>450).every(t=>!t.species));
});
test('stands with more trunks and low forest are denser, even where the map is green',()=>{
  const cols=100,ring=[[0,0],[500,0],[500,500],[0,500]].map(([x,z])=>({x,z}));
  const of=(top,stands,type=0,floor=0)=>woodland(world({stands,canopy:{cell:5,cols,rows:cols,values:Array(cols*cols).fill(top)},
    land:{cols:512,rows:512,values:Array(512*512).fill(type)},ground:{cols:512,rows:512,values:Array(512*512).fill(floor)}}));
  const stand=room=>[{species:'KU',age:40,room,rings:[ring]}],grown=list=>list.filter(t=>t.height>10).length;
  assert.ok(grown(of(18,stand(9)))>1.6*grown(of(18,stand(0))));
  assert.ok(Math.abs(grown(of(18,stand(40)))/grown(of(18,stand(0)))-1)<.05);
  assert.ok(grown(of(18,stand(0),2,2))>2.4*grown(of(18,undefined,2,2)));
  const bog=of(4,undefined,2,9);
  assert.ok(bog.length>25e4/20&&bog.every(t=>t.species==='MA'&&t.height<6),String(bog.length));
});
test('trees in bogs and stony forest grow wild, those in parks do not',()=>{
  const cols=100,canopy={cell:5,cols,rows:cols,values:Array(cols*cols).fill(16)},values=Array(512*512).fill(2);
  const of=floor=>woodland(world({canopy,land:{cols:512,rows:512,values},ground:{cols:512,rows:512,values:Array(512*512).fill(floor)}}));
  const conifers=list=>list.filter(t=>t.conifer).length/list.length;
  assert.ok(conifers(of(9))>.55&&conifers(of(0))>.55&&conifers(of(2))<.3);
});
