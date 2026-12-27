// Find small landforms in a height grid. This is tools/landforms.py for the browser, with
// the same limits. Positions are metres from the grid's southwest corner, x east, z north.
// Limits follow what an orienteering mapper draws (ISOM asks for about 1 m of relief), on
// smoothed heights, which are slightly lower than the real feature. When in doubt nothing is reported.
const SIGMA=.9,         // m; hides single-return noise but keeps a 3 m wide mound
  RELIEF=.75,           // m; about 1 m on the ground after smoothing
  MIN_AREA=15,          // m2; smaller rings are stumps, root plates and laser noise
  MAX_AREA=2000,        // m2; larger hills are already clear from the contours
  RING=.2,              // the ring is drawn this share of the relief above the saddle or spill level
  FLANK=.09,            // relief / mean radius; gentler swells are not visible in the terrain
  ALONE=.85,            // a mound on a plain has no saddle; it needs this share of its relief in half the area
  ROUND=3.5,            // length / width; longer hollows and humps are ditches, dunes and road edges
  BLOCKED=.2,           // share of a landform allowed under roads, buildings or water
  REACH=70,             // m; how far from its top a landform is followed
  STEEP=.55,            // about 29 degrees; loose sand cannot stay much steeper than 34
  FOOT=.3,              // a bank ends where the slope falls below this
  LEVEL=.28,            // slope allowed just above and below a bank, otherwise it is a hillside
  BANK_WIDTH=14,        // m; a wider steep face is a hillside, drawn with contours
  BANK_HEIGHT=1,        // m
  BANK_LENGTH=12,       // m
  // A gully is a long narrow hollow; the same test on inverted heights finds earth walls.
  SIDES=[4,7],          // m from the middle line to the ground that must differ on both sides
  CREASE=.7,            // m; where such a line may continue
  CREASE_HEIGHT=1,      // m; median over the whole line
  CREASE_LENGTH=30,     // m; shorter ones are pits and knolls
  CREASE_WIDTH=9,       // m; mean width
  BESIDE=12,            // m; a hollow along the foot of a wall belongs to the wall
  DAM=15,               // m; a hollow this close to built ground is a roadside hollow
  EDGE=8,               // m of the grid's border that is never searched
  // Ground shaped by building work is hidden this many metres beyond the object itself.
  // Embankments grow with the road, so its margin is ROAD plus half its width.
  BUILDING=4,ROAD=1,RAIL=9,WATER=2,DITCH=3,TRACK=2.5,
  WORN=2,               // m; a narrower road is a path, which only hides gullies
  NEAR=8,               // m; a bank this close to a house or ditch belongs to it
  YARD=12;              // m; a knoll or hollow this close to a house is landscaping
// What a cell is covered by or close to.
const BUILT=1,PATH=2,HOUSE=4,WORKS=8,DITCHES=16,WALLS=32,LINES=64,SHOWN=128;

// width/height: columns and rows, row 0 in the south; cell: metres; values: heights in metres.
// buildings/water: closed rings; roads/rails: {points,width}. A ditch is a water ring that
// goes along its line and back, an island a small ring inside another.
// A road without a width counts as a narrow one.
// blocked: closed rings of worked ground, such as yards and quarries; slopes: mapped slope lines.
export function findLandforms(input){
  const work=stages(input);
  for(;;){const step=work.next();if(step.done)return step.value}
}
// The same with a pause between the stages, for callers without a worker.
export async function findLandformsAsync(input,pause=()=>new Promise(done=>setTimeout(done))){
  const work=stages(input);
  for(;;){const step=work.next();if(step.done)return step.value;await pause()}
}

function* stages({width,height,cell,values,buildings=[],roads=[],rails=[],water=[],blocked=[],slopes=[]}){
  if(!(cell>0)||values.length!==width*height||!values.every(Number.isFinite))throw Error('Invalid height grid.');
  const g={w:width,h:height,cell,n:width*height,z:null,flags:new Uint8Array(width*height)};
  if(Math.min(width,height)*cell<=2*(EDGE+Math.max(...SIDES)))return {landforms:[],lines:[]};
  cover(g,{buildings,roads,rails,water});
  for(const ring of blocked)fill(g,ring,BUILT);
  for(const line of slopes)stroke(g,line,NEAR,WORKS);
  g.z=smooth(g,values);
  Object.assign(g,{mask:new Uint8Array(g.n),queue:new Int32Array(g.n),seen:new Int32Array(g.n),stamp:0});
  yield;
  // Walls and depressions are gullies and knolls of the inverted heights.
  negate(g.z);
  const walls=creases(g,'bank',BUILT);
  for(const f of walls)stroke(g,f.points,BESIDE,WALLS);
  yield;
  const pits=rounds(g,'depression');
  negate(g.z);
  yield;
  const gullies=creases(g,'gully',BUILT|PATH).filter(f=>share(g,f.points,WALLS)<.4&&besideBuilt(g,f.points)<.4);
  yield;
  for(const f of walls){stroke(g,f.points,5,LINES);stroke(g,f.points,NEAR,SHOWN)}
  for(const f of gullies){stroke(g,f.points,6,LINES);stroke(g,f.points,9,SHOWN)}
  const found=[...rounds(g,'knoll'),...pits].filter(f=>part(f.cells,i=>g.flags[i]&LINES)<.5);
  // A ring already says that its edge is steep, so repeat only the banks of large ones.
  for(const f of found)if(area(f.points)<400){fill(g,f.points,SHOWN);stroke(g,f.points,3,SHOWN)}
  yield;
  const steep=banks(g).filter(f=>share(g,f.points,SHOWN)<.5);
  const entry=f=>[f.kind,f.points.map(p=>p.map(v=>Math.round(v*100)/100)),Math.round(f.size*10)/10];
  return {
    landforms:found.filter(f=>!share(g,f.points,HOUSE)).map(entry),
    lines:[...walls.filter(f=>share(g,f.points,DITCHES)<=.4),...gullies,
      ...steep.filter(f=>share(g,f.points,WORKS)<=.4)].map(entry)
  };
}
function negate(z){for(let i=0;i<z.length;i++)z[i]=-z[i]}

function smooth({w,h,cell,n},values){
  const r=Math.ceil(3*SIGMA/cell),k=Array.from({length:2*r+1},(_,i)=>Math.exp(-.5*((i-r)*cell/SIGMA)**2));
  const sum=k.reduce((a,b)=>a+b),part=new Float32Array(n),out=new Float32Array(n);
  for(const [from,to,step,last] of [[values,part,1,w-1],[part,out,w,h-1]])
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
      const at=step===1?x:y;
      let v=0;
      if(at>=r&&at<=last-r)for(let j=-r;j<=r;j++)v+=k[j+r]*from[i+j*step];
      else for(let j=-r;j<=r;j++)v+=k[j+r]*from[i+(Math.max(0,Math.min(last,at+j))-at)*step];
      to[i]=v/sum;
    }
  return out;
}

function cover(g,{buildings,roads,rails,water}){
  const {w,h,cell,flags}=g,edge=Math.round(EDGE/cell),lakes=[];
  // Water comes first, so clearing an island cannot uncover anything else.
  for(const ring of water.slice().sort((a,b)=>area(b)-area(a))){
    if(area(ring)<.05*length(ring)){stroke(g,ring,DITCH,BUILT);stroke(g,ring,NEAR,DITCHES|WORKS);continue}
    const island=lakes.some(l=>area(ring)<area(l)/2&&ring.every(p=>inside(p,l)));
    fill(g,ring,BUILT,island);stroke(g,ring,WATER,BUILT);
    if(!island)lakes.push(ring);
  }
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++)
    if(x<edge||y<edge||x>=w-edge||y>=h-edge)flags[i]|=BUILT;
  for(const ring of buildings){
    fill(g,ring,BUILT|HOUSE|WORKS);
    stroke(g,ring,BUILDING,BUILT);stroke(g,ring,NEAR,WORKS);stroke(g,ring,YARD,HOUSE);
  }
  for(const {points,width} of roads)
    if(width>0&&width<WORN)stroke(g,points,TRACK,PATH);else stroke(g,points,ROAD+(width||0),BUILT);
  for(const {points} of rails)stroke(g,points,RAIL,BUILT);
}
// Mark the cells whose middle is within a distance of a line.
function stroke({w,h,cell,flags},points,radius,bit){
  for(let k=1;k<points.length;k++){
    const [ax,az]=points[k-1],[bx,bz]=points[k],dx=bx-ax,dz=bz-az,d=dx*dx+dz*dz;
    const low=Math.max(0,Math.ceil((Math.min(az,bz)-radius)/cell-.5)),high=Math.min(h-1,Math.floor((Math.max(az,bz)+radius)/cell-.5));
    for(let y=low;y<=high;y++){
      const z=(y+.5)*cell-az;
      let s=0,e=1;
      if(dz){
        const t=(z-radius)/dz,u=(z+radius)/dz;
        s=Math.max(0,Math.min(t,u));e=Math.min(1,Math.max(t,u));
      }
      const p=ax+s*dx,q=ax+e*dx,from=Math.max(0,Math.ceil((Math.min(p,q)-radius)/cell-.5)),to=Math.min(w-1,Math.floor((Math.max(p,q)+radius)/cell-.5));
      for(let x=from;x<=to;x++){
        const v=(x+.5)*cell-ax,t=d?Math.max(0,Math.min(1,(v*dx+z*dz)/d)):0;
        if((v-t*dx)**2+(z-t*dz)**2<=radius*radius)flags[y*w+x]|=bit;
      }
    }
  }
}
function fill({w,h,cell,flags},ring,bit,clear){
  let low=Infinity,high=-Infinity;
  for(const p of ring){low=Math.min(low,p[1]);high=Math.max(high,p[1])}
  for(let y=Math.max(0,Math.ceil(low/cell-.5));y<h&&(y+.5)*cell<high;y++){
    const z=(y+.5)*cell,cuts=[];
    for(let k=1;k<ring.length;k++){
      const [ax,az]=ring[k-1],[bx,bz]=ring[k];
      if(az>z!==bz>z)cuts.push(ax+(z-az)/(bz-az)*(bx-ax));
    }
    cuts.sort((a,b)=>a-b);
    for(let k=1;k<cuts.length;k+=2)
      for(let x=Math.max(0,Math.ceil(cuts[k-1]/cell-.5));x<w&&(x+.5)*cell<cuts[k];x++)if(clear)flags[y*w+x]&=~bit;else flags[y*w+x]|=bit;
  }
}
function inside([x,z],ring){
  let odd=false;
  for(let k=1;k<ring.length;k++){
    const [ax,az]=ring[k-1],[bx,bz]=ring[k];
    if(az>z!==bz>z&&x<ax+(z-az)/(bz-az)*(bx-ax))odd=!odd;
  }
  return odd;
}

function area(ring){
  let sum=0;
  for(let i=1;i<ring.length;i++)sum+=ring[i-1][0]*ring[i][1]-ring[i][0]*ring[i-1][1];
  return Math.abs(sum)/2;
}
function length(points){
  let sum=0;
  for(let i=1;i<points.length;i++)sum+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  return sum;
}
function part(list,test){
  let n=0;
  for(const v of list)if(test(v))n++;
  return n/list.length;
}
// n points, one in the middle of each of n equal parts, or from the start for a ring.
function along(points,n,offset=.5){
  const step=length(points)/n,out=[];
  let k=1,gone=0;
  for(let i=0;i<n;i++){
    const d=(i+offset)*step;
    let l;
    while((l=Math.hypot(points[k][0]-points[k-1][0],points[k][1]-points[k-1][1]))+gone<d&&k<points.length-1){gone+=l;k++}
    const t=l?Math.min(1,(d-gone)/l):0;
    out.push([points[k-1][0]+t*(points[k][0]-points[k-1][0]),points[k-1][1]+t*(points[k][1]-points[k-1][1])]);
  }
  return out;
}
const cellAt=({w,h,cell},x,z)=>Math.max(0,Math.min(h-1,Math.floor(z/cell)))*w+Math.max(0,Math.min(w-1,Math.floor(x/cell)));
// Share of a line that runs over flagged cells.
const share=(g,points,bit)=>part(along(points,Math.ceil(2*length(points))),([x,z])=>g.flags[cellAt(g,x,z)]&bit);
function besideBuilt(g,points){
  const {w,h,cell,flags}=g,r=Math.round(DAM/cell);
  return part(along(points,Math.ceil(length(points)/3)),([x,z])=>{
    const c=Math.floor(x/cell),s=Math.floor(z/cell);
    for(let v=Math.max(0,s-r);v<=Math.min(h-1,s+r);v++)for(let u=Math.max(0,c-r);u<=Math.min(w-1,c+r);u++)
      if(flags[v*w+u]&BUILT)return true;
    return false;
  });
}
function median(list){
  const s=Float64Array.from(list).sort(),m=s.length>>1;
  return s.length%2?s[m]:(s[m-1]+s[m])/2;
}
function distance([x,z],[ax,az],[bx,bz]){
  const dx=bx-ax,dz=bz-az,d=dx*dx+dz*dz,t=d?Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/d)):0;
  return Math.hypot(x-ax-t*dx,z-az-t*dz);
}
// Douglas-Peucker.
function simplify(points,limit){
  const keep=new Set([0,points.length-1]),left=[[0,points.length-1]];
  while(left.length){
    const [a,b]=left.pop();
    let far=limit,at=0;
    for(let i=a+1;i<b;i++){
      const d=distance(points[i],points[a],points[b]);
      if(d>far){far=d;at=i}
    }
    if(at){keep.add(at);left.push([a,at],[at,b])}
  }
  return points.filter((_,i)=>keep.has(i));
}

// Smallest first.
class Heap{
  keys=[];items=[];
  clear(){this.keys.length=this.items.length=0}
  push(key,item){
    const {keys,items}=this;
    let i=keys.length;
    keys.push(key);items.push(item);
    while(i){
      const p=i-1>>1;
      if(keys[p]<=key)break;
      keys[i]=keys[p];items[i]=items[p];i=p;
    }
    keys[i]=key;items[i]=item;
  }
  // Remove the first item; its key is in `key`.
  pop(){
    const {keys,items}=this,first=items[0],key=keys.pop(),item=items.pop(),n=keys.length;
    this.key=n?keys[0]:key;
    if(!n)return first;
    let i=0;
    for(;;){
      let c=2*i+1;
      if(c>=n)break;
      if(c+1<n&&keys[c+1]<keys[c])c++;
      if(keys[c]>=key)break;
      keys[i]=keys[c];items[i]=items[c];i=c;
    }
    keys[i]=key;items[i]=item;
    return first;
  }
}
const around=w=>[-w-1,-w,1-w,-1,1,w-1,w,w+1];

// Collect the cells connected to one mask cell, also diagonally, and clear them.
function gather({w,mask,queue},start){
  const near=around(w);
  let n=1;
  queue[0]=start;mask[start]=0;
  for(let i=0;i<n;i++)for(const o of near){
    const p=queue[i]+o;
    if(mask[p]){mask[p]=0;queue[n++]=p}
  }
  return queue.subarray(0,n);
}
// Groups of mask cells from the north; the first cell is the northernmost.
function* groups(g,least){
  for(let y=g.h-2;y>0;y--)for(let i=y*g.w,end=i+g.w;i<end;i++)if(g.mask[i]){
    const cells=gather(g,i);
    if(cells.length>=least)yield cells.slice();
  }
}

// Smooth outline around a set of cells, with or without its thin arms, as a counter-clockwise ring.
// Instead of buffering polygons, distances are measured between points half a cell apart. They
// include every cell corner, so the distance to the cells is exact and later ones good to centimetres.
function outline({w,cell},cells,spurs){
  const step=cell/2,edge=Math.ceil(5/step)+2;
  let x0=Infinity,x1=0,y0=Infinity,y1=0;
  for(const p of cells){
    const x=p%w,y=(p-x)/w;
    x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
  }
  const cols=2*(x1-x0+edge)+3,rows=2*(y1-y0+edge)+3;
  // Negative outside a set; inside it a distance to its boundary that is not too long.
  const depth=new Float32Array(cols*rows).fill(-1);
  for(const p of cells){
    const x=p%w,y=(p-x)/w,at=(2*(y-y0)+edge)*cols+2*(x-x0)+edge;
    for(let j=0;j<3;j++)for(let i=0;i<3;i++)depth[at+j*cols+i]=0;
  }
  const near=around(cols);
  // Distance to the set, up to a limit.
  const spread=limit=>{
    const out=new Float32Array(depth.length).fill(limit),r=Math.ceil(limit/step),offsets=[],sizes=[];
    for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
      const d=Math.hypot(i,j)*step;
      if(d&&d<limit+step){offsets.push(j*cols+i);sizes.push(d)}
    }
    for(let i=0;i<out.length;i++)if(depth[i]>=0)out[i]=0;
    for(let y=r;y<rows-r;y++)for(let i=y*cols+r,end=(y+1)*cols-r;i<end;i++){
      if(depth[i]<0)continue;
      let inner=0;
      while(inner<8&&depth[i+near[inner]]>=0)inner++;
      if(inner===8)continue;
      for(let k=0;k<offsets.length;k++){
        const p=i+offsets[k],d=sizes[k]-depth[i];
        if(d<out[p])out[p]=d;
      }
    }
    return out;
  };
  let d=spread(2.5);
  for(let i=0;i<d.length;i++)depth[i]=d[i]>1.5?d[i]-1.5:-1;
  d=spread(3.5);
  if(spurs)for(let i=0;i<d.length;i++)d[i]-=1.4;
  else{
    for(let i=0;i<d.length;i++)depth[i]=d[i]-2.5;
    d=spread(2);
    for(let i=0;i<d.length;i++)d[i]=1-d[i];
  }
  const ring=contour(d,cols,rows).map(([x,y])=>[x0*cell+(x-edge)*step,y0*cell+(y-edge)*step]);
  return simplify(ring,.25);
}
// The largest outer ring around the points with f>=0, counter-clockwise.
function contour(f,cols,rows){
  const corner=[0,1,cols+1,cols],seen=new Uint8Array(f.length);
  let best=[],most=0;
  for(let start=0;start<f.length-cols-1;start++){
    if(!(f[start]>=0&&f[start+1]<0)||seen[start])continue;
    const ring=[];
    let i=start,e=0,sum=0;
    // Enter each square through the side after corner e and leave where the ground outside ends.
    do{
      if(!e)seen[i]=1;
      const a=i+corner[e],b=i+corner[(e+1)%4],t=f[a]/(f[a]-f[b]);
      const ax=a%cols,ay=(a-ax)/cols,bx=b%cols,by=(b-bx)/cols,p=[ax+t*(bx-ax),ay+t*(by-ay)],q=ring.at(-1);
      if(q)sum+=q[0]*p[1]-p[0]*q[1];
      ring.push(p);
      do e=(e+1)%4;while(f[i+corner[(e+1)%4]]<0);
      i+=[-cols,1,cols,-1][e];
      e=(e+2)%4;
    }while(i!==start||e);
    ring.push(ring[0]);
    sum+=ring.at(-2)[0]*ring[0][1]-ring[0][0]*ring.at(-2)[1];
    if(sum>most){most=sum;best=ring}
  }
  return best;
}

// Sides of the smallest rectangle around a ring, the shorter first.
function extent(ring){
  const points=ring.slice(1).sort((a,b)=>a[0]-b[0]||a[1]-b[1]),hull=[];
  for(const list of [points,points.slice().reverse()]){
    const from=hull.length;
    for(const p of list){
      while(hull.length>from+1){
        const a=hull.at(-2),b=hull.at(-1);
        if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>0)break;
        hull.pop();
      }
      hull.push(p);
    }
    hull.pop();
  }
  let best=[0,0],least=Infinity;
  hull.forEach((a,i)=>{
    const b=hull[(i+1)%hull.length],d=Math.hypot(b[0]-a[0],b[1]-a[1])||1,ux=(b[0]-a[0])/d,uz=(b[1]-a[1])/d;
    let u0=Infinity,u1=-Infinity,v0=Infinity,v1=-Infinity;
    for(const [x,z] of hull){
      const u=x*ux+z*uz,v=z*ux-x*uz;
      u0=Math.min(u0,u);u1=Math.max(u1,u);v0=Math.min(v0,v);v1=Math.max(v1,v);
    }
    const p=u1-u0,q=v1-v0;
    if(p*q<least){least=p*q;best=p<q?[p,q]:[q,p]}
  });
  return best;
}

// Cells around a summit above its saddle, highest route first, with the lowest level needed to
// reach each. Without a saddle in reach the result is a mound on level ground, or null for a larger hill.
function flood(g,top,heap,cells,levels){
  const {w,h,cell,z,seen}=g,near=around(w),reach=Math.round(REACH/cell),most=cells.length,half=most>>1;
  const c0=top%w,r0=(top-c0)/w,left=Math.max(0,c0-reach),right=Math.min(w-1,c0+reach),low=Math.max(0,r0-reach),high=Math.min(h-1,r0+reach);
  const peak=z[top],stamp=++g.stamp;
  let level=peak,n=0;
  heap.clear();heap.push(-peak,top);seen[top]=stamp;
  while(heap.keys.length){
    const p=heap.pop(),v=-heap.key;
    if(v>peak)return {n,level};
    if(v<level)level=v;
    if(n===most)return peak-levels[half]>=ALONE*(peak-level)?{n,level}:null;
    cells[n]=p;levels[n++]=level;
    const c=p%w,r=(p-c)/w;
    // Usually a run up a long slope; the relief is at least what was found so far.
    if(c<=left||c>=right||r<=low||r>=high)return {n,level};
    for(let k=0;k<8;k++){
      const q=p+near[k];
      if(seen[q]!==stamp){seen[q]=stamp;heap.push(-z[q],q)}
    }
  }
  return null;
}
function rounds(g,kind){
  const {w,h,cell,z,flags,seen}=g,least=MIN_AREA/cell**2,most=Math.round(MAX_AREA/cell**2);
  const cells=new Int32Array(2*most),levels=new Float32Array(2*most),heap=new Heap(),near=around(w);
  const reach=Math.round(12/cell),stride=Math.max(1,Math.floor(3/cell)),found=[];
  const lower=(r,c,limit)=>{
    for(let v=Math.max(0,r-reach);v<=Math.min(h-1,r+reach);v+=stride)
      for(let u=Math.max(0,c-reach);u<=Math.min(w-1,c+reach);u+=stride)if(z[v*w+u]<=limit)return true;
    return false;
  };
  for(let r=h-3;r>1;r--)next:for(let c=2;c<w-2;c++){
    const i=r*w+c,top=z[i];
    if(flags[i]&BUILT)continue;
    for(let k=0;k<8;k++)if(k<4?z[i+near[k]]>top:z[i+near[k]]>=top)continue next;
    // Cheap test first: some ground within 12 m must be lower by the full relief.
    if(!lower(r,c,top-RELIEF))continue;
    const result=flood(g,i,heap,cells,levels);
    if(!result||top-result.level<RELIEF)continue;
    const relief=top-result.level,level=result.level+RING*relief;
    let n=result.n;
    while(n&&levels[n-1]<level)n--;
    if(n>=least&&n<=most)found.push({relief,cells:cells.slice(0,n)});
  }
  const stamp=++g.stamp,out=[];
  for(const {relief,cells} of found.sort((a,b)=>b.cells.length-a.cells.length)){
    if(seen[cells[0]]===stamp||part(cells,i=>flags[i]&BUILT)>BLOCKED)continue;
    const points=outline(g,cells),size=area(points);
    if(size<MIN_AREA*.8||relief<FLANK*Math.sqrt(size/Math.PI))continue;
    const [short,long]=extent(points);
    if(long>ROUND*short||size<.45*short*long)continue;
    for(const i of cells)seen[i]=stamp;
    out.push({kind,points,size:relief,cells});
  }
  return out;
}

// Longest bottom line through a hollow: the cheapest path between its two most distant ends.
function route({w},cells,{depth,cost,back,heap}){
  const near=around(w),long=near.map(o=>Math.abs(o)===1||Math.abs(o)===w?1:Math.SQRT2);
  const search=start=>{
    for(const p of cells)cost[p]=Infinity;
    heap.clear();heap.push(0,start);cost[start]=0;back[start]=-1;
    while(heap.keys.length){
      const p=heap.pop(),d=heap.key;
      if(d>cost[p])continue;
      for(let k=0;k<8;k++){
        const q=p+near[k];
        if(!depth[q])continue;
        const e=d+long[k]/depth[q]**2;
        if(e<cost[q]){cost[q]=e;back[q]=p;heap.push(e,q)}
      }
    }
    let far=start;
    for(const p of cells)if(cost[p]>cost[far])far=p;
    return far;
  };
  const line=[];
  for(let p=search(search(cells[0]));p>=0;p=back[p])line.push(p);
  return line;
}
function creases(g,kind,hidden){
  const {w,h,cell,n,z,flags,mask}=g,out=[],depth=new Float32Array(n),pad=Math.ceil(Math.max(...SIDES)/cell);
  const sides=SIDES.flatMap(reach=>Array.from({length:8},(_,k)=>[Math.cos,Math.sin].map(f=>reach/cell*f(k*Math.PI/8))));
  const offsets=Int32Array.from(sides,([u,v])=>Math.round(v)*w+Math.round(u));
  // Whole cells are too coarse a step in a 2 m grid, so interpolate there.
  const exact=(i,sign,[u,v])=>{
    u*=sign;v*=sign;
    const a=Math.floor(u),b=Math.floor(v),s=u-a,t=v-b,p=i+b*w+a;
    return (1-t)*((1-s)*z[p]+s*z[p+1])+t*((1-s)*z[p+w]+s*z[p+w+1]);
  };
  for(let y=pad;y<h-pad;y++)for(let i=y*w+pad,end=(y+1)*w-pad;i<end;i++){
    if(flags[i]&hidden)continue;
    let best=-Infinity;
    for(let k=0;k<offsets.length;k++){
      const a=z[i+offsets[k]],b=z[i-offsets[k]],low=a<b?a:b;
      if(low>best)best=low;
    }
    if(cell>1&&best-z[i]>=CREASE/2){
      best=-Infinity;
      for(const side of sides)best=Math.max(best,Math.min(exact(i,1,side),exact(i,-1,side)));
    }
    if(best-z[i]>=CREASE){depth[i]=best-z[i];mask[i]=1}
  }
  const work={depth,cost:new Float64Array(n),back:new Int32Array(n),heap:new Heap()};
  for(let cells of groups(g,CREASE_LENGTH/cell))for(let turn=0;turn<4&&cells.length;turn++){
    const line=route(g,cells,work);
    if(line.length<CREASE_LENGTH*.7/cell)break;
    const points=simplify(line.map(p=>[(p%w+.5)*cell,(Math.floor(p/w)+.5)*cell]),1);
    const size=median(line.map(p=>depth[p])),long=length(points);
    if(long>=CREASE_LENGTH&&cells.length*cell**2/long<=CREASE_WIDTH&&size>=CREASE_HEIGHT)out.push({kind,points,size});
    // Look again at what is left more than 6 m from this line.
    const rest=cells.filter(p=>{
      const at=[(p%w+.5)*cell,(Math.floor(p/w)+.5)*cell];
      return !points.some((b,i)=>i&&distance(at,points[i-1],b)<6);
    });
    for(const p of rest)mask[p]=1;
    for(const p of cells)if(!mask[p])depth[p]=0;
    cells=[];
    for(const p of rest)if(mask[p]){
      const more=gather(g,p);
      if(more.length>cells.length&&more.length>=CREASE_LENGTH/cell)cells=more.slice();
    }
  }
  return out;
}

// Height between cell middles.
function sampler({w,h,cell,z}){
  return (x,y)=>{
    const c=Math.max(0,Math.min(w-1.001,x/cell-.5)),r=Math.max(0,Math.min(h-1.001,y/cell-.5)),i=Math.floor(c),j=Math.floor(r);
    const a=c-i,b=r-j,p=j*w+i;
    return (1-b)*((1-a)*z[p]+a*z[p+1])+b*((1-a)*z[p+w]+a*z[p+w+1]);
  };
}
// Drop below a top edge whose uphill direction is nx, nz; 0 when this is not a bank.
function bankHeight(at,x,z,nx,nz){
  const top=at(x,z);
  if((at(x+5*nx,z+5*nz)-top)/5>LEVEL)return 0;
  let last=top,foot=0;
  for(let step=1;step<=BANK_WIDTH;step++){
    const v=at(x-step*nx,z-step*nz);
    if(last-v<FOOT&&step>2){foot=step-1;break}
    last=v;
  }
  if(!foot||(last-at(x-(foot+5)*nx,z-(foot+5)*nz))/5>LEVEL)return 0;
  // Laser smoothing rounds both edges, so measure from just outside them.
  return at(x+2*nx,z+2*nz)-at(x-(foot+2)*nx,z-(foot+2)*nz);
}
function banks(g){
  const {w,h,cell,z,flags,mask}=g,at=sampler(g),out=[],limit=(2*cell*STEEP)**2;
  // Slopes are taken over 2 m: between the neighbours of a cell, or in a 2 m grid
  // around the corner northeast of it.
  const corner=cell>1,move=corner?cell/2:0;
  for(let y=1;y<h-1;y++)for(let i=y*w+1,end=(y+1)*w-1;i<end;i++){
    if(flags[i]&BUILT)continue;
    const a=z[i],b=z[i+w+1],c=z[i+1],d=z[i+w],east=corner?b-a+c-d:c-z[i-1],north=corner?b-a+d-c:d-z[i-w];
    if(east*east+north*north>=limit)mask[i]=1;
  }
  for(const cells of groups(g,12/cell**2)){
    const ring=outline(g,cells,true).map(p=>p.map(v=>v+move)),long=length(ring);
    if(long<BANK_LENGTH)continue;
    const n=Math.ceil(long),points=along(ring,n,0);
    const drops=points.map(([x,y],i)=>{
      const a=points[(i+n-3)%n],b=points[(i+3)%n],tx=b[0]-a[0],tz=b[1]-a[1],size=Math.hypot(tx,tz)||1;
      const gx=at(x+1,y)-at(x-1,y),gz=at(x,y+1)-at(x,y-1),s=Math.hypot(gx,gz)||1;
      // A bank that starts under a road or yard is its embankment.
      return (tz*gx-tx*gz)/size/s>.5&&!(flags[cellAt(g,x+3*gx/s,y+3*gz/s)]&BUILT)?bankHeight(at,x,y,gx/s,gz/s):0;
    });
    const good=drops.map(d=>d>=.7*BANK_HEIGHT);
    if(!good.includes(true))continue;
    // Start behind a gap so a run is never split where the ring begins, then bridge short gaps.
    const start=Math.max(0,good.findIndex((_,i)=>![0,1,2,3].some(k=>good[(i+k)%n])));
    let run=[],gap=0;
    for(let k=0;k<n+5;k++){
      const i=(start+k)%n;
      if(k<n&&good[i]){run.push(i);gap=0;continue}
      if(++gap<=4||!run.length)continue;
      const line=run.map(i=>points[i]),size=median(run.map(i=>drops[i]));
      // The steep side is left of a counter-clockwise ring, so turn the line round.
      if(length(line)>=BANK_LENGTH&&size>=BANK_HEIGHT)out.push({kind:'steep',points:simplify(line,.5).reverse(),size});
      run=[];
    }
  }
  return out;
}
