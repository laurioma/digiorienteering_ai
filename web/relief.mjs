// Contours for the paper map.
const brown='#ac643c';

// Join marching-squares segments into lines. The grid is {cols, rows, values},
// levels are offset + n * step, points are in grid units from the south-west.
export function trace(g,step,offset=0){
  const {cols:n,rows,values:a}=g,levels=new Map();
  for(let j=0;j<rows-1;j++)for(let i=0;i<n-1;i++){
    const p=j*n+i,v=a[p],w=a[p+1],x=a[p+n+1],y=a[p+n];
    const lo=v<w?(v<x?(v<y?v:y):x<y?x:y):w<x?(w<y?w:y):x<y?x:y;
    const hi=v>w?(v>x?(v>y?v:y):x>y?x:y):w>x?(w>y?w:y):x>y?x:y;
    for(let k=Math.floor((lo-offset)/step)+1,h=offset+k*step;h<=hi;h=offset+ ++k*step){
      let edges=levels.get(k);
      if(!edges)levels.set(k,edges={level:h,points:new Map(),links:new Map()});
      let previous=-1;
      const cross=(id,s,t,u,v,dx,dy)=>{
        if((s<h)===(t<h))return;
        if(!edges.points.has(id)){const f=(h-s)/(t-s);edges.points.set(id,[i+u+dx*f,j+v+dy*f]);edges.links.set(id,[])}
        if(previous<0)previous=id;
        else{edges.links.get(id).push(previous);edges.links.get(previous).push(id);previous=-1}
      };
      cross(2*p,v,w,0,0,1,0);cross(2*p+3,w,x,1,0,0,1);cross(2*(p+n),y,x,0,1,1,0);cross(2*p+1,v,y,0,0,0,1);
    }
  }
  const lines=[];
  for(const {level,points,links} of levels.values()){
    const used=new Set();
    const walk=start=>{
      const line=[points.get(start)];
      used.add(start);
      let id=start,next;
      while((next=links.get(id).find(k=>!used.has(k)))!==undefined){used.add(next);line.push(points.get(next));id=next}
      const closed=line.length>2&&links.get(id).includes(start);
      if(closed)line.push(line[0]);
      if(line.length>1)lines.push({level,points:line,closed});
    };
    for(const [id,l] of links)if(l.length===1&&!used.has(id))walk(id);
    for(const id of links.keys())if(!used.has(id))walk(id);
  }
  return lines;
}
// Binomial smoothing in both directions.
function smooth(g){
  const {cols:n,rows}=g,a=Float32Array.from(g.values),b=new Float32Array(a.length);
  for(let j=0;j<rows;j++)for(let i=0,p=j*n;i<n;i++,p++)
    b[p]=(a[p]*2+a[i?p-1:p]+a[i<n-1?p+1:p])/4;
  for(let j=0;j<rows;j++)for(let i=0,p=j*n;i<n;i++,p++)
    a[p]=(b[p]*2+b[j?p-n:p]+b[j<rows-1?p+n:p])/4;
  return {cols:n,rows,values:a};
}
function toPaper(g,lines){
  const k=1024/(g.cols-1);
  for(const l of lines)l.points=l.points.map(([x,y])=>({x:x*k,y:1024-y*k}));
  return lines;
}
function extent(points){
  let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity;
  for(const p of points){if(p.x<x)x=p.x;if(p.x>u)u=p.x;if(p.y<y)y=p.y;if(p.y>v)v=p.y}
  return {x,y,w:u-x,h:v-y};
}
const contains=(ring,x,y)=>{
  let inside=false;
  for(let i=1;i<ring.length;i++){
    const a=ring[i-1],b=ring[i];
    if((a.y>y)!==(b.y>y)&&x<a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y))inside=!inside;
  }
  return inside;
};
export function draw(c,points,closed=false){
  c.moveTo(points[0].x,points[0].y);
  for(let i=1;i<points.length;i++)c.lineTo(points[i].x,points[i].y);
  if(closed)c.closePath();
}
// Trace 2.5 m contours on the same height field as the preview, lightly
// generalised. Specks that rise or fall less than 25 cm are left out.
export function contours(c,g){
  const soft=smooth(g);
  const lines=toPaper(g,trace(soft,2.5)).filter(l=>{
    if(!l.closed)return true;
    const b=extent(l.points);
    if(Math.max(b.w,b.h)<5||Math.max(b.w,b.h)<60&&relief(l.points,b,soft,l.level)<.25)return false;
    return true;
  });
  c.save();c.strokeStyle=brown;c.lineJoin='round';
  c.lineWidth=1.07;c.beginPath();for(const l of lines)draw(c,l.points,l.closed);c.stroke();
  c.restore();
}
function relief(ring,b,g,level){
  const k=(g.cols-1)/1024;
  let most=0;
  for(let j=Math.ceil((1024-b.y-b.h)*k);j<=(1024-b.y)*k;j++)for(let i=Math.ceil(b.x*k);i<=(b.x+b.w)*k;i++){
    const d=Math.abs(g.values[j*g.cols+i]-level);
    if(d>most&&contains(ring,i/k,1024-j/k))most=d;
  }
  return most;
}
