// Land grid order: forest, open, light green, dense, water, road/path.
const terrain=[1,1,.78,.48,.35,1];
// Split slow frames into short steps so distance keeps up with the race clock.
export function frameSteps(seconds){
  const total=Math.max(0,Math.min(.5,seconds)),count=Math.ceil(total/.05);
  return Array(count).fill(total/count);
}
export function speedKmh(surface){
  const factor=terrain[surface]??1;
  const boost=surface===5?1.5:surface===1?1.15:1;
  return 35*factor*boost;
}
// What new maps get. Published maps with a lower number are offered an update.
export const latestRules=3;
// Worlds made with rules 2 have trees that matter. Running into a grown tree or a boulder
// slows the runner and turns the heading to the side on which they pass, so holding one
// direction no longer leads to a flag. Trees under 9 m turn the runner less and do not
// stop them, but pushing through their branches is slow.
export const bumps={brush:.55,from:.081,extra:.1,speed:.3,seconds:.6,turn:10*Math.PI/180,thin:.5};
// dx, dz: from the runner to the trunk. mx, mz: unit direction of travel.
// Returns the seconds of slow running and the turn in radians, or null for a glance.
export function bump(dx,dz,mx,mz,big=true){
  const d=Math.hypot(dx,dz)||1,head=(dx*mx+dz*mz)/d;
  if(head<=.3)return null;
  const hard=.4+.6*head;
  return {seconds:big?bumps.seconds*hard:0,turn:(dx*mz-dz*mx>0?-1:1)*bumps.turn*hard*(big?1:bumps.thin)};
}
// A jump clears fallen trees only. Fences, walls, cliffs and buildings stop the runner in the
// air as well. Landing costs a moment, so jumping all the way is slower than running.
export const leap={speed:5.4,gravity:16,clear:.45,landing:.3};
// height, rise: metres above the ground and metres a second upwards. Both are 0 on the ground.
export function fly({height,rise},dt){
  const up=height+rise*dt-leap.gravity*dt*dt/2;
  return up>0?{height:up,rise:rise-leap.gravity*dt}:{height:0,rise:0};
}
