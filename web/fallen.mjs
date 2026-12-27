import {noise} from './terrain.mjs';
// Worlds made with rules 3 have fallen trees where the forest is dense. Unlike a standing
// tree they stop a runner who holds one direction, so the way round has to be chosen.
export const windfall={
  step:16,       // metres between the places tried
  crowded:11,    // square metres for each tree, below which a forest is dense
  apart:2.6,     // metres left between two trunks, wide enough to pass
  edge:3,        // metres kept from paths, water, buildings and open land
  body:.22,      // half width of the runner
  glance:.85,    // how parallel to the trunk a runner must be to slip along it (32°)
  aside:.3,      // the same while a sideways key is held
};
const along=(s,x,z)=>Math.max(0,Math.min(1,((x-s.x)*s.dx+(z-s.z)*s.dz)/s.length**2));
const gap=(s,x,z)=>{const t=along(s,x,z);return Math.hypot(x-s.x-t*s.dx,z-s.z-t*s.dz)};
// Trunks as {x,z,dx,dz,length,r,conifer}, from the root end. Positions depend only on the
// world, so everybody meets the same ones. `blocked` tells about fences, cliffs and deep water.
export function fallen({width,height,land,trees,spawn,controls,features=[],stones=[]},{blocked=()=>false,at=()=>0}={}){
  if(!land)return [];
  const type=(x,z)=>x>=0&&z>=0&&x<width&&z<height?
    land.values[Math.floor(z/height*land.rows)*land.cols+Math.floor(x/width*land.cols)]:4;
  const cell=8,cols=Math.ceil(width/cell),rows=Math.ceil(height/cell),count=new Uint16Array(cols*rows),grown=new Map();
  const key=(x,z)=>Math.floor(x/8)+','+Math.floor(z/8);
  const hold=p=>{const k=key(p.x,p.z);if(!grown.has(k))grown.set(k,[]);grown.get(k).push(p)};
  for(const t of trees){
    if(t.x<0||t.z<0||t.x>=width||t.z>=height)continue;
    count[Math.floor(t.z/cell)*cols+Math.floor(t.x/cell)]++;
    hold({x:t.x,z:t.z,r:t.height<7?.45:.75});
  }
  for(const f of features)if(f.kind==='point')hold({...f.points[0],r:1.2+(f.height??1)});
  for(const p of stones)hold({...p,r:.8});
  function dense(x,z){
    if(type(x,z)===3)return true;
    const i=Math.floor(x/cell),j=Math.floor(z/cell);let n=0,area=0;
    for(let v=Math.max(0,j-1);v<=Math.min(rows-1,j+1);v++)for(let u=Math.max(0,i-1);u<=Math.min(cols-1,i+1);u++){n+=count[v*cols+u];area+=cell*cell}
    return area/Math.max(1,n)<windfall.crowded;
  }
  const wild=(x,z)=>[0,2,3].includes(type(x,z)),result=[],placed=new Map();
  const {step,edge}=windfall,ring=[[0,0],[edge,0],[-edge,0],[0,edge],[0,-edge]];
  // No closer than the gap to another trunk, sampled along both.
  const near=(x,z)=>{
    const i=Math.floor(x/16),j=Math.floor(z/16);
    for(let u=i-1;u<=i+1;u++)for(let v=j-1;v<=j+1;v++)
      if(placed.get(u+','+v)?.some(s=>gap(s,x,z)<windfall.apart+s.r))return true;
    return false;
  };
  function fits(x,z,dx,dz,length){
    const n=Math.ceil(length),y0=at(x,z),y1=at(x+dx,z+dz);
    if(Math.abs(y1-y0)>length*.35)return false;
    for(let k=0;k<=n;k++){
      const u=x+dx*k/n,v=z+dz*k/n,lift=y0+(y1-y0)*k/n-at(u,v);
      if(lift<-.25||lift>.45||near(u,v))return false;
      if(!ring.every(([a,b])=>wild(u+a,v+b)&&!blocked(u+a,v+b)))return false;
      if(Math.hypot(u-spawn.x,v-spawn.z)<10||controls.some(p=>Math.hypot(u-p.x,v-p.z)<7))return false;
      const i=Math.floor(u/8),j=Math.floor(v/8);
      for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++)
        if(grown.get(a+','+b)?.some(p=>Math.hypot(p.x-u,p.z-v)<p.r))return false;
    }
    return true;
  }
  for(let row=0;row*step<height;row++)for(let col=0;col*step<width;col++){
    const cx=(col+noise(col,row,51))*step,cz=(row+noise(col,row,52))*step;
    if(!dense(cx,cz))continue;
    // Trees stand close here, so look for a direction with room, and accept a shorter trunk.
    for(let n=0;n<16;n++){
      const length=(7+7*noise(col,row,53))*(n<8?1:.65),angle=2*Math.PI*(noise(col,row,54)+n*.381966);
      const dx=Math.cos(angle)*length,dz=Math.sin(angle)*length,x=cx-dx/2,z=cz-dz/2;
      if(!fits(x,z,dx,dz,length))continue;
      const s={x,z,dx,dz,length,r:.24+.012*length,conifer:noise(col,row,55)<.7,shade:noise(col,row,56)};
      result.push(s);
      const cells=new Set();
      for(let k=0;k<=4;k++)cells.add(Math.floor((x+dx*k/4)/16)+','+Math.floor((z+dz*k/4)/16));
      for(const k of cells){if(!placed.has(k))placed.set(k,[]);placed.get(k).push(s)}
      break;
    }
  }
  return result;
}
// Stops a runner on the way from one place to the next at a trunk. Moving away from it is
// always free, so nobody gets caught, and someone nearly parallel slips along. A runner who
// landed on a trunk steps off to either side.
export function trunks(list){
  const cells=new Map();
  for(const s of list){
    const own=new Set(),n=Math.ceil(s.length/4);
    for(let k=0;k<=n;k++)own.add(Math.floor((s.x+s.dx*k/n)/8)+','+Math.floor((s.z+s.dz*k/n)/8));
    for(const k of own){if(!cells.has(k))cells.set(k,[]);cells.get(k).push(s)}
  }
  function hit(x,z,tx,tz){
    const i=Math.floor(tx/8),j=Math.floor(tz/8);
    for(let u=i-1;u<=i+1;u++)for(let v=j-1;v<=j+1;v++)for(const s of cells.get(u+','+v)||[]){
      const d=gap(s,tx,tz),before=gap(s,x,z),near=s.r+windfall.body;
      if(d<near&&d<before-1e-9&&before>near-1e-6)return s;
    }
  }
  return (x,z,tx,tz,aside=false)=>{
    const glance=aside?windfall.aside:windfall.glance;
    const total=Math.hypot(tx-x,tz-z);
    if(!list.length||!total)return {x:tx,z:tz,stopped:null};
    const n=Math.ceil(total/.15),dx=(tx-x)/n,dz=(tz-z)/n;
    let stopped=null;
    for(let i=0;i<n;i++){
      const s=hit(x,z,x+dx,z+dz);
      if(!s){x+=dx;z+=dz;continue}
      const ux=s.dx/s.length,uz=s.dz/s.length,part=dx*ux+dz*uz;
      if(Math.abs(part)<glance*total/n||hit(x,z,x+part*ux,z+part*uz)){stopped=s;break}
      x+=part*ux;z+=part*uz;
    }
    return {x,z,stopped};
  };
}
