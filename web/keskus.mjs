import {gunzipSync,strFromU8} from 'fflate';
import {projection} from './osm.mjs';

const centre={lat:59.39038,lon:24.67894,metres:2000};
const grid=projection(centre);
function windowFor(area){
  const {dx,dy}=projection(area),m=area.metres;
  const scale=grid.dx/dx;
  const x=1050+(area.lon-centre.lon)*grid.dx-m*scale/2;
  const z=1050+(area.lat-centre.lat)*dy-m/2;
  if(x<0||z<0||x+m*scale>2100||z+m>2100)return null;
  return {x,z,scale,m};
}
let pending;
export async function hostedSurvey(area){
  if(!windowFor(area)||location.protocol==='file:')return null;
  if(!pending){
    const path=location.pathname.endsWith('/studio/')?'nomme-keskus.gz':'studio/nomme-keskus.gz';
    pending=fetch(path,{signal:AbortSignal.timeout(30000)}).then(async response=>{
      if(!response.ok)throw Error('Nõmme survey download failed.');
      const bytes=new Uint8Array(await response.arrayBuffer());
      return JSON.parse(strFromU8(bytes[0]===31?gunzipSync(bytes):bytes));
    }).catch(e=>{pending=null;throw e});
  }
  return cropSurvey(area,await pending);
}

export function cropSurvey(area,data){
  const box=windowFor(area);
  if(!box)return null;
  const {x,z,scale,m}=box;
  const [lat,lon,width]=data.area;
  if(lat!==centre.lat||lon!==centre.lon||width!==2100||data.cm.length!==1051**2)
    throw Error('Unexpected Nõmme survey grid.');
  const cm=[],h=data.cm,n=m===2000?1000:500;
  // Both grids run south to north. Source samples are two metres apart.
  for(let row=0;row<=n;row++){
    const v=(z+row*m/n)/2,j=Math.min(1049,Math.floor(v)),b=v-j;
    for(let col=0;col<=n;col++){
      const u=(x+col*m*scale/n)/2,i=Math.min(1049,Math.floor(u)),a=u-i;
      const k=j*1051+i;
      cm.push(Math.round((1-b)*((1-a)*h[k]+a*h[k+1])+b*((1-a)*h[k+1051]+a*h[k+1052])));
    }
  }
  const point=([east,north,...rest])=>[(east-x)/scale,north-z,...rest];
  const inside=([u,v])=>u>=0&&u<m&&v>=0&&v<m;
  const overlaps=ring=>ring.some(p=>p[0]>=0)&&ring.some(p=>p[0]<=m)&&ring.some(p=>p[1]>=0)&&ring.some(p=>p[1]<=m);
  const buildings=[];
  for(const [id,kind,height,outline,faces] of data.buildings){
    const ring=outline.map(point);
    if(overlaps(ring))buildings.push([id,kind,height,ring,faces.map(face=>face.map(r=>r.map(point)))]);
  }
  return {area:[area.lat,area.lon,m],cm,buildings,trees:data.trees.map(point).filter(inside),
    marks:data.marks.map(([kind,h,p])=>[kind,h,point(p)]).filter(a=>inside(a[2])),
    fences:data.fences.map(([kind,line])=>[kind,line.map(point)]).filter(a=>overlaps(a[1]))};
}
