import * as T from 'three';

// Repeat the shared generator without drawing. Trunk radii depend on its position.
export function jump(seed,count){
 let base=16807n,result=BigInt(seed);const m=2147483647n;
 for(let n=BigInt(count);n>0n;n>>=1n){
  if(n&1n)result=result*base%m;
  base=base*base%m;
 }
 return Number(result);
}
// Split one axis into runs of cells about 80 m long, small enough to cull and upload.
export function spans(cells,metres,target=80){
 const size=Math.max(1,Math.min(64,Math.round(target*cells/metres)));
 const count=Math.max(1,Math.round(cells/size)),out=[];
 for(let i=0;i<count;i++)out.push([Math.round(i*cells/count),Math.round((i+1)*cells/count)]);
 return out;
}
const flat={cols:2,rows:2,values:[0,0,0,0]};
export function chunkGrid(grid,width,height){
 const g=grid||flat,out=[];
 for(const [z0,z1] of spans(g.rows-1,height))for(const [x0,x1] of spans(g.cols-1,width))
  out.push({x0,x1,z0,z1,x:(x0+x1)/2*width/(g.cols-1),z:(z0+z1)/2*height/(g.rows-1),
   radius:Math.hypot((x1-x0)*width/(g.cols-1),(z1-z0)*height/(g.rows-1))/2});
 return out;
}
const indices=new Map();
// The diagonal runs southwest to northeast, matching the height lookup.
function indexFor(nx,nz){
 const key=nx+','+nz;
 if(!indices.has(key)){
  const list=[];
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
   const a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1;
   list.push(a,b,d,a,d,c);
  }
  indices.set(key,new T.Uint16BufferAttribute(list,1));
 }
 return indices.get(key);
}
export function chunkGeometry(grid,width,height,{x0,x1,z0,z1},tint){
 const g=grid||flat,{cols,rows,values:h}=g,dx=width/(cols-1),dz=height/(rows-1);
 const n=(x1-x0+1)*(z1-z0+1),position=new Float32Array(3*n),normal=new Int16Array(4*n);
 let k=0;
 for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++,k++){
  const p=j*cols+i;
  position[3*k]=i*dx;position[3*k+1]=h[p];position[3*k+2]=-j*dz;
  // Heights from the neighbouring chunk keep the shading free of seams.
  const w=i?p-1:p,e=i<cols-1?p+1:p,s=j?p-cols:p,t=j<rows-1?p+cols:p;
  const u=(h[w]-h[e])/((e-w)*dx),v=(h[t]-h[s])/((t-s)/cols*dz),l=32767/Math.hypot(u,1,v);
  normal[4*k]=u*l;normal[4*k+1]=l;normal[4*k+2]=v*l;
 }
 const geo=new T.BufferGeometry();
 geo.setIndex(indexFor(x1-x0,z1-z0));
 geo.setAttribute('position',new T.BufferAttribute(position,3));
 geo.setAttribute('normal',new T.BufferAttribute(normal,4,true));
 if(tint){
  const colors=new Float32Array(3*n),c=new T.Color(tint);
  for(let i=0;i<n;i++){
   const value=.84+.08*Math.sin(position[3*i]/6)+.21*noise(position[3*i],position[3*i+2]);
   colors[3*i]=c.r*value;colors[3*i+1]=c.g*value;colors[3*i+2]=c.b*value;
  }
  geo.setAttribute('color',new T.BufferAttribute(colors,3));
 }
 geo.computeBoundingSphere();
 return geo;
}
// Stable value from 0 to 1 for a place, independent of the shared generator.
export function noise(x,z,salt=0){
 let n=Math.imul(Math.round(x*64)^salt*7919,374761393)+Math.imul(Math.round(z*64),668265263);
 n=Math.imul(n^n>>>13,1274126177);
 return ((n^n>>>16)>>>0)/4294967296;
}
