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
export function lineLength(points){
  let sum=0;
  for(let i=1;i<points.length;i++)sum+=Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y);
  return sum;
}

// Remove the part of a line inside a circle.
export function cutCircle(points,centre,radius){
  const parts=[];
  let part=[];
  const flush=()=>{if(part.length>1)parts.push(part);part=[]};
  points.forEach((b,i)=>{
    if(i){
      const a=points[i-1],dx=b.x-a.x,dy=b.y-a.y,u=a.x-centre.x,v=a.y-centre.y,l=dx*dx+dy*dy||1;
      const m=-(u*dx+v*dy)/l,d=m*m-(u*u+v*v-radius*radius)/l;
      if(d>0){
        const at=t=>({x:a.x+dx*t,y:a.y+dy*t}),from=m-Math.sqrt(d),to=m+Math.sqrt(d);
        if(from>0&&from<1)part.push(at(from));
        if(from<1&&to>0)flush();
        if(to>0&&to<1)part.push(at(to));
      }
    }
    if(Math.hypot(b.x-centre.x,b.y-centre.y)>=radius)part.push(b);
  });
  flush();
  return parts;
}

// Hash line segments into square cells. Searches must stay within one cell size.
export function segmentIndex(cell){
  const cells=new Map(),key=(u,v)=>u*65536+v;
  function add(points,radius=0,owner=points){
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
      if(!length)continue;
      const s={x:a.x,y:a.y,dx,dy,length,radius,owner},n=Math.ceil(length/cell);
      let last=new Set();
      for(let j=0;j<n;j++){
        const seen=new Set();
        const x=[a.x+dx*j/n,a.x+dx*(j+1)/n],y=[a.y+dy*j/n,a.y+dy*(j+1)/n];
        for(let u=Math.floor(Math.min(...x)/cell);u<=Math.floor(Math.max(...x)/cell);u++)
          for(let v=Math.floor(Math.min(...y)/cell);v<=Math.floor(Math.max(...y)/cell);v++){
            const id=key(u,v);
            seen.add(id);
            if(last.has(id))continue;
            if(cells.has(id))cells.get(id).push(s);else cells.set(id,[s]);
          }
        last=seen;
      }
    }
  }
  // Nearest point within a limit, measured from the edge of wide lines. A unit
  // direction restricts the search to lines running roughly the same way.
  function nearest(p,limit,direction,skip){
    let best=null,distance=limit;
    const u=Math.floor(p.x/cell),v=Math.floor(p.y/cell);
    for(let i=u-1;i<=u+1;i++)for(let j=v-1;j<=v+1;j++){
      const list=cells.get(key(i,j));
      if(list)for(const s of list){
        if(s.owner===skip||direction&&Math.abs(s.dx*direction.x+s.dy*direction.y)<.8*s.length)continue;
        const t=Math.max(0,Math.min(1,((p.x-s.x)*s.dx+(p.y-s.y)*s.dy)/(s.length*s.length)));
        const x=s.x+t*s.dx,y=s.y+t*s.dy,d=Math.max(0,Math.hypot(p.x-x,p.y-y)-s.radius);
        if(d<distance||!best&&d<=distance){distance=d;best={x,y,distance:d,angle:Math.atan2(s.dy,s.dx)}}
      }
    }
    return best;
  }
  return {add,nearest};
}

// Return the stretches of a line that no indexed line already follows. What is
// left over between two covered stretches is usually the same feature drawn
// differently, so it must also move clearly apart. All distances in one unit.
export function uncovered(points,index,{limit,step,bridge,shortest}){
  const samples=[{...points[0],vertex:true}];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/step));
    for(let j=1;j<=n;j++)samples.push({x:a.x+(b.x-a.x)*j/n,y:a.y+(b.y-a.y)*j/n,vertex:j===n});
  }
  const runs=[];
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i],p=samples[Math.max(0,i-3)],q=samples[Math.min(samples.length-1,i+2)];
    const length=Math.hypot(q.x-p.x,q.y-p.y)||1;
    const near=index.nearest({x:(a.x+b.x)/2,y:(a.y+b.y)/2},2*limit,{x:(q.x-p.x)/length,y:(q.y-p.y)/length});
    const taken=!!near&&near.distance<limit,apart=!near||near.distance>1.75*limit;
    const run=runs.at(-1),d=Math.hypot(b.x-a.x,b.y-a.y);
    if(run?.taken===taken){run.to=i;run.length+=d;run.apart||=apart}
    else runs.push({taken,apart,from:i-1,to:i,length:d});
  }
  // A brief contact, such as a crossing, does not break a new line in two.
  const joined=[];
  runs.forEach((run,i)=>{
    const taken=run.taken&&!(run.length<=bridge&&i&&i<runs.length-1);
    const last=joined.at(-1);
    if(last&&last.taken===taken){last.to=run.to;last.length+=run.length;last.apart||=!run.taken&&run.apart}
    else joined.push({...run,taken});
  });
  const end=samples.length-1;
  return joined.filter(r=>{
    const cuts=(r.from>0)+(r.to<end);
    return !r.taken&&r.length>=shortest*(cuts?1.6:1)&&(cuts<2||r.apart);
  }).map(r=>
    samples.slice(r.from,r.to+1).filter((p,i,a)=>!i||i===a.length-1||p.vertex).map(({x,y})=>({x,y})));
}
