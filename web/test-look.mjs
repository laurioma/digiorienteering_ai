import assert from 'node:assert/strict';
import test from 'node:test';
import {moodOf,seasonNow,seasons,weathers} from './look.mjs';
import {aimSun,sunDirection,snapToTexel} from './shadows.mjs';

test('The season follows the calendar on both sides of the equator and not in the tropics',()=>{
 const at=(month,lat)=>seasonNow(new Date(2026,month-1,15),lat);
 assert.deepEqual([1,3,4,9,10,11,12].map(m=>at(m,59)),['winter','winter','summer','summer','autumn','autumn','winter']);
 assert.deepEqual([1,7,12].map(m=>at(m,-45)),['summer','winter','summer']);
 assert.equal(at(12,10),'summer');
});
test('No season or weather lets anyone see further than another',()=>{
 const haze=seasons.flatMap(s=>weathers.map(w=>moodOf(s,w).density));
 assert.equal(new Set(haze).size,1);
 assert.equal(moodOf('unknown'),moodOf('summer'));
 assert.equal(moodOf('unknown','cloudy'),moodOf('summer','cloudy'));
});
test('Only a sunny sky has a sun, and it is on screen when looking ahead',()=>{
 // Half the field of view is 34.5 degrees and runners look 3 degrees down.
 for(const s of seasons)assert(!moodOf(s).overcast&&moodOf(s,'sunny')===moodOf(s)&&moodOf(s).sun[3]<29&&moodOf(s,'cloudy').overcast);
});
test('The sun turns with the season and shadows still move by whole texels',()=>{
 for(const [direction,height,east,south] of [[90,30,1,0],[180,10,0,1],[285,12,-1,-1]]){
  aimSun(direction,height);
  assert(Math.abs(sunDirection.length()-1)<1e-9&&Math.abs(sunDirection.y-Math.sin(height*Math.PI/180))<1e-9);
  if(east)assert.equal(Math.sign(sunDirection.x),east);
  if(south)assert.equal(Math.sign(sunDirection.z),south);
  assert(snapToTexel({x:7,y:3,z:-9},.1).distanceTo({x:7,y:3,z:-9})<.1);
 }
 aimSun(205,46);
});
