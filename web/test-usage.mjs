import test from 'node:test';
import assert from 'node:assert/strict';
import {optedOut} from './usage.mjs';
import {summary,everyDay} from './report.mjs';

test('browsers that ask not to be tracked are not counted',()=>{
  assert.equal(optedOut({globalPrivacyControl:true}),true);
  assert.equal(optedOut({doNotTrack:'1'}),true);
  assert.equal(optedOut({doNotTrack:'unspecified'}),false);
});
test('an empty report has no broken percentages and a full one adds up',()=>{
  const empty={accounts:1,players:0,courses:0,events:{}};
  assert.ok(!JSON.stringify(summary(empty)).includes('NaN'));
  const rows=summary({...empty,events:{visit:{total:8,people:5,phone:2,member:4,night:0},run:{total:10,people:4,phone:0,member:0,night:3},
    finish:{total:7,people:3,phone:0,member:0,night:0}}});
  assert.deepEqual(rows.slice(0,5).map(r=>r[1]),[5,10,'7 (70%)','30%','25%']);
});
test('quiet days are filled in, also across a new year',()=>{
  const days=everyDay({today:'2027-01-01',days:[{day:'2026-12-31',visitors:2,runs:3,finishes:1}]},3);
  assert.deepEqual(days.map(d=>[d.day,d.runs]),[['2026-12-30',0],['2026-12-31',3],['2027-01-01',0]]);
});
