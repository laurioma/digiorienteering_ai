// Distances in world metres. Keep long, thin barriers solid at running speed.
// Fences and walls below this height can be climbed. The map symbols follow it.
export const impassable=f=>(f.height??1.5)>=1.2;
export function barriers(world){
 const {land,width,height}=world;
 const water=new Set(land?.deep);
 const cells=new Map(),walls=[];
 const fixtures=world.fixtures||[];
 const gates=fixtures.filter(p=>['gate','lift_gate','kissing_gate'].includes(p.kind));
 const opening=(x,z)=>gates.some(g=>Math.hypot(x-g.x,z-g.z)<1.55);
 function add(points,radius,gated=false){
   for(let i=1;i<points.length;i++){
     const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,len2=dx*dx+dz*dz;
     if(!len2)continue;
     const s={a,dx,dz,len2,radius,gated};
     walls.push(s);
     const n=Math.ceil(Math.sqrt(len2)/6);
     for(let k=0;k<=n;k++){
       const u=Math.floor((a.x+dx*k/n)/8),v=Math.floor((a.z+dz*k/n)/8);
       const key=u+','+v;
       if(!cells.has(key))cells.set(key,new Set());
       cells.get(key).add(s);
     }
   }
 }
 for(const f of world.fences||[])if(impassable(f))add(f.points,.32,true);
 for(const f of world.details||[])if(f.kind==='cliff'&&f.height>=1.2)add(f.points,.48);
 for(const f of world.buildings||[])add(f.points,.3);
 function blocked(x,z){
   if(water.size){
     const col=Math.min(land.cols-1,Math.floor(x/width*land.cols));
     const row=Math.min(land.rows-1,Math.floor(z/height*land.rows));
     if(water.has(row*land.cols+col))return true;
   }
   const u=Math.floor(x/8),v=Math.floor(z/8);
   for(let i=u-1;i<=u+1;i++)for(let j=v-1;j<=v+1;j++){
     const nearby=cells.get(i+','+j);
     if(!nearby)continue;
     for(const {a,dx,dz,len2,radius,gated} of nearby){
       const px=x-a.x,pz=z-a.z;
       const t=Math.max(0,Math.min(1,(px*dx+pz*dz)/len2));
       if((px-t*dx)**2+(pz-t*dz)**2<radius**2&&!(gated&&opening(x,z)))return true;
     }
   }
   return false;
 }
 function slide(x,z,tx,tz){
   const count=Math.ceil(Math.hypot(tx-x,tz-z)/.2);
   const dx=(tx-x)/count,dz=(tz-z)/count;
   // Allow misplaced legacy starts to escape an obstacle.
   let inside=blocked(x,z);
   for(let i=0;i<count;i++){
     if(inside||!blocked(x+dx,z))x+=dx;
     if(inside||!blocked(x,z+dz))z+=dz;
     if(inside)inside=blocked(x,z);
   }
   return {x,z};
 }
 return {blocked,opening,slide,walls};
}
