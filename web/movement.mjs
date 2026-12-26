// Land grid order: forest, open, light green, dense, water, road/path.
const terrain=[1,1,.78,.48,.35,1];
export function speedKmh(surface,walking){
  const factor=terrain[surface]??1;
  if(walking)return 15*factor;
  const boost=surface===5?1.5:surface===1?1.15:1;
  return 35*factor*boost;
}
