// Land grid order: forest, open, light green, dense, water, road/path.
const terrain=[1,1,.78,.48,.35,1];
// Split slow frames into short steps so distance keeps up with the race clock.
export function frameSteps(seconds){
  const total=Math.max(0,Math.min(.5,seconds)),count=Math.ceil(total/.05);
  return Array(count).fill(total/count);
}
export function speedKmh(surface,walking){
  const factor=terrain[surface]??1;
  if(walking)return 15*factor;
  const boost=surface===5?1.5:surface===1?1.15:1;
  return 35*factor*boost;
}
