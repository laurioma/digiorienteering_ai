import {projection} from './osm.mjs';
import {clipLine,clipRing,ringArea} from './geometry.mjs';
import {findLandforms} from './landforms.mjs';

// Reads heights and map data straight from the public services of Maa- ja Ruumiamet
// and returns the same survey pack as tools/estonia.py, without single trees and roof models.
const WCS='https://teenus.maaamet.ee/ows/wcs-dtm?service=WCS&version=1.0.0&request=GetCoverage&coverage=dtm-1&crs=EPSG:3301&format=GTiff';
const TREES='https://teenus.maaamet.ee/ows/wcs-dsm?service=WCS&version=1.0.0&request=GetCoverage&coverage=ndsm-5&crs=EPSG:3301&format=GTiff';
const TREE_CELL=5;     // m, the resolution of the tree heights
const WFS='https://gsavalik.envir.ee/geoserver/etak/wfs?service=WFS&version=1.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326';
const NATURE='https://gsavalik.envir.ee/geoserver/wfs?service=WFS&version=1.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326';
const MARGIN=30;       // m of terrain around the square, for slopes and landforms on its edge
const IDLE=20000;      // ms without any data before a request is given up
const PATIENCE=60000;  // ms after which no more map layers are requested
const CAP=5000;        // the service cuts longer results without an error
const SLIVER=2;        // m2 or half as many metres; smaller clipped pieces are dropped
const SPARSE=10000;    // m2; an open area with one scattered-tree symbol per hectare is rough
const SCATTER='305_puittaimestik_p';
// Layer, name for the player, attributes. Large layers first, so they do not wait for each other.
const LAYERS=[['401_hoone_ka','buildings','tyyp_tekst,korgus_m'],['501_tee_j','roads and paths','tyyp_tekst,laius'],
  ['501_tee_a','paved areas','tyyp_tekst'],['305_puittaimestik_a','forest','tyyp_tekst'],
  ['304_lage_a','open land','tyyp_tekst'],['302_ou_a','yards','tyyp_tekst'],['301_muu_kolvik_a','green areas','tyyp_tekst'],
  ['301_muu_kolvik_ka','sports grounds and quarries','tyyp_tekst'],['303_haritav_maa_a','fields','tyyp_tekst'],
  ['306_margala_a','bogs and marshes','tyyp_tekst'],['306_margala_ka','reed beds','tyyp_tekst'],['201_meri_a','sea',''],
  ['202_seisuveekogu_a','lakes and ponds',''],['203_vooluveekogu_a','rivers',''],
  ['203_vooluveekogu_j','streams and ditches','tyyp_tekst,telje_tyyp_tekst,laius_tekst'],['405_piire_j','fences','tyyp_tekst'],
  ['102_nolv_j','slopes',''],['103_pinnavorm_j','earth walls','tyyp_tekst'],['206_truup_j','culverts',''],
  ['305_puittaimestik_j','tree rows',''],['502_roobastee_j','railways',''],['503_siht_j','cut lines',''],
  ['101_kivi_p','boulders','tyyp_tekst,korgus'],['402_korgrajatis_p','towers','tyyp_tekst,korgus'],
  [SCATTER,'scattered trees','tyyp_tekst']];
// The overview layer comes first, so detailed areas are drawn over it.
const GROUND=['301_muu_kolvik_ka','302_ou_a','301_muu_kolvik_a','303_haritav_maa_a','304_lage_a',
  '305_puittaimestik_a','306_margala_a','306_margala_ka','501_tee_a','201_meri_a','202_seisuveekogu_a','203_vooluveekogu_a'];
const AREAS=new Map(Object.entries({'Mets':'forest','Põõsastik':'rough','Muu lage':'open','Rohumaa':'open','Põld':'open',
  'Aianduslik maa':'open','Liivane ala':'sand','Karjäär':'sand','Jäätmaa':'rough','Haljasala':'green','Kalmistu':'green',
  'Eraõu':'yard','Tootmisõu':'yard','Parkla':'parking','Sport':'sport','Spordikompleks':'sport',
  'Madalsoo':'marsh','Raba':'marsh','Soovik':'marsh','Õõtsik':'marsh','Roostik':'marsh'}));
const STREAM_WIDTH=new Map([['1-2 m',1.5],['2-4 m',3],['4-6 m',5],['6-8 m',7]]);

export function inEstonia({lat,lon,metres}){
  const dy=metres/2/111320,dx=dy/Math.cos(lat*Math.PI/180);
  return metres>0&&lat-dy>=57.49&&lat+dy<=59.85&&lon-dx>=21.7&&lon+dx<=28.25;
}

// EPSG:3301, Lambert conformal conic with two standard parallels on GRS80.
const RAD=Math.PI/180,A=6378137,FLAT=1/298.257222101,E=Math.sqrt(FLAT*(2-FLAT)),EAST0=500000,NORTH0=6375000;
const scaleAt=p=>Math.cos(p)/Math.sqrt(1-(E*Math.sin(p))**2);
const conic=p=>Math.tan(Math.PI/4-p/2)/((1-E*Math.sin(p))/(1+E*Math.sin(p)))**(E/2);
const P1=(59+1/3)*RAD,P2=58*RAD,N=Math.log(scaleAt(P1)/scaleAt(P2))/Math.log(conic(P1)/conic(P2));
const K=A*scaleAt(P1)/(N*conic(P1)**N),radius=lat=>K*conic(lat*RAD)**N,turn=lon=>N*(lon-24)*RAD;
const R0=radius(57.51755393055556);
const place=(r,t)=>[EAST0+r*Math.sin(t),NORTH0+R0-r*Math.cos(t)];
export const toGrid=(lon,lat)=>place(radius(lat),turn(lon));
export function toGps(east,north){
  const x=east-EAST0,y=R0-north+NORTH0,t=(Math.hypot(x,y)/K)**(1/N);
  let p=Math.PI/2-2*Math.atan(t);
  for(let i=0;i<6;i++)p=Math.PI/2-2*Math.atan(t*((1-E*Math.sin(p))/(1+E*Math.sin(p)))**(E/2));
  return [24+Math.atan2(x,y)/N/RAD,p/RAD];
}

// The service sends plain float32 strips. Strips without any data may have no bytes at all,
// and the last strip may be padded to full height.
export function readTiff(buffer){
  const view=new DataView(buffer),check=ok=>{if(!ok)throw Error('Unexpected terrain file.')};
  check(buffer.byteLength>8&&view.getUint32(0,true)===0x2a4949);
  const start=view.getUint32(4,true),tags=new Map(),sizes={2:1,3:2,4:4,12:8};
  check(start+2<=buffer.byteLength);
  const count=view.getUint16(start,true);
  check(start+2+12*count<=buffer.byteLength);
  for(let i=0;i<count;i++){
    const at=start+2+12*i,type=view.getUint16(at+2,true),n=view.getUint32(at+4,true),size=sizes[type];
    if(!size)continue;
    const from=n*size>4?view.getUint32(at+8,true):at+8;
    check(from+n*size<=buffer.byteLength);
    tags.set(view.getUint16(at,true),Array.from({length:n},(_,j)=>type===2?String.fromCharCode(view.getUint8(from+j)):
      type===3?view.getUint16(from+2*j,true):type===4?view.getUint32(from+4*j,true):view.getFloat64(from+8*j,true)));
  }
  const tag=(key,usual)=>tags.get(key)?.[0]??usual;
  const width=tag(256),height=tag(257),rows=Math.min(tag(278,height),height),offsets=tags.get(273),bytes=tags.get(279);
  check(width>0&&height>0&&width*height<=2e7&&rows>0&&tag(258)===32&&tag(259,1)===1&&tag(277,1)===1&&tag(339)===3);
  check(offsets?.length===Math.ceil(height/rows)&&bytes?.length===offsets.length);
  const [px,py]=tags.get(33550)||[],[i,j,,west,north]=tags.get(33922)||[];
  check(px>0&&px===py&&i===0&&j===0&&Number.isFinite(west)&&Number.isFinite(north));
  const values=new Float32Array(width*height),target=new Uint8Array(values.buffer);
  offsets.forEach((from,k)=>{
    const length=4*width*Math.min(rows,height-k*rows);
    check(bytes[k]===0||(bytes[k]===length||bytes[k]===4*width*rows)&&from+length<=buffer.byteLength);
    if(bytes[k])target.set(new Uint8Array(buffer,from,length),4*width*rows*k);
  });
  const nodata=tags.has(42113)?parseFloat(tags.get(42113).join('')):NaN;
  return {values,width,height,west,north,pixel:px,nodata};
}

// Ground outside the survey is exactly 0: the sea, but also Peipsi and land across the border.
// Next to low ground it stays 0. Elsewhere it repeats the nearest known height, never a cliff.
function fillGaps({values,width,pixel}){
  const gap=new Uint8Array(values.length),queue=[],rim=[];
  const around=(i,visit)=>{
    const x=i%width;
    if(x)visit(i-1);
    if(x<width-1)visit(i+1);
    if(i>=width)visit(i-width);
    if(i<values.length-width)visit(i+width);
  };
  for(let i=0;i<values.length;i++)if(!values[i])gap[i]=1;
  for(let i=0;i<values.length;i++)if(gap[i]===1){
    const cells=[i],edge=new Set();
    gap[i]=2;
    for(let c=0;c<cells.length;c++)around(cells[c],j=>{
      if(gap[j]===1){gap[j]=2;cells.push(j)}else if(!gap[j])edge.add(j);
    });
    const levels=[...edge].map(j=>values[j]).sort((a,b)=>a-b);
    if(!levels.length||levels[Math.floor(levels.length/10)]<3)continue;
    for(const c of cells)gap[c]=3;
    // Coarse pixels on the edge are averages with the missing ground.
    if(pixel>1)rim.push(...edge);
  }
  for(const j of rim)gap[j]=3;
  for(let i=0;i<values.length;i++)if(!gap[i])around(i,j=>{if(gap[j]===3){gap[j]=4;values[j]=values[i];queue.push(j)}});
  for(let q=0;q<queue.length;q++)around(queue[q],j=>{if(gap[j]===3){gap[j]=4;values[j]=values[queue[q]];queue.push(j)}});
  return queue.length/values.length;
}
function sampler({values,width,height,west,north,pixel}){
  return (east,up)=>{
    const c=(east-west)/pixel-.5,r=(north-up)/pixel-.5,x=Math.floor(c),y=Math.floor(r),a=c-x,b=r-y,i=y*width+x;
    return x<0||y<0||x>=width-1||y>=height-1?NaN:
      (1-b)*((1-a)*values[i]+a*values[i+1])+b*((1-a)*values[i+width]+a*values[i+width+1]);
  };
}
// The studio's north-up grid, south row first, including grid convergence.
function sampleGrid(frame,at){
  const n=frame.m===2000?1000:500,cm=[],turns=[];
  for(let i=0;i<=n;i++)turns.push(turn(frame.west+(frame.east-frame.west)*i/n));
  for(let j=0;j<=n;j++){
    const r=radius(frame.south+(frame.north-frame.south)*j/n);
    for(let i=0;i<=n;i++)cm.push(Math.round(100*at(...place(r,turns[i]))));
  }
  return cm;
}

async function download(url,signal,progress){
  signal?.throwIfAborted();
  const stop=new AbortController(),cancel=()=>stop.abort(signal.reason);
  let timer;
  const wait=()=>{clearTimeout(timer);timer=setTimeout(()=>stop.abort(Error('The service did not answer in time.')),IDLE)};
  signal?.addEventListener('abort',cancel);
  try{
    wait();
    const response=await fetch(url,{signal:stop.signal});
    if(!response.ok)throw Error('The service returned '+response.status+'.');
    const parts=[];
    let size=0;
    for(const reader=response.body.getReader();;){
      const {done,value}=await reader.read();
      if(done)break;
      wait();parts.push(value);size+=value.length;progress?.(size);
    }
    const bytes=new Uint8Array(size);
    size=0;
    for(const part of parts){bytes.set(part,size);size+=part.length}
    return bytes;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel)}
}
async function twice(work,signal){
  try{return await work()}
  catch(e){
    signal?.throwIfAborted();
    if(e.final)throw e;
    await new Promise(done=>setTimeout(done,400));
    signal?.throwIfAborted();
    return work();
  }
}

async function terrain(frame,signal,progress){
  const pixel=frame.m===2000?2:1,corners=[frame.west,frame.east].flatMap(u=>[frame.south,frame.north].map(v=>toGrid(u,v)));
  const [low,high]=[Math.min,Math.max].map((pick,k)=>[0,1].map(i=>
    pixel*(k?Math.ceil:Math.floor)((pick(...corners.map(c=>c[i]))+(k?MARGIN:-MARGIN))/pixel)));
  const width=(high[0]-low[0])/pixel,height=(high[1]-low[1])/pixel,total=4*width*height;
  let best=0;
  const report=size=>progress?.('heights',best=Math.max(best,Math.min(size,total)),total);
  report(0);
  return twice(async()=>{
    const bytes=await download(`${WCS}&bbox=${[...low,...high]}&width=${width}&height=${height}`,signal,report);
    if(bytes[0]===60){
      if(new TextDecoder().decode(bytes).includes('outside requested coverage'))return null;
      throw Error('The terrain service reported an error.');
    }
    const grid=readTiff(bytes.buffer);
    if(grid.width!==width||grid.height!==height||grid.pixel!==pixel||grid.west!==low[0]||grid.north!==high[1])
      throw Error('Unexpected terrain grid.');
    grid.values.forEach((v,i,all)=>{if(v===grid.nodata||!(v>-50&&v<400))all[i]=0});
    return grid;
  },signal);
}

// The model holds the mean of each cell with the gaps between crowns, about half of the
// tree height in the forest register. Low growth has no such gaps.
const treeTop=mean=>Math.min(40,mean<=2?mean:2+1.9*(mean-2));
// Height of trees above the ground in 5 m cells, south row first. The model also holds
// buildings, so they are cleared with a margin for cells that lie half on a roof.
async function treeHeights(frame,signal){
  const c=TREE_CELL,corners=[frame.west,frame.east].flatMap(u=>[frame.south,frame.north].map(v=>toGrid(u,v)));
  const [low,high]=[Math.min,Math.max].map((pick,k)=>[0,1].map(i=>c*(k?Math.ceil:Math.floor)(pick(...corners.map(p=>p[i]))/c)));
  const width=(high[0]-low[0])/c,height=(high[1]-low[1])/c;
  const grid=await twice(async()=>readTiff((await download(`${TREES}&bbox=${[...low,...high]}&width=${width}&height=${height}`,signal)).buffer),signal);
  if(grid.width!==width||grid.height!==height||grid.pixel!==c||grid.west!==low[0]||grid.north!==high[1])throw Error('Unexpected tree heights.');
  const cols=Math.ceil(frame.m/c),values=[];
  for(let j=0;j<cols;j++)for(let i=0;i<cols;i++){
    const [e,n]=toGrid(frame.west+(i+.5)*c/frame.dx,frame.south+(j+.5)*c/frame.dy);
    const v=grid.values[Math.min(height-1,Math.max(0,Math.floor((high[1]-n)/c)))*width+Math.min(width-1,Math.max(0,Math.floor((e-low[0])/c)))];
    values.push(v!==grid.nodata&&v>0&&v<60?Math.round(treeTop(v)):0);
  }
  return {cell:c,cols,rows:cols,values};
}
export function clearBuildings({cell,cols,rows,values},buildings,margin=3.5){
  for(const ring of buildings){
    const side=k=>ring.map(p=>p[k]),range=(k,n)=>[Math.max(0,Math.floor((Math.min(...side(k))-margin)/cell)),Math.min(n-1,Math.floor((Math.max(...side(k))+margin)/cell))];
    const [i0,i1]=range(0,cols),[j0,j1]=range(1,rows);
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const p=[(i+.5)*cell,(j+.5)*cell];
      if(contains([ring],p)||ring.some((b,n)=>{
        if(!n)return false;
        const a=ring[n-1],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
        return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)<margin;
      }))values[j*cols+i]=0;
    }
  }
}

// Flatten a GeoJSON layer to simple parts. One bad geometry makes the whole layer suspect.
function simple(data,key='etak_id'){
  const check=ok=>{if(!ok)throw Error('Unexpected map layer.')};
  check(data?.type==='FeatureCollection'&&Array.isArray(data.features));
  const n=data.features.length;
  if(n>=CAP||(data.numberMatched??n)!==n)throw Object.assign(Error('Incomplete map layer.'),{final:true});
  const point=p=>check(Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90);
  const line=(l,least)=>{check(Array.isArray(l)&&l.length>=least);l.forEach(point)};
  const seen=new Set(),out=[];
  for(const {geometry,properties} of data.features){
    check(properties&&geometry!==undefined);
    const id=properties[key];
    if(!geometry||seen.has(id))continue;
    check(Number.isInteger(id));
    seen.add(id);
    const type=geometry.type.replace('Multi','');
    for(const shape of type===geometry.type?[geometry.coordinates]:geometry.coordinates){
      let rings;
      if(type==='Point'){point(shape);rings=[[shape]]}
      else if(type==='LineString'){line(shape,2);rings=[shape]}
      else{check(type==='Polygon'&&shape.length);shape.forEach(r=>line(r,4));rings=shape}
      const box=[Infinity,Infinity,-Infinity,-Infinity];
      for(const [x,y] of rings[0]){
        box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);
      }
      out.push({id,type,props:properties,rings,box});
    }
  }
  return out;
}
const kindOf=(code,f)=>code[0]==='2'?'water':AREAS.get(f.props.tyyp_tekst);
const touches=(b,f)=>b[2]>=f.west&&b[0]<=f.east&&b[3]>=f.south&&b[1]<=f.north;

async function layers(frame,signal,progress){
  const found={},jobs={},failed=new Set(),end=Date.now()+PATIENCE,queue=LAYERS.slice();
  let done=0;
  progress?.('map',0,LAYERS.length);
  async function read([code,,fields],box){
    try{
      const url=`${WFS}&typeName=etak:e_${code}&propertyName=shape,etak_id${fields&&','+fields}&bbox=${box.map(v=>v.toFixed(8))},EPSG:4326`;
      found[code]=box.length?await twice(async()=>{
        if(Date.now()>end)throw Object.assign(Error('The map service is too slow.'),{final:true});
        return simple(JSON.parse(new TextDecoder().decode(await download(url,signal))));
      },signal):[];
    }catch(e){
      signal?.throwIfAborted();
      console.warn('Map layer '+code+' skipped:',e.message);
      found[code]=[];failed.add(code);
    }
    progress?.('map',++done,LAYERS.length);
  }
  // Scattered trees make a whole area rough, so count them beyond the square as well.
  async function scattered(layer){
    await Promise.all(GROUND.map(code=>jobs[code]));
    const open=GROUND.flatMap(code=>found[code].filter(f=>kindOf(code,f)==='open'&&touches(f.box,frame)));
    await read(layer,open.length?[0,1,2,3].map(i=>open.reduce((v,f)=>(i<2?Math.min:Math.max)(v,f.box[i]),i<2?Infinity:-Infinity)):[]);
  }
  await Promise.all(Array.from({length:4},async()=>{
    for(let layer;layer=queue.shift();)await (jobs[layer[0]]=layer[0]===SCATTER?scattered(layer):
      read(layer,[frame.west,frame.south,frame.east,frame.north]));
  }));
  return {found,missing:LAYERS.filter(l=>failed.has(l[0])).map(l=>l[1])};
}

// Forest stands with their main species and age, and springs, from the environment
// registers. The map works without them.
// Square metres for each tree of a stand, from the basal area (m² of trunk in a hectare)
// and the usual trunk width for the height. Zero when the register does not say.
export function standRoom(height,basal){
  if(!(height>=3&&basal>=2))return 0;
  const width=height*.0115;
  return Math.round(10*Math.min(45,Math.max(6,1e4*Math.PI*width*width/4/basal)))/10;
}
async function nature(frame,signal){
  const read=(layer,fields)=>twice(async()=>simple(JSON.parse(new TextDecoder().decode(await download(
    `${NATURE}&typeName=${layer}&propertyName=shape,id${fields}&bbox=${[frame.west,frame.south,frame.east,frame.north].map(v=>v.toFixed(8))},EPSG:4326`,signal))),'id'),signal);
  const missing=[],either=(work,name)=>work.catch(e=>{
    signal?.throwIfAborted();
    console.warn(name+' skipped:',e.message);
    missing.push(name);return [];
  });
  const [stands,springs]=await Promise.all([either(read('metsaregister:eraldis',',peapuuliik_kood,keskm_vanus,korgus,rpindala_1,rpindala_2'),'forest register'),
    either(read('eelis:kr_allikas',''),'springs')]);
  return {stands,springs,missing};
}

const median=v=>{
  if(!v.length)return 0;
  v.sort((a,b)=>a-b);
  return (v[(v.length-1)>>1]+v[v.length>>1])/2;
};
// Value beside a line at every fourth metre, from a point and the unit normal on its right.
function beside(points,measure){
  const values=[];
  let start=0,next=.5,total=0;
  for(let i=1;i<points.length;i++)total+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  const at=(d,i,from)=>{
    for(;;i++){
      const [a,b]=[points[i-1],points[i]],l=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(d<=from+l||i===points.length-1){const t=l&&(d-from)/l;return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]}
      from+=l;
    }
  };
  for(let i=1;i<points.length;i++){
    const l=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
    for(;next<total-1&&next<=start+l;next+=4){
      const a=at(next,i,start),b=at(next+1,i,start),size=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const value=size?measure(a[0],a[1],(b[1]-a[1])/size,(a[0]-b[0])/size):NaN;
      if(Number.isFinite(value))values.push(value);
    }
    start+=l;
  }
  return median(values);
}
const metresOf=v=>v>=.5?Math.round(v*10)/10:null;
// Mapped slope line with its lower side on the right, and the median drop beside it.
function slope(points,at){
  const [right,left]=[1,-1].map(side=>beside(points,(x,y,nx,ny)=>{
    let low=Infinity;
    for(let k=0;k<13;k+=2)low=Math.min(low,at(x+k*side*nx,y+k*side*ny));
    return at(x-2*side*nx,y-2*side*ny)-low;
  }));
  return {turned:right<left,value:metresOf(Math.max(right,left))};
}
// Median height of a mapped wall above the higher of its two sides.
const wall=(points,at)=>metresOf(beside(points,(x,y,nx,ny)=>{
  const across=Array.from({length:21},(_,k)=>at(x+(k-10)*nx,y+(k-10)*ny));
  return Math.max(...across.slice(7,14))-Math.max(Math.min(...across.slice(0,10)),Math.min(...across.slice(11)));
}));
function contains(rings,[x,y]){
  let inside=false;
  for(const ring of rings)for(let i=1;i<ring.length;i++){
    const [a,b]=ring[i-1],[c,d]=ring[i];
    if(b>y!==d>y&&x<a+(y-b)/(d-b)*(c-a))inside=!inside;
  }
  return inside;
}

function convert(frame,found,at){
  const cm2=v=>Math.round(v*100)/100,tidy=points=>points.map(p=>p.map(cm2)),grid=points=>points.map(p=>toGrid(p[0],p[1]));
  const local=points=>points.map(p=>[(p[0]-frame.west)*frame.dx,(p[1]-frame.south)*frame.dy]);
  const near=code=>found[code].filter(f=>touches(f.box,frame));
  const span=points=>points.reduce((sum,p,i)=>i?sum+Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1]):0,0);
  const cut=(f,least)=>clipLine(local(f.rings[0]),frame.m).filter(p=>span(p)>=least).map(tidy);
  const buildings=near('401_hoone_ka').map(f=>[f.id,f.props.tyyp_tekst,f.props.korgus_m||null,tidy(local(f.rings[0])),[]]);
  const fences=near('405_piire_j').flatMap(f=>cut(f,.1).map(p=>[f.props.tyyp_tekst,p]));
  const marks=['101_kivi_p','402_korgrajatis_p'].flatMap(near)
    .map(f=>[f.props.tyyp_tekst,f.props.korgus||null,...tidy(local(f.rings[0]))]);
  const areas=[],lines=[],trees=found[SCATTER].filter(f=>f.props.tyyp_tekst==='Harvik').map(f=>f.rings[0][0]);
  for(const code of GROUND)for(const f of near(code)){
    let kind=kindOf(code,f);
    if(!kind)continue;
    const [outer,...holes]=f.rings.map(r=>clipRing(local(r),frame.m)).map((r,i)=>i&&ringArea(r)<SLIVER?[]:r);
    if(ringArea(outer)<SLIVER)continue;
    if(kind==='open'){
      const size=f.rings.reduce((sum,r,i)=>sum+(i?-1:1)*ringArea(grid(r)),0);
      const inside=trees.filter(([x,y])=>x>=f.box[0]&&x<=f.box[2]&&y>=f.box[1]&&y<=f.box[3]&&contains(f.rings,[x,y]));
      if(inside.length*SPARSE>=size)kind='rough';
    }
    areas.push([kind,[outer,...holes.filter(r=>r.length)].map(tidy)]);
  }
  const add=(code,describe)=>{
    for(const f of near(code)){
      const [kind,value=null,turned]=describe(f.props,f)||[];
      if(kind)for(const p of cut(f,SLIVER/2))lines.push([kind,turned?p.reverse():p,value]);
    }
  };
  add('501_tee_j',p=>p.tyyp_tekst==='Rada'?['path']:['road',p.laius||null]);
  // Imaginary axes only join streams through lakes.
  add('203_vooluveekogu_j',p=>p.telje_tyyp_tekst==='Mõtteline telg'?null:
    [p.telje_tyyp_tekst==='Maa-alune telg'?'culvert':p.tyyp_tekst==='Kraav'?'ditch':'stream',STREAM_WIDTH.get(p.laius_tekst)]);
  add('502_roobastee_j',()=>['rail']);
  add('206_truup_j',()=>['culvert']);
  add('305_puittaimestik_j',()=>['tree_row']);
  add('503_siht_j',()=>['clearing']);
  add('102_nolv_j',(p,f)=>{const {value,turned}=slope(grid(f.rings[0]),at);return ['slope',value,turned]});
  // Defence trenches are dry, so they are small gullies rather than ditches.
  add('103_pinnavorm_j',(p,f)=>p.tyyp_tekst==='Vall'?['bank',wall(grid(f.rings[0]),at)]:['gully']);
  return {trees:[],buildings,fences,marks,landforms:[],lines,areas};
}

export async function liveSurvey(area,{signal,progress}={}){
  signal?.throwIfAborted();
  const {dx,dy}=projection(area),{lat,lon,metres:m}=area,r=m/2;
  if(!inEstonia(area))return null;
  const frame={m,dx,dy,west:lon-r/dx,east:lon+r/dx,south:lat-r/dy,north:lat+r/dy};
  let grid;
  try{grid=await terrain(frame,signal,progress)}
  catch(e){
    signal?.throwIfAborted();
    throw Error('Ground heights could not be downloaded.',{cause:e});
  }
  if(!grid||!sampleGrid(frame,sampler(grid)).some(v=>v))return null;
  const filled=fillGaps(grid),at=sampler(grid),cm=sampleGrid(frame,at);
  // The map works without tree heights, so a failure is only reported.
  progress?.('trees');
  // The registers share a server with the map layers, so they wait their turn.
  const [[{found,missing},wild],canopy]=await Promise.all([layers(frame,signal,progress).then(async map=>[map,await nature(frame,signal)]),treeHeights(frame,signal).then(found=>{progress?.('trees',1,1);return found},e=>{
    signal?.throwIfAborted();
    console.warn('Tree heights skipped:',e.message);
    progress?.('trees',1,1);
  })]);
  if(!canopy)missing.push('tree heights');
  missing.push(...wild.missing);
  const metres=ring=>ring.map(p=>[(p[0]-frame.west)*dx,(p[1]-frame.south)*dy]),round=ring=>ring.map(p=>p.map(v=>Math.round(v*10)/10));
  const stands=wild.stands.flatMap(f=>{
    const [outer,...holes]=f.rings.map(r=>clipRing(metres(r),m));
    return /^[A-Z]{2}$/.test(f.props.peapuuliik_kood)&&ringArea(outer)>=100?
      [[f.props.peapuuliik_kood,Math.min(400,Math.max(0,Math.round(f.props.keskm_vanus)||0)),[outer,...holes.filter(r=>ringArea(r)>=100)].map(round),
        standRoom(f.props.korgus,f.props.rpindala_1),f.props.rpindala_2>=2]]:[];
  });
  const springs=wild.springs.flatMap(f=>metres(f.rings[0])).filter(p=>p.every(v=>v>=0&&v<m)).map(([x,z])=>['Allikas',null,round([[x,z]])[0]]);
  const registers=[stands.length&&'metsaregister',springs.length&&'EELIS'].filter(Boolean);
  const today=new Date(),two=n=>String(n).padStart(2,'0');
  const pack={area:[lat,lon,m],cm,...convert(frame,found,at),
    credits:`ETAK, DTM${canopy?', DSM':''} ${two(today.getDate())}.${two(today.getMonth()+1)}.${today.getFullYear()}`+
      (registers.length?' · Kliimaministeerium · '+registers.join(', ')+' CC BY 4.0':''),missing};
  pack.marks.push(...springs);
  if(stands.length)pack.stands=stands;
  if(canopy){clearBuildings(canopy,pack.buildings.map(b=>b[3]));pack.canopy=canopy}
  // Full terrain for finding landforms. Not enumerable, so copies and saved sessions leave it out.
  const {values,width,height,west,north,pixel}=grid;
  const local=(east,up)=>{const [u,v]=toGps(east,up);return [(u-frame.west)*dx,(v-frame.south)*dy]};
  return Object.defineProperty(pack,'terrain',{value:{values,width,height,west,north,pixel,filled,local}});
}

// Adds landforms found in the full terrain. Kept apart, because the search takes a moment.
export function addLandforms(pack){
  const {values,width,height,west,north,pixel,local}=pack.terrain,[lat,lon,m]=pack.area;
  const {dx,dy}=projection({lat,lon,metres:m}),r=m/2,south=north-height*pixel;
  const grid=points=>points.map(([x,z])=>{
    const [e,n]=toGrid(lon+(x-r)/dx,lat+(z-r)/dy);
    return [e-west,n-south];
  });
  const rows=new Float32Array(values.length);
  for(let j=0;j<height;j++)rows.set(values.subarray((height-1-j)*width,(height-j)*width),j*width);
  const lines=(...kinds)=>pack.lines.filter(l=>kinds.includes(l[0])),rings=(...kinds)=>pack.areas.filter(a=>kinds.includes(a[0]));
  const found=findLandforms({width,height,cell:pixel,values:rows,buildings:pack.buildings.map(b=>grid(b[3])),
    roads:[...lines('path').map(l=>({points:grid(l[1]),width:1})),...lines('road').map(l=>({points:grid(l[1]),width:l[2]||4}))],
    rails:lines('rail').map(l=>({points:grid(l[1])})),
    water:[...rings('water').flatMap(a=>a[1].map(grid)),...lines('ditch','stream').map(l=>{const line=grid(l[1]);return [...line,...line.slice(0,-1).reverse()]})],
    blocked:rings('yard','sand','parking','sport').map(a=>grid(a[1][0])),slopes:lines('slope').map(l=>grid(l[1]))});
  const back=points=>points.map(([x,z])=>local(x+west,z+south)),tidy=points=>points.map(p=>p.map(v=>Math.round(v*100)/100));
  for(const [kind,ring,size] of found.landforms){
    const part=clipRing(back(ring),m);
    if(ringArea(part)>=SLIVER)pack.landforms.push([kind,tidy(part),size]);
  }
  for(const [kind,points,value] of found.lines)
    for(const part of clipLine(back(points),m))if(part.length>1)pack.lines.push([kind,tidy(part),value]);
  return pack;
}
