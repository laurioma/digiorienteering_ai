import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clock,gap,extra,details,compare,sections,speeds} from './splits.mjs';
import {decodeTrack} from './track.mjs';

const map={controls:2,width:100,height:100};
const run={elapsed:5000,splits:[1000,3000,5000],distance:1234,track:[{x:1,z:2,t:0},{x:3,z:4,t:5000}]};

test('usable run details are kept and the track is encoded',()=>{
  const d=details(run,map);
  assert.deepEqual([d.splits,d.distance,d.points],[run.splits,1234,run.track]);
  assert.deepEqual(decodeTrack(d.track),run.track);
  assert.deepEqual(details({...run,splits:[5000]},{...map,controls:null}).splits,[5000]);
});

test('each unusable detail is dropped without affecting the others',()=>{
  for(const splits of [undefined,'abc',[],[1,5000],[1,2,3,5000],[0,2,5000],[2,2,5000],[3,2,5000],[1,2,4999],[1,2.5,5000],
    [1,NaN,5000],[1,'2',5000],[1,,5000],[1,5000,5000]]){
    const d=details({...run,splits},map);
    assert.equal(d.splits,undefined,String(splits));assert.equal(d.distance,1234);assert.ok(d.track);
  }
  assert.equal(details({elapsed:3000,splits:Array.from({length:3000},(_,i)=>i+1)},{}).splits,undefined);
  for(const distance of [undefined,-1,1.5,NaN,Infinity,'9',2000001])assert.equal(details({...run,distance},map).distance,undefined);
  for(const track of [undefined,[],{length:1},[null],[,{x:1,z:1,t:1}],[{x:101,z:1,t:1}],[{x:1,z:NaN,t:1}],Array(8193).fill({x:1,z:1,t:1})]){
    const d=details({...run,track},map);
    assert.deepEqual([d.points,d.track,d.splits],[undefined,undefined,run.splits]);
  }
  // Without usable times the track can be drawn, but not stored.
  for(const times of [[0,undefined],[2,1],[-1,1],[0,5001]]){
    const d=details({...run,track:times.map(t=>({x:1,z:1,t}))},map);
    assert.equal(d.points.length,2);assert.equal(d.track,undefined);
  }
});

const mari={runner:'Mari',splits:[1000,3000,6000]},jaan={runner:'Jaan',splits:[2000,3000,7000]};

test('legs and places are ranked at every control, and ties share a place',()=>{
  const {rival,size,leads,rows}=compare({splits:[2000,4000,6500]},[jaan,mari]);
  assert.deepEqual([rival.runner,size,leads],['Mari',3,false]);
  assert.deepEqual(rows,[
    {leg:2000,rank:2,behind:1000,total:1000,time:2000,place:2},
    {leg:2000,rank:2,behind:0,total:1000,time:4000,place:3},
    {leg:2500,rank:1,behind:-500,total:500,time:6500,place:2}]);
});

test('the stored run of the same player is replaced, not counted twice',()=>{
  const stored={runner:'Me',splits:[900,1800,2700],mine:true};
  for(const own of [stored,{splits:[1000,4000,6500]}]){
    const c=compare(own,[stored,mari,jaan]);
    assert.deepEqual([c.size,c.rival.runner,c.leads],[3,'Mari',true]);
  }
  assert.equal(compare({splits:[500,600,700]},[mari]).leads,true);
  assert.equal(compare({splits:[1,2,6000]},[mari]).leads,false);
});

test('a single runner has no rival, and runs with another number of controls are ignored',()=>{
  for(const runs of [undefined,[{runner:'Short',splits:[10]}]]){
    const {rival,size,rows}=compare(run,runs);
    assert.deepEqual([rival,size,rows.map(r=>r.leg)],[undefined,1,[1000,2000,2000]]);
  }
});

test('times and differences are formatted',()=>{
  assert.deepEqual([clock(0),clock(65999),clock(3600000)],['0:00.0','1:05.9','60:00.0']);
  assert.deepEqual([gap(0),gap(3450),gap(-3450),gap(59999),gap(-60000)],['0.0','+3.4','−3.4','+59.9','−1:00.0']);
  assert.deepEqual([extra(1234,900),extra(890,900),extra(900,900)],['+37%','−1%','+0%']);
});

test('a track is cut where the controls were punched',()=>{
  const cut=sections([{x:0,z:0,t:0},{x:10,z:0,t:1000},{x:10,z:20,t:3000}],[500,2000,3000]);
  assert.deepEqual(cut.map(part=>part.map(p=>[p.x,p.z])),[[[0,0],[5,0]],[[5,0],[10,0],[10,10]],[[10,10],[10,20]]]);
  // Standing at the start or finish leaves a leg without movement.
  assert.deepEqual(sections([{x:1,z:2,t:0}],[100])[0].map(p=>[p.x,p.z]),[[1,2],[1,2]]);
});
test('legs are measured against the average speed of the run',()=>{
  const route=[[0,0],[100,0],[200,0],[300,0],[300,0]].map(([x,z])=>({x,z}));
  const {rows,worst,kmh}=speeds([10000,40000,55000,60000],route);
  assert.equal(kmh,18);
  assert.deepEqual(rows.map(r=>r.lost),[-10000,10000,-5000,5000]);
  assert.equal(rows.reduce((sum,r)=>sum+r.lost,0),0);
  assert.deepEqual(worst,[1,3]);
  assert.equal(rows[0].kmh,36);
  assert.equal(rows[0].ran,null);
  assert.deepEqual(speeds([5000],route.slice(0,2)).worst,[]);
  assert.ok(speeds([5000],[route[0],route[0]]).rows.every(r=>r.lost===5000));
});
