import {barriers} from './barriers.mjs';

export const punchRadius=5;
const step=.5;
function inside(p,ring){
  let result=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a.z>p.z)!==(b.z>p.z)&&p.x<(b.x-a.x)*(p.z-a.z)/(b.z-a.z)+a.x)result=!result;
  }
  return result;
}
// Tests a route against the walls, fences and water that stop the runner. The grid is
// finer than the thinnest barrier, so nothing leaks through. Regions are found once,
// which keeps checks after each edit fast.
export function routeChecker(world){
  const {width,height,land,ground,buildings=[]}=world;
  const cols=Math.ceil(width/step),rows=Math.ceil(height/step);
  // 0 not visited, 1 blocked, 2 and up connected regions.
  const label=new Uint16Array(cols*rows),{walls,opening}=barriers(world),deep=new Set(land?.deep);
  const index=p=>Math.min(rows-1,Math.floor(p.z/step))*cols+Math.min(cols-1,Math.floor(p.x/step));
  const grid=(g,p)=>Math.min(g.rows-1,Math.floor(p.z/height*g.rows))*g.cols+Math.min(g.cols-1,Math.floor(p.x/width*g.cols));
  if(deep.size)for(let j=0,i=0;j<rows;j++)for(let k=0;k<cols;k++,i++)
    if(deep.has(grid(land,{x:(k+.5)*step,z:(j+.5)*step})))label[i]=1;
  for(const {a,dx,dz,len2,radius,gated} of walls){
    const parts=Math.ceil(Math.sqrt(len2)/4);
    for(let n=0;n<parts;n++){
      const x=[a.x+dx*n/parts,a.x+dx*(n+1)/parts].sort((p,q)=>p-q),z=[a.z+dz*n/parts,a.z+dz*(n+1)/parts].sort((p,q)=>p-q);
      for(let j=Math.max(0,Math.floor((z[0]-radius)/step));j<rows&&j*step<=z[1]+radius;j++)
        for(let k=Math.max(0,Math.floor((x[0]-radius)/step));k<cols&&k*step<=x[1]+radius;k++){
          const u=(k+.5)*step,v=(j+.5)*step,t=Math.max(0,Math.min(1,((u-a.x)*dx+(v-a.z)*dz)/len2));
          if((u-a.x-t*dx)**2+(v-a.z-t*dz)**2<radius**2&&!(gated&&opening(u,v)))label[j*cols+k]=1;
        }
    }
  }
  let regions=1;
  const sizes=[];
  function region(start){
    if(label[start])return label[start];
    const id=++regions;
    let frontier=[start],count=0;
    label[start]=id;
    while(frontier.length){
      const next=[];
      count+=frontier.length;
      for(const i of frontier){
        const k=i%cols;
        if(k&&!label[i-1]){label[i-1]=id;next.push(i-1)}
        if(k<cols-1&&!label[i+1]){label[i+1]=id;next.push(i+1)}
        if(i>=cols&&!label[i-cols]){label[i-cols]=id;next.push(i-cols)}
        if(i+cols<label.length&&!label[i+cols]){label[i+cols]=id;next.push(i+cols)}
      }
      frontier=next;
    }
    sizes[id]=count;
    return id;
  }
  function reachable(p,id){
    const r=punchRadius;
    for(let j=Math.max(0,Math.floor((p.z-r)/step));j<rows&&j*step<=p.z+r;j++)
      for(let k=Math.max(0,Math.floor((p.x-r)/step));k<cols&&k*step<=p.x+r;k++)
        if(label[j*cols+k]===id&&Math.hypot((k+.5)*step-p.x,(j+.5)*step-p.z)<=r)return true;
    return false;
  }
  const place=p=>buildings.some(b=>inside(p,b.points))?'inside a building':
    deep.has(land&&grid(land,p))?'in deep water':label[index(p)]===1?'on a wall, fence or cliff':null;
  // Levels: fail cannot be punched, fix is in a bad place, note is worth a look.
  return ([start,...controls])=>{
    const issues=[],name=i=>i===controls.length?'Finish':'Control '+i;
    const add=(index,level,text)=>issues.push({index,level,text:(index?name(index):'Start')+' '+text});
    const where=place(start);
    if(where){add(0,'fail','is '+where+'.');return issues}
    const home=region(index(start));
    const lost=controls.filter(p=>!reachable(p,home));
    if(controls.length&&lost.length===controls.length&&controls.some(p=>!place(p)&&sizes[region(index(p))]>sizes[home])){
      add(0,'fail','is closed in by fences, walls or water.');
      return issues;
    }
    controls.forEach((p,i)=>{
      const bad=place(p);
      if(lost.includes(p))add(i+1,'fail','cannot be reached. It is '+(bad||'closed in by fences, walls or water')+'.');
      else if(bad)add(i+1,'fix','is '+bad+'.');
      else if(region(index(p))!==home)add(i+1,'fix','is behind a fence or wall.');
      else if(ground?.values[grid(ground,p)]===8)add(i+1,'note','is in a private yard.');
    });
    if(ground?.values[grid(ground,start)]===8)add(0,'note','is in a private yard.');
    return issues;
  };
}
