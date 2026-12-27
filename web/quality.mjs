const names=['high','medium','low'];
// Every level draws the same mapped objects. Only decoration, light and resolution differ.
export const levels={
 high:{name:'high',ratio:2,shadow:2048,radius:58,soft:2,reach:180,near:[46,105],shrubs:95,tufts:26,detail:2,lamps:6,tile:512,wind:1},
 medium:{name:'medium',ratio:1.5,shadow:1024,radius:42,soft:1,reach:180,near:[30,80],shrubs:65,tufts:13,detail:1,lamps:4,tile:256,wind:1},
 low:{name:'low',ratio:1,shadow:0,radius:0,soft:1,reach:140,near:[16,50],shrubs:36,tufts:0,detail:0,lamps:2,tile:256,wind:0}
};
// Browsers may hide any of these hints. Unknown phones start at medium at most.
export function chooseLevel({gpu='',cores,memory,touch=false,shortSide=Infinity}={}){
 if(/swiftshader|llvmpipe|software|basic render/i.test(gpu))return 'low';
 if(touch&&shortSide<900){
  if(/apple/i.test(gpu))return 'medium';
  if(/apple/i.test(gpu))return 'medium';
  if(memory&&memory<6||cores&&cores<6)return 'low';
  return /mali-(4|t|g[3-6]\d\b)|adreno[^\d]*[3-5]\d\d|powervr/i.test(gpu)?'low':'medium';
 }
 if(cores&&cores<4||memory&&memory<4)return 'low';
 if(touch||/intel|radeon\(?(tm)?\)? (vega|graphics)|mali|adreno/i.test(gpu)&&!/arc/i.test(gpu))return 'medium';
 return cores&&cores<8?'medium':'high';
}
// A slow median means a real problem. Single long frames are ignored.
export function adjustLevel(name,times){
 const sorted=[...times].sort((a,b)=>a-b),median=sorted[sorted.length>>1];
 if(!(median>21))return name;
 return names[Math.min(2,names.indexOf(name)+(median>38?2:1))];
}
// Collects consecutive running frames once and reports a level when it has enough.
export function frameMeter(count=80,skip=15){
 let seen=0,done=false;const times=[];
 return {get done(){return done},add(ms){
  if(done||!(ms>0)||ms>400||seen++<skip)return null;
  times.push(ms);
  if(times.length<count)return null;
  done=true;return times;
 }};
}
