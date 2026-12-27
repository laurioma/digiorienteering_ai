import {symbol,symbols,lineWidth,sheet,baseOrder,inkOrder} from './symbols.mjs';
import {drawSymbols,trail,along} from './drawing.mjs';
import {contours,landformSymbols} from './relief.mjs';
import {cutCircle,segmentIndex} from './geometry.mjs';
import {impassable} from './barriers.mjs';
import {noise} from './terrain.mjs';

// The survey marks stony ground with a point for its surroundings. Radius in metres.
export const stonyRadius=18;

// Choose the map symbol for every object. How each one looks is in symbols.mjs.
const osmCover={heath:'403',scrub:'408',farmland:'412',wetland:'308'};
const byType=['405','401','406','408','301'];
const surveyCover={forest:'405',open:'401',green:'401',sport:'401',rough:'404',sand:'213',yard:'520',parking:'501',marsh:'308',water:'301'};
export function coverSymbol(f){
  return surveyCover[f.cover]||osmCover[f.kind]||(f.rough?'403':byType[f.type]);
}
const wide=/^(motorway|trunk|primary|secondary|tertiary)/;
export function roadSymbol({surface,width,highway,type,faint},metres){
  const {sprint}=sheet(metres);
  if(surface==='steps')return '532';
  if(type==='path'||highway==='path')return faint?'507':'506';
  if(highway==='track')return sprint?'505.s':'504';
  if(width<2)return faint?'507':sprint?surface==='paved'?'501.s':'505.s':'505';
  if(highway==='cycleway')return sprint?surface==='trail'?'505.s':'501.s':'505';
  const main=highway?wide.test(highway):width>5;
  return sprint?main?'501.wide.s':'501.s':main?'502':'503';
}
export function lineSymbol(l,metres){
  switch(l.kind){
    case 'road':return roadSymbol(l,metres);
    case 'water':return l.deep?'301.line':l.width>2?'304':'305';
    case 'cliff':return impassable(l)?'201':'202';
    case 'steep':return '104';
    case 'bank':return '105';
    case 'gully':return l.height>=1?'107':l.height>=.5?'108':null;
    case 'hedge':return '410';
    case 'clearing':return '508';
    case 'rail':return '509';
    case 'minor_line':return '510';
    case 'line':return '511';
  }
  return null;
}
export function barrierSymbol(f){
  return f.kind==='Piirdeaed'?impassable(f)?'518':'516':impassable(f)?'515':'513';
}

export function drawPaper(base,ink,{metres,cover,lines,buildings,fences,trees,rocks,stony=[],landmarks,fixtures,landforms,elevation,forest,paved,grass}){
  const {mm,interval}=sheet(metres),scale=1024/metres,items=new Map();
  const put=(id,item)=>{if(!id)return;if(items.has(id))items.get(id).push(item);else items.set(id,[item])};
  // Ground without any mapped cover is drawn as rough open land.
  base.fillStyle=symbols[403].area;base.fillRect(0,0,1024,1024);
  for(const f of cover)put('cover',{id:coverSymbol(f),rings:f.rings});
  if(elevation)for(const l of contours(elevation,interval,landforms,mm)){
    put(Math.round(l.level/interval)%5?'101':'102',l);
    for(const [p,q] of l.slopes||[])put('101.1',{points:[p,{x:p.x+q.x*symbol('101.1',metres).length*mm,y:p.y+q.y*symbol('101.1',metres).length*mm}]});
  }
  for(const [id,item] of landformSymbols(landforms,rocks,elevation,metres))put(id,item);
  for(const l of lines){
    const id=lineSymbol(l,metres),item={points:l.points,width:(l.width||0)*scale};
    // Lanes across a paved car park are part of the paved area.
    if(l.highway==='service'&&l.points.filter(p=>paved(p.x,p.y)).length*2>l.points.length)continue;
    put(id,item);
    if(l.bridge)put('512',item);
    // Neither specification has a tree row. A line of single trees comes closest.
    if(l.kind==='tree_row')along(l.points,1.5*mm,(x,y)=>{if(!forest(x,y))put('418',{x,y})});
  }
  for(const f of buildings)put(size(f.points)*(metres/1024)**2>=75*75?'521.large':'521',{rings:[f.points]});
  treeSymbols(trees.filter(p=>grass(p.x,p.y)),30*scale,(id,item)=>put(id,item));
  gates(fixtures.filter(p=>p.kind.endsWith('gate')),fences,lines.filter(l=>l.kind==='road'),metres,put);
  for(const p of rocks)put(p.kind==='Kivihunnik'?'207':p.height>2?'205':'204',{x:p.x,y:p.y});
  stony.forEach((p,k)=>{
    for(let i=0;i<17;i++){
      const angle=i*2.4+noise(k,i,41),r=stonyRadius*scale*Math.sqrt((i+.6*noise(k,i,42))/17);
      put('210',{x:p.x+r*Math.cos(angle),y:p.y+r*Math.sin(angle)});
    }
  });
  for(const p of landmarks)put('524',{x:p.x,y:p.y});
  // The arc of a spring lies uphill, so its open side shows where the water goes.
  for(const p of fixtures)if(p.kind==='spring'){
    const at=(dx,dy)=>elevation.values[Math.max(0,Math.min(elevation.rows-1,Math.round((1024-p.y-dy)/1024*(elevation.rows-1))))*elevation.cols+
      Math.max(0,Math.min(elevation.cols-1,Math.round((p.x+dx)/1024*(elevation.cols-1))))],r=8*scale;
    put('312',{x:p.x,y:p.y,angle:elevation?Math.atan2(at(0,-r)-at(0,r)||1e-9,at(-r,0)-at(r,0))-Math.PI/2:0});
  }
  const wires=segmentIndex(8);
  for(const l of lines)if(l.kind==='line'||l.kind==='minor_line')wires.add(l.points);
  for(const p of fixtures)if(p.kind==='pole'||p.kind==='pylon'){
    const wire=wires.nearest(p,4);
    if(wire)put('510.pole',{x:p.x,y:p.y,angle:wire.angle+Math.PI/2});
  }
  for(let x=(1024%northLines(metres))/2+northLines(metres)/2;x<1024;x+=northLines(metres))put('601',{points:[{x,y:1024},{x,y:0}]});

  drawSymbols(base,items,metres,baseOrder);
  openYards(base,items,metres);
  drawSymbols(ink,items,metres,inkOrder);
}
// Every 120 m on sprint sheets, 300 m otherwise, in pixels.
const northLines=metres=>1024/metres*(metres<=500?120:300);
function size(points){
  let sum=0;
  for(let i=1;i<points.length;i++)sum+=points[i-1].x*points[i].y-points[i].x*points[i-1].y;
  return Math.abs(sum)/2;
}
// A path through private yards stays open to runners: clear the olive beside it.
function openYards(c,items,metres){
  const yards=(items.get('cover')||[]).filter(f=>f.id==='520');
  if(!yards.length)return;
  c.save();c.beginPath();
  for(const f of yards)for(const ring of f.rings)trail(c,ring,true);
  c.clip('evenodd');c.strokeStyle=symbols[405].area;
  for(const id of ['503','504','505','506','507','508']){
    c.lineWidth=lineWidth(id,metres)+.3*sheet(metres).mm;c.beginPath();
    for(const f of items.get(id)||[])trail(c,f.points);
    c.stroke();
  }
  c.restore();
}
// Three or more trees close together make open land with scattered trees.
function treeSymbols(trees,reach,put){
  const cells=new Map(),key=(u,v)=>u*4096+v;
  for(const p of trees){
    const id=key(Math.floor(p.x/reach),Math.floor(p.y/reach));
    if(cells.has(id))cells.get(id).push(p);else cells.set(id,[p]);
  }
  for(const p of trees){
    const u=Math.floor(p.x/reach),v=Math.floor(p.y/reach);
    let near=0;
    for(let i=u-1;i<=u+1&&near<3;i++)for(let j=v-1;j<=v+1&&near<3;j++)
      for(const q of cells.get(key(i,j))||[])if(Math.hypot(p.x-q.x,p.y-q.y)<reach&&++near===3)break;
    if(near<3)put('418',{x:p.x,y:p.y});
    else{
      const r=reach*.3,ring=[];
      for(let i=0;i<=12;i++)ring.push({x:p.x+r*Math.cos(i*Math.PI/6),y:p.y+r*Math.sin(i*Math.PI/6)});
      put('402',{rings:[ring]});
    }
  }
}
// Open the fence at each gate and set two bars across the gap.
function gates(points,fences,roads,metres,put){
  const s=symbol('519',metres),radius=s.opening*s.size*sheet(metres).mm/2,reach=1.6*1024/metres;
  const ways=segmentIndex(20);
  for(const f of roads)ways.add(f.points);
  const open=points.map(p=>({...p,x:p.x,y:p.y}));
  for(const f of fences){
    let parts=[f.points];
    for(const p of open){
      if(!f.points.some((q,i)=>i&&near(p,f.points[i-1],q,reach)))continue;
      const i=f.points.findIndex((q,i)=>i&&near(p,f.points[i-1],q,reach)),a=f.points[i-1],b=f.points[i];
      p.angle=Math.atan2(b.y-a.y,b.x-a.x);
      parts=parts.flatMap(part=>cutCircle(part,p,radius));
    }
    for(const part of parts)put(barrierSymbol(f),{points:part});
  }
  for(const p of open){
    const way=p.angle===undefined&&ways.nearest(p,12);
    put('519',{x:p.x,y:p.y,angle:p.angle??(way?way.angle+Math.PI/2:0)});
  }
}
function near(p,a,b,reach){
  const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)<reach;
}
