// Contours and small landforms for the paper map. This module only finds them,
// symbols.mjs decides how they look.
import {sheet,symbol} from './symbols.mjs';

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
// Trace contours on the same height field as the preview, lightly generalised.
// Rings too small for the specification, rings a landform symbol already shows
// and specks that rise or fall less than 25 cm are left out. unit is the ISOM
// millimetre in pixels. Hollows get slope lines, [position, downhill direction].
export function contours(g,interval,landforms=[],unit=8){
  const forms=landforms.map(f=>extent(f.points)),soft=smooth(g),reach=1024/(g.cols-1);
  return toPaper(g,trace(soft,interval)).filter(l=>{
    if(!l.closed)return true;
    const b=extent(l.points),long=Math.max(b.w,b.h),short=Math.min(b.w,b.h);
    const falls=[0,.2,.4,.6,.8].map(t=>downhill(l.points,Math.floor(t*(l.points.length-1)),soft,reach));
    const hollow=falls.filter(f=>contains(l.points,f[0].x+f[1].x*reach*.5,f[0].y+f[1].y*reach*.5)).length>2;
    if(long<(hollow?1.1:.9)*unit||short<(hollow?.7:.6)*unit)return false;
    if(long<60&&relief(l.points,b,soft,l.level)<.25)return false;
    if(long<1.8*unit&&forms.some(f=>Math.abs(f.x+f.w/2-b.x-b.w/2)<unit&&Math.abs(f.y+f.h/2-b.y-b.h/2)<unit))return false;
    if(hollow)l.slopes=long>12*unit?[falls[0],falls[2]]:[falls[0]];
    return true;
  });
}
function heightAt(g,x,y){
  const n=g.cols,u=Math.max(0,Math.min(n-1.001,x/1024*(n-1))),v=Math.max(0,Math.min(g.rows-1.001,(1024-y)/1024*(g.rows-1)));
  const i=Math.floor(u),j=Math.floor(v),p=j*n+i,a=u-i,b=v-j,h=g.values;
  return (1-b)*((1-a)*h[p]+a*h[p+1])+b*((1-a)*h[p+n]+a*h[p+n+1]);
}
// Unit vector across the line at vertex i, pointing to the lower side.
function downhill(points,i,g,reach){
  const p=points[i],q=points[i+1],d=Math.hypot(q.x-p.x,q.y-p.y)||1,m={x:(p.x+q.x)/2,y:(p.y+q.y)/2};
  const n={x:-(q.y-p.y)/d,y:(q.x-p.x)/d};
  const right=heightAt(g,m.x+n.x*reach,m.y+n.y*reach)<heightAt(g,m.x-n.x*reach,m.y-n.y*reach);
  return [m,right?n:{x:-n.x,y:-n.y}];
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

// Knolls and depressions as [symbol, item] pairs. A form line outlines a large one
// whose shape no contour shows, everything else becomes a point symbol. The
// specifications ask for a height of 1 m, or 0.5 m on sprint maps.
export function landformSymbols(landforms,rocks,g,metres){
  const {mm,sprint,interval}=sheet(metres),unit=mm*(sprint?1.5:1),items=[];
  const [dash,gap]=symbol('103',metres).dash,tick=symbol('101.1',metres).length*mm;
  for(const f of landforms){
    if(f.size<(sprint?.5:1))continue;
    const b=extent(f.points),width=Math.min(b.w,b.h),length=Math.max(b.w,b.h),knoll=f.kind==='knoll';
    const x=b.x+b.w/2,y=b.y+b.h/2;
    if(knoll&&rocks.some(p=>Math.hypot(p.x-x,p.y-y)<unit))continue;
    const around=perimeter(f.points);
    if(length>1.8*unit&&crossed(f,g,interval,knoll))continue;
    if(metres<=1000&&around>=3.5*(dash+gap)*mm){
      items.push(['103',{points:f.points,closed:true}]);
      if(knoll)continue;
      const p=f.points[0],q=f.points[1],d=Math.hypot(q.x-p.x,q.y-p.y)||1,side=clockwise(f.points)?1:-1;
      const m={x:(p.x+q.x)/2,y:(p.y+q.y)/2};
      items.push(['101.1',{points:[m,{x:m.x-(q.y-p.y)/d*side*tick,y:m.y+(q.x-p.x)/d*side*tick}]}]);
    }else if(!knoll)items.push(['111',{x,y}]);
    else if(length>1.8*width&&length>unit)items.push(['110',{x,y,angle:longAxis(f.points)}]);
    else items.push(['109',{x,y}]);
  }
  return items;
}
function perimeter(ring){
  let sum=0;
  for(let i=1;i<ring.length;i++)sum+=Math.hypot(ring[i].x-ring[i-1].x,ring[i].y-ring[i-1].y);
  return sum;
}
// With y pointing down, the inside of a clockwise ring is on the right.
function clockwise(ring){
  let sum=0;
  for(let i=1;i<ring.length;i++)sum+=ring[i-1].x*ring[i].y-ring[i].x*ring[i-1].y;
  return sum>0;
}
function longAxis(points){
  let x=0,y=0,xx=0,yy=0,xy=0;
  for(const p of points){x+=p.x/points.length;y+=p.y/points.length}
  for(const p of points){xx+=(p.x-x)**2;yy+=(p.y-y)**2;xy+=(p.x-x)*(p.y-y)}
  return Math.atan2(2*xy,xx-yy)/2;
}
// Whether a contour of its own already shows this landform.
function crossed({points},g,interval,knoll){
  if(!g)return false;
  const sign=knoll?1:-1,b=extent(points);
  let edge=-Infinity,peak=-Infinity;
  for(const p of points)edge=Math.max(edge,sign*heightAt(g,p.x,p.y));
  for(let y=b.y;y<=b.y+b.h;y+=2)for(let x=b.x;x<=b.x+b.w;x+=2)if(contains(points,x,y))peak=Math.max(peak,sign*heightAt(g,x,y));
  return Math.floor(peak/interval)>Math.floor(edge/interval);
}
