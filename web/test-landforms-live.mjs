import test from 'node:test';
import assert from 'node:assert/strict';
import {findLandforms,findLandformsAsync} from './landforms.mjs';

// 200 m of ground on a gentle slope, so nothing depends on perfectly flat ground.
const none={buildings:[],roads:[],rails:[],water:[]};
const ground=(cell,shape,cover={})=>{
  const n=200/cell,values=new Float32Array(n*n);
  for(let r=0,i=0;r<n;r++)for(let c=0;c<n;c++)values[i++]=30+.01*(c+.5)*cell+shape((c+.5)*cell,(r+.5)*cell);
  return {width:n,height:n,cell,values,...none,...cover};
};
const mound=(x,z,u,v,height,radius=6)=>height*Math.exp(-((x-u)**2+(z-v)**2)/(2*(radius/2)**2));
const clamp=(v,low,high)=>Math.max(low,Math.min(high,v));
const kinds=({landforms,lines})=>[...landforms,...lines].map(f=>f[0]);
const bounds=points=>[0,1].flatMap(k=>[Math.min(...points.map(p=>p[k])),Math.max(...points.map(p=>p[k]))]);
const hills=(x,z)=>mound(x,z,60,150,2)-mound(x,z,140,50,2)+mound(x,z,140,150,.5);

for(const cell of [1,2]){
  test(`a bump and a pit are found at ${cell} m, a swell is not`,()=>{
    const {landforms,lines}=findLandforms(ground(cell,hills));
    assert.deepEqual(landforms.map(f=>f[0]),['knoll','depression']);
    assert.deepEqual(lines,[]);
    for(const [i,x,z] of [[0,60,150],[1,140,50]]){
      const [,ring,size]=landforms[i],[a,b,c,d]=bounds(ring);
      assert.ok(Math.abs((a+b)/2-x)<1&&Math.abs((c+d)/2-z)<1&&b-a>5&&b-a<14);
      assert.ok(Math.abs(size-1.8)<=.3,`${size}`);
      assert.deepEqual(ring[0],ring.at(-1));
    }
  });
  test(`an earth wall is a bank at ${cell} m, a road or railway embankment is ignored`,()=>{
    const wall=(x,z)=>1.6*clamp((7-Math.abs(z-100))/3,0,1),points=[[-20,100],[220,100]];
    assert.deepEqual([...new Set(kinds(findLandforms(ground(cell,wall))))],['bank']);
    for(const cover of [{roads:[{points,width:6}]},{rails:[{points,width:1.5}]}])
      assert.deepEqual(kinds(findLandforms(ground(cell,wall,cover))),[]);
  });
  test(`a bank has its lower side on the right at ${cell} m`,()=>{
    for(const sign of [1,-1]){
      // Five metres of steep ground running north-south, three metres high.
      const {lines}=findLandforms(ground(cell,x=>sign*clamp((x-100)*.6,-1.5,1.5)));
      assert.equal(lines.length,1);
      const [kind,points,height]=lines[0],a=points[0],b=points.at(-1);
      assert.equal(kind,'steep');
      assert.ok(Math.abs(height-3)<=.5,`${height}`);
      // Walking south keeps the west on the right.
      assert.ok(sign*(a[1]-b[1])>90);
      assert.ok(points.every(p=>Math.abs(p[0]-100-2.5*sign)<2.5));
    }
  });
  test(`a wide hillside is not a bank at ${cell} m`,()=>{
    assert.deepEqual(kinds(findLandforms(ground(cell,x=>clamp((x-100)*.6,-15,15)))),[]);
  });
  test(`a gully is found at ${cell} m, a worn path or ditch is not`,()=>{
    const hollow=(x,z)=>-.1*z-2*Math.exp(-(((x-100)/2.5)**2))*(Math.abs(z-100)<50),points=[[100,40],[100,160]];
    const {lines}=findLandforms(ground(cell,hollow));
    assert.deepEqual(lines.map(l=>l[0]),['gully']);
    const [a,b,c,d]=bounds(lines[0][1]);
    assert.ok(a>97&&b<103&&d-c>80);
    // A ditch is water that goes along its line and back.
    for(const cover of [{roads:[{points,width:1.4}]},{water:[[...points,points[0]]]}])
      assert.ok(!kinds(findLandforms(ground(cell,hollow,cover))).includes('gully'));
  });
}
test('landforms by a house and at the edge of the grid are left out',()=>{
  const house=[[70,145],[80,145],[80,155],[70,155],[70,145]];
  assert.deepEqual(kinds(findLandforms(ground(1,hills,{buildings:[house]}))),['depression']);
  assert.deepEqual(kinds(findLandforms(ground(1,(x,z)=>mound(x,z,4,100,2)))),[]);
});
test('a knoll on an island is kept, its lake is not searched',()=>{
  const square=(x,z,r)=>[[x-r,z-r],[x+r,z-r],[x+r,z+r],[x-r,z+r],[x-r,z-r]],lake=square(60,150,40),island=square(60,150,15);
  for(const [water,kept] of [[[lake],['depression']],[[island,lake],['knoll','depression']],[[island],['depression']]])
    assert.deepEqual(kinds(findLandforms(ground(1,hills,{water}))),kept);
});
test('the paused variant agrees and leaves its input alone',async()=>{
  const input=ground(1,hills),before=input.values.slice();
  let pauses=0;
  assert.deepEqual(await findLandformsAsync(input,()=>{pauses++}),findLandforms(input));
  assert.ok(pauses>3);
  assert.deepEqual(input.values,before);
});
test('grids with missing heights are refused, tiny ones have nothing',()=>{
  const input=ground(1,()=>0);
  assert.throws(()=>findLandforms({...input,width:199}));
  input.values[5]=NaN;
  assert.throws(()=>findLandforms(input));
  assert.deepEqual(findLandforms({width:2,height:2,cell:1,values:new Float32Array(4),...none}),{landforms:[],lines:[]});
});
