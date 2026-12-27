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
// Worlds made with rules 2 have trees that matter. Running into a grown tree or a boulder
// slows the runner and turns the heading a few degrees to the side on which they pass, so
// holding one direction no longer leads to a flag. Trees under 9 m are too thin for that,
// but pushing through their branches is slow.
export const bumps={brush:.55,from:.081,extra:.1,speed:.3,seconds:.6,turn:4*Math.PI/180};
// dx, dz: from the runner to the trunk. mx, mz: unit direction of travel.
// Returns the seconds of slow running and the turn in radians, or null for a glance.
export function bump(dx,dz,mx,mz){
  const d=Math.hypot(dx,dz)||1,head=(dx*mx+dz*mz)/d;
  if(head<=.3)return null;
  const hard=.4+.6*head;
  return {seconds:bumps.seconds*hard,turn:(dx*mz-dz*mx>0?-1:1)*bumps.turn*hard};
}
