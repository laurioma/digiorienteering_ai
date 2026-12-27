import test from 'node:test';
import assert from 'node:assert/strict';
import {optedOut,reportTables} from './usage.mjs';

test('browsers that ask not to be tracked are not counted',()=>{
  assert.equal(optedOut({globalPrivacyControl:true}),true);
  assert.equal(optedOut({doNotTrack:'1'}),true);
  assert.equal(optedOut({doNotTrack:'unspecified'}),false);
});
test('an empty report has no broken percentages and a full one adds up',()=>{
  const empty={accounts:1,players:0,courses:0,events:{},days:[],played:[]};
  assert.ok(!JSON.stringify(reportTables(empty)).includes('NaN'));
  const tables=reportTables({...empty,events:{visit:{total:8,people:5,phone:2,member:4,night:0},run:{total:10,people:4,phone:0,member:0,night:3},
    finish:{total:7,people:3,phone:0,member:0,night:0}},played:[{name:'Glehn',runs:10,people:4,finishes:7}]});
  assert.deepEqual(tables[1].rows.slice(0,6).map(r=>r[1]),[5,10,'7 (70%)','30%','25%','50%']);
  assert.deepEqual(tables[2].rows,[['Glehn',10,4,7]]);
});
