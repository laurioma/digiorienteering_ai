// Geometry shared by the survey adapters. Clipping works on [x, z, ...] arrays in
// metres, everything else on {x, y} points in north-up editor coordinates.
export function clipLine(points,size){
  const parts=[];
  let part;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    let lo=0,hi=1;
    for(const k of [0,1]){
      const d=b[k]-a[k];
      if(!d){if(a[k]<0||a[k]>size)hi=-1;continue}
      const t=-a[k]/d,u=(size-a[k])/d;
      lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
    }
    if(lo>=hi){part=null;continue}
    const at=t=>t===0?a:t===1?b:[0,1].map(k=>Math.max(0,Math.min(size,a[k]+(b[k]-a[k])*t)));
    if(!part||lo>0){part=[at(lo)];parts.push(part)}
    part.push(at(hi));
    if(hi<1)part=null;
  }
  return parts;
}
// Sutherland-Hodgman against the square. A concave ring may keep zero-width
// links along the map edge, which neither fill nor area notices.
export function clipRing(ring,size){
  if(ring.every(p=>p[0]>=0&&p[1]>=0&&p[0]<=size&&p[1]<=size))return ring;
  let points=ring;
  for(const k of [0,1])for(const side of [0,size]){
    const inside=p=>side?p[k]<=side:p[k]>=0,result=[];
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      if(inside(a)!==inside(b)){
        const t=(side-a[k])/(b[k]-a[k]),p=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
        p[k]=side;result.push(p);
      }
      if(inside(b))result.push(b);
    }
    if(result.length<3)return [];
    if(result[0][0]!==result.at(-1)[0]||result[0][1]!==result.at(-1)[1])result.push(result[0]);
    points=result;
  }
  return points.length<4?[]:points;
}
export function ringArea(ring){
  let sum=0;
  for(let i=1;i<ring.length;i++)sum+=ring[i-1][0]*ring[i][1]-ring[i][0]*ring[i-1][1];
  return Math.abs(sum)/2;
}
