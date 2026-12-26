import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {kinds,scatter,treeKind,plants} from './foliage.mjs';

const triangles=g=>(g.index?g.index.count:g.attributes.position.count)/3;
test('Every tree shape gets cheaper with distance and fits its measured size',()=>{
 for(const [name,make] of Object.entries(kinds)){
  const levels=make(),[near,middle,far]=levels.map(triangles);
  assert(near>middle&&middle>far&&far<=30,`${name}: ${near} ${middle} ${far}`);
  for(const geo of levels){
   geo.computeBoundingBox();const {min,max}=geo.boundingBox;
   assert(max.y<1.06&&min.y>0&&Math.max(-min.x,max.x,-min.z,max.z)<1.2,name);
  }
  if(name==='pine'||name==='flat')assert(levels.every(g=>g.boundingBox.min.y>.45),'pines keep a bare lower trunk');
 }
 assert.equal(treeKind(12.5,80,15,true),treeKind(12.5,80,15,true));
 const seen=new Set(Array.from({length:200},(_,i)=>treeKind(i*7.3,i*3.1,14,i%2===0)));
 assert(seen.size>=6);
});

test('Only plants in range are drawn, in one mesh for each distance level',()=>{
 const level={},scene=new T.Scene(),place=scatter(scene),box=new T.BoxGeometry(),material={userData:{reach:{value:0}}};
 place.kind('bush',[box,box],material,()=>[20,60]);
 for(let i=0;i<400;i++)place.add('bush',i,0,new T.Matrix4().makeTranslation(i,0,0),new T.Color());
 place.finish();
 place.update(0,0,level);
 assert.deepEqual(scene.children.filter(m=>m.visible).map(m=>m.count),[20,40]);
 place.update(1,0,level);
 assert.equal(scene.children[0].count,20,'small moves keep the current selection');
 place.update(300,0,level);
 const drawn=scene.children.filter(m=>m.visible);
 assert.deepEqual(drawn.map(m=>m.count),[39,80]);
 assert.equal(drawn[0].instanceMatrix.array[12],281);
 place.update(5000,0,level);
 assert(scene.children.every(m=>!m.visible));
});

test('Trunks keep the collision position and radius',()=>{
 const scene=new T.Scene(),flora=plants(scene,{value:null});
 flora.tree(40,3,25,16,.2,2.5,true,.4);flora.finish();
 flora.update(40,25,{near:[30,80],reach:180,shrubs:60});
 const trunk=scene.children.find(m=>/^Cylinder/.test(m.geometry.type)),m=new T.Matrix4(),p=new T.Vector3();
 trunk.getMatrixAt(0,m);
 const e=m.elements;
 assert(Math.abs(Math.hypot(e[0],e[1],e[2])-.2)<1e-6);
 // At eye height the lean moves the trunk by only a few centimetres.
 p.set(0,(1.7-(16*.37-.4))/(16*.8),0).applyMatrix4(m);
 assert(Math.hypot(p.x-40,p.z+25)<.09,`${p.x} ${p.z}`);
});