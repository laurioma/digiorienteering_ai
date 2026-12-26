// Contours and small landforms for the paper map.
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
// Call back at even distances with the position and the unit direction of travel.
export function along(points,spacing,visit,start=spacing/2){
  let left=start;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],d=Math.hypot(b.x-a.x,b.y-a.y);
    if(!d)continue;
    const dx=(b.x-a.x)/d,dy=(b.y-a.y)/d;
    for(;left<d;left+=spacing)visit(a.x+dx*left,a.y+dy*left,dx,dy);
    left-=d;
  }
}

// Trace 2.5 m contours on the same height field as the preview, lightly
// generalised. Every fifth line is thicker. Loops already shown by a landform
// symbol and specks that rise or fall less than 25 cm are left out.
export function contours(c,g,landforms=[]){
  const forms=landforms.map(f=>extent(f.points));
  const soft=smooth(g);
  const lines=toPaper(g,trace(soft,2.5)).filter(l=>{
    if(!l.closed)return true;
    const b=extent(l.points);
    if(Math.max(b.w,b.h)<5||Math.max(b.w,b.h)<60&&relief(l.points,b,soft,l.level)<.25)return false;
    return !(Math.max(b.w,b.h)<16&&forms.some(f=>Math.abs(f.x+f.w/2-b.x-b.w/2)<8&&Math.abs(f.y+f.h/2-b.y-b.h/2)<8));
  });
  c.save();c.strokeStyle=brown;c.lineJoin='round';
  for(const index of [false,true]){
    c.lineWidth=index?1.6:1.05;c.beginPath();
    for(const l of lines)if((Math.round(l.level/2.5)%5===0)===index)draw(c,l.points,l.closed);
    c.stroke();
  }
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
// Knolls and depressions: point symbols when small, outlines when large.
// Sizes are in sheet pixels, reduced slightly for wide areas.
export function drawLandforms(c,landforms,rocks,elevation,s){
  c.save();c.strokeStyle=c.fillStyle=brown;c.lineCap='round';
  for(const f of landforms){
    const b=extent(f.points),width=Math.min(b.w,b.h),knoll=f.kind==='knoll';
    const x=b.x+b.w/2,y=b.y+b.h/2;
    if(knoll&&rocks.some(p=>Math.hypot(p.x-x,p.y-y)<8*s))continue;
    if(width<15*s){
      const angle=longAxis(f.points);
      c.save();c.translate(x,y);
      if(knoll){
        const long=Math.max(b.w,b.h)>1.8*width&&Math.max(b.w,b.h)>9*s;
        c.rotate(angle);c.beginPath();c.ellipse(0,0,(long?4.6:2.7)*s,(long?2:2.7)*s,0,0,Math.PI*2);c.fill();
      }else{c.lineWidth=1.5*s;c.beginPath();c.arc(0,-1.5*s,3.4*s,0,Math.PI);c.stroke()}
      c.restore();continue;
    }
    if(knoll&&crossed(f,elevation))continue;
    c.lineWidth=1;c.setLineDash([9,3]);c.beginPath();draw(c,f.points,true);c.stroke();c.setLineDash([]);
    if(knoll)continue;
    // Ticks point into the hollow whichever way the ring was digitised.
    c.lineWidth=1.1;c.beginPath();
    along(f.points,Math.max(12,Math.min(26,(b.w+b.h)/3)),(u,v,dx,dy)=>{
      const side=contains(f.points,u-dy*2,v+dx*2)?1:-1;
      c.moveTo(u,v);c.lineTo(u-dy*side*4*s,v+dx*side*4*s);
    });
    c.stroke();
  }
  c.restore();
}
function longAxis(points){
  let x=0,y=0,xx=0,yy=0,xy=0;
  for(const p of points){x+=p.x/points.length;y+=p.y/points.length}
  for(const p of points){xx+=(p.x-x)**2;yy+=(p.y-y)**2;xy+=(p.x-x)*(p.y-y)}
  return Math.atan2(2*xy,xx-yy)/2;
}
// A knoll that already has a contour of its own needs no extra outline.
function crossed({points},g){
  if(!g)return false;
  const height=(x,y)=>g.values[Math.round((1024-y)/1024*(g.rows-1))*g.cols+Math.round(x/1024*(g.cols-1))];
  let edge=-Infinity,top=-Infinity;
  for(const p of points)edge=Math.max(edge,height(p.x,p.y));
  const b=extent(points);
  for(let y=b.y;y<=b.y+b.h;y+=2)for(let x=b.x;x<=b.x+b.w;x+=2)if(contains(points,x,y))top=Math.max(top,height(x,y));
  return Math.floor(top/2.5)>Math.floor(edge/2.5);
}
// Banks, walls and gullies in brown, below paths and buildings.
export function drawEarthworks(c,lines,s){
  c.save();c.strokeStyle=c.fillStyle=brown;c.lineCap='butt';c.lineJoin='round';
  for(const {kind,points,height} of lines){
    if(kind==='steep'){
      // The downhill side is on the right when walking along the line.
      c.lineWidth=(height>=3?1.8:1.3)*s;c.beginPath();draw(c,points);c.stroke();
      c.lineWidth=1.1*s;c.beginPath();
      along(points,6*s,(x,y,dx,dy)=>{c.moveTo(x,y);c.lineTo(x-dy*4*s,y+dx*4*s)});
      c.stroke();
    }else if(kind==='bank'){
      c.lineWidth=1.1*s;c.beginPath();draw(c,points);c.stroke();
      along(points,9*s,(x,y)=>{c.beginPath();c.arc(x,y,1.9*s,0,Math.PI*2);c.fill()});
    }else if(kind==='gully'){
      const deep=height>=1.5;
      c.lineWidth=(deep?2.2:1.7)*s;c.setLineDash(deep?[]:[2*s,2.6*s]);
      c.beginPath();draw(c,points);c.stroke();c.setLineDash([]);
    }
  }
  c.restore();
}
