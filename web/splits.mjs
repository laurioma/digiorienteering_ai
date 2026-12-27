import {encodeTrack} from './track.mjs';

export const legs=splits=>splits.map((t,i)=>t-(splits[i-1]??0));
export function clock(ms){
  const s=Math.floor(ms/100);
  return Math.floor(s/600)+':'+String(Math.floor(s/10)%60).padStart(2,'0')+'.'+s%10;
}
export function gap(ms){
  const size=Math.abs(ms),text=size<60000?(Math.floor(size/100)/10).toFixed(1):clock(size);
  return (ms<0?'−':ms>0?'+':'')+text;
}
export function extra(distance,straight){
  const percent=Math.round((distance/straight-1)*100);
  return (percent<0?'−':'+')+Math.abs(percent)+'%';
}

// The game runs in a sandboxed frame. Anything unusable is left out, so the time still counts.
export function details({elapsed,splits,distance,track},{controls,width,height}){
  const list=(a,most)=>Array.isArray(a)&&a.length>0&&a.length<=most?[...a]:null;
  const times=list(splits,1999),points=list(track,8192);
  const valid=times?.every((t,i)=>Number.isSafeInteger(t)&&t>(times[i-1]??0))&&times.at(-1)===elapsed
    &&(!Number.isInteger(controls)||times.length===controls+1);
  const drawn=points?.every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&p.x>=0&&p.x<=width&&p.z>=0&&p.z<=height);
  const timed=drawn&&points.every((p,i)=>Number.isFinite(p.t)&&p.t>=(points[i-1]?.t??0)&&p.t<=elapsed);
  return {splits:valid?times:undefined,points:drawn?points:undefined,track:timed?encodeTrack(points):undefined,
    // 24 hours at full speed is 1260 km.
    distance:Number.isSafeInteger(distance)&&distance>=0&&distance<=2000000?distance:undefined};
}

// Ties share a place.
const place=(values,v)=>1+values.filter(o=>o<v).length;
// `run` replaces the player's stored run in `runs`, so nobody counts twice.
// The rival is the fastest other runner: the winner, unless this player leads.
export function compare(run,runs=[]){
  const total=r=>r.splits.at(-1);
  const rivals=runs.filter(r=>!r.mine&&r.splits.length===run.splits.length).sort((a,b)=>total(a)-total(b));
  const others=rivals.map(r=>legs(r.splits)),rival=rivals[0];
  const best=Math.min(...[run,...runs.filter(r=>r.mine)].map(total));
  return {rival,size:rivals.length+1,leads:!!rival&&best<total(rival),
    rows:legs(run.splits).map((leg,i)=>({leg,rank:place(others.map(o=>o[i]),leg),behind:rival?leg-others[0][i]:0,
      total:rival?run.splits[i]-rival.splits[i]:0,time:run.splits[i],place:place(rivals.map(r=>r.splits[i]),run.splits[i])}))};
}

const apart=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
// The part of the track run on each leg, cut at the punch times.
export function sections(points,splits){
  const at=t=>{
    const i=points.findIndex(p=>p.t>=t),b=points[i];
    if(i<1)return b||points.at(-1);
    const a=points[i-1],part=(t-a.t)/(b.t-a.t);
    return {x:a.x+(b.x-a.x)*part,z:a.z+(b.z-a.z)*part,t};
  };
  return splits.map((end,i)=>{
    const from=splits[i-1]??0;
    return [at(from),...points.filter(p=>p.t>from&&p.t<end),at(end)];
  });
}
// Speed along the straight line of each leg, against the average of the whole run.
// route: the start, the controls and the finish. lost: milliseconds compared with
// running the leg at the average speed. worst: up to three legs that lost over 5%.
export function speeds(splits,route,parts){
  const straight=splits.map((_,i)=>apart(route[i],route[i+1])),length=straight.reduce((a,b)=>a+b,0);
  const each=length?splits.at(-1)/length:0;
  const rows=legs(splits).map((t,i)=>({straight:straight[i],kmh:straight[i]/t*3600,lost:Math.round(t-each*straight[i]),
    ran:parts?parts[i].slice(1).reduce((d,p,j)=>d+apart(parts[i][j],p),0):null}));
  const worst=rows.map((r,i)=>i).filter(i=>rows[i].lost>.05*each*rows[i].straight&&rows[i].lost>=100)
    .sort((a,b)=>rows[b].lost-rows[a].lost).slice(0,3);
  return {rows,worst,kmh:length/splits.at(-1)*3600};
}
