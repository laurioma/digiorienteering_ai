import {canvas} from './canvas.mjs';
import {suggestCourse,landGrid,groundGrid} from './world.mjs';
import {contours,drawLandforms,drawEarthworks,draw} from './relief.mjs';
import {canopyPatches} from './canopy.mjs';
import {segmentIndex} from './geometry.mjs';
import {symbols,groundSymbols,culvertSymbols} from './details.mjs';

export const size=1024;
const palette=['#fcfcf5','#ffce63','#bbe695','#79bf72','#6ac3ed','#433a33','#686462'];
const codes=['#000000','#ff0000','#00ff00','#ffff00','#0000ff','#ff00ff','#00ffff'];
// Ground classes for groundGrid() in world.mjs, one bit per colour channel.
const groundCodes=['#000000','#ff0000','#00ff00','#ffff00','#0000ff','#ff00ff','#00ffff','#ffffff'];
// Survey land cover in drawing order.
const coverStyle={
  forest:{colour:palette[0],ground:0},open:{colour:palette[1],ground:1},green:{colour:palette[1],ground:1},
  sport:{colour:palette[1],ground:1},rough:{colour:'#ffe7ab',ground:2,dots:'#fff'},
  sand:{colour:'#ffe19a',ground:3,dots:'#8a7440'},yard:{colour:'#c9cc7c',ground:4},parking:{colour:'#d8cbb9',ground:5}
};
export function compose(area,layers){
  const map=canvas(size,size),mask=canvas(size,size),cover=canvas(size,size);
  const c=map.getContext('2d'),m=mask.getContext('2d'),g=cover.getContext('2d');
  const scale=size/area.metres,s=area.metres>1000?.65:area.metres>500?.85:1;
  const collect=key=>layers.flatMap(l=>l[key]||[]);
  const buildings=collect('buildings'),trees=collect('trees'),rocks=collect('rocks');
  const fences=collect('fences'),landmarks=collect('landmarks');
  const elevation=layers.find(l=>l.elevation)?.elevation;
  const visibleTrees=trees.filter(t=>!t.mapOnly);
  const lines=collect('lines'),roads=lines.filter(l=>l.kind==='road');
  const fixtures=collect('fixtures'),landforms=collect('landforms'),rails=lines.filter(l=>l.kind==='rail');
  const paths=roads.map(l=>l.points);
  function paint(points,type,{width=0,rings=[points],colour=palette[type],ground}={}){
    for(const ctx of [c,m,g]){
      ctx.beginPath();
      for(const ring of rings){
        ctx.moveTo(ring[0].x,ring[0].y);
        for(const p of ring)ctx.lineTo(p.x,p.y);
      }
      ctx.fillStyle=ctx.strokeStyle=ctx===c?colour:ctx===m?codes[type]:groundCodes[ground];
      if(width){
        ctx.lineWidth=Math.max(1.8,width*scale);
        ctx.lineJoin=ctx.lineCap='round';
        ctx.stroke();
      }else ctx.fill('evenodd');
    }
  }
  // A dot screen in the ISOM manner, aligned across neighbouring areas.
  function stipple(rings,colour){
    const tile=canvas(8,8),t=tile.getContext('2d');
    t.fillStyle=colour;
    for(const [x,y] of [[2,2],[6,6]]){t.beginPath();t.arc(x,y,colour==='#fff'?1.5:.7,0,Math.PI*2);t.fill()}
    c.beginPath();for(const ring of rings)draw(c,ring);
    c.fillStyle=c.createPattern(tile,'repeat');c.fill('evenodd');
  }
  const read=ctx=>{
    const pixels=ctx.getImageData(0,0,size,size).data,values=new Uint8Array(size*size);
    for(let i=0,j=0;i<values.length;i++,j+=4)values[i]=(pixels[j]>>7)+2*(pixels[j+1]>>7)+4*(pixels[j+2]>>7);
    return values;
  };
  const pixel=(x,y)=>Math.floor(y)*size+Math.floor(x);
  c.fillStyle='#f0eee3';c.fillRect(0,0,size,size);
  m.fillStyle=codes[1];m.fillRect(0,0,size,size);
  g.fillStyle=groundCodes[7];g.fillRect(0,0,size,size);
  // Survey land cover fills what OSM leaves blank. An explicit OSM area wins,
  // except that water always stays on top.
  const areas=collect('areas'),covers=Object.keys(coverStyle);
  const surveyed=areas.filter(f=>f.cover&&f.type!==4).sort((a,b)=>covers.indexOf(a.cover)-covers.indexOf(b.cover));
  for(const f of surveyed){
    const {colour,ground,dots}=coverStyle[f.cover];
    paint(f.points,f.type,{rings:f.rings,colour,ground});
    if(dots)stipple(f.rings,dots);
  }
  const canopy=layers.find(l=>l.canopy)?.canopy;
  const gaps=canopy&&surveyed.length?read(g):null;
  const mapped=areas.filter(f=>!f.cover).sort((a,b)=>a.type-b.type);
  for(const f of mapped)if(f.type!==4)paint(f.points,f.type,{rings:f.rings,ground:Math.min(2,f.type)});
  if(canopy){
    const cover=read(g);
    for(const f of canopyPatches(canopy,area.metres,(x,y)=>cover[pixel(x,y)]===0,
      (x,y)=>gaps&&gaps[pixel(x,y)]>=1&&gaps[pixel(x,y)]<=3))
      paint(null,f.type,{rings:f.rings,colour:f.rough?coverStyle.rough.colour:undefined,ground:2});
  }
  for(const f of areas)if(f.type===4)paint(f.points,4,{rings:f.rings,ground:0});
  if(elevation)contours(c,elevation,landforms);
  drawEarthworks(c,lines,s);
  drawLandforms(c,landforms,rocks,elevation,s);
  for(const f of lines)if(f.kind==='water'&&f.deep)paint(f.points,4,{width:f.width,ground:0});
  // Capture deep water separately so small ditches only slow the runner down.
  const water=m.getImageData(0,0,size,size).data;
  for(const f of lines)if(f.kind==='water'&&!f.deep)paint(f.points,4,{width:f.width,colour:f.width*scale<3?'#3f9fd6':undefined,ground:0});
  groundSymbols(c,lines,s);
  for(const f of rails){
    g.beginPath();draw(g,f.points);g.strokeStyle=groundCodes[6];g.lineWidth=Math.max(1.8,3.4*scale);g.stroke();
  }
  for(const f of roads)paint(f.points,5,{width:f.width,ground:f.surface==='trail'?7:f.surface==='gravel'?6:5});
  for(const f of buildings)paint(f.points,6,{ground:4});
  culvertSymbols(c,lines,s);
  for(const f of fences){
    c.beginPath();c.strokeStyle='#393436';c.lineWidth=(f.kind==='Piirdeaed'?2:4)*s;
    for(const p of f.points)c.lineTo(p.x,p.y);
    c.stroke();
    c.setLineDash([1.5*s,13*s]);c.lineWidth=7*s;c.stroke();c.setLineDash([]);
  }
  for(const p of landmarks){
    c.strokeStyle='#222';c.lineWidth=2;c.strokeRect(p.x-4,p.y-4,8,8);
    c.fillStyle='#222';c.fillRect(p.x-1,p.y-1,2,2);
  }
  symbols(c,lines,fixtures);
  for(const p of trees.filter(t=>!t.crown)){
    c.beginPath();c.arc(p.x,p.y,4*s,0,Math.PI*2);c.strokeStyle='#237949';c.lineWidth=2*s;c.stroke();
  }
  for(const p of rocks){
    c.beginPath();c.arc(p.x,p.y,3,0,Math.PI*2);c.fillStyle='#292525';c.fill();
  }
  const labels=read(m).map(v=>Math.min(6,v)),classes=read(g);
  const box={x:0,y:0,w:size,h:size};
  // Yards are private and tracks are dangerous, so no control belongs there.
  const tracks=segmentIndex(16*scale);
  for(const f of rails)tracks.add(f.points);
  const avoid=p=>classes[pixel(p.x,p.y)]===4||!!tracks.nearest(p,10*scale);
  const suggest=()=>suggestCourse({box,width:size,paths,rocks,labels,avoid});
  function world(course){
    if(course.length<2)throw Error('Place a start and finish first.');
    const point=p=>({x:p.x/scale,z:(size-p.y)/scale});
    // Millimetres are plenty for map objects. Course points keep full precision.
    const mm=v=>Math.round(v*1000)/1000,place=p=>({x:mm(p.x/scale),z:mm((size-p.y)/scale)});
    const features=roads.map(f=>({kind:'line',symbol:f.width<2?506000:505000,width:f.width,surface:f.surface,bridge:f.bridge,points:f.points.map(place)}));
    for(const p of rocks)features.push({kind:'point',symbol:p.kind==='Kivihunnik'?204000:206000,height:p.height,points:[place(p)]});
    const {values,deep}=landGrid(labels,water,size);
    return {name:'Fieldwork · '+area.lat.toFixed(5)+', '+area.lon.toFixed(5),width:area.metres,height:area.metres,
      sources:layers.map(l=>l.source),credits:layers.map(l=>l.credit).join(' · '),centre:area,
      spawn:point(course[0]),controls:course.slice(1).map(point),features,
      fixtures:fixtures.map(p=>({...place(p),kind:p.kind})),
      details:lines.filter(l=>!['road','clearing','gully'].includes(l.kind)).map(({type,...l})=>({...l,points:l.points.map(place)})),
      elevation,interval:elevation?2.5:undefined,
      trees:visibleTrees.map(p=>({...place(p),height:p.height,crown:p.crown,conifer:p.conifer,year:p.year})),
      buildings:buildings.map(f=>({height:f.height,points:f.points.map(place),faces:f.faces,kind:f.kind,roof:f.roof})),
      fences:fences.map(f=>({kind:f.kind,points:f.points.map(place),height:f.height,style:f.style})),
      landmarks:landmarks.map(p=>({...place(p),kind:p.kind,height:p.height})),
      land:{cols:512,rows:512,values,deep},ground:{cols:512,rows:512,values:groundGrid(labels,classes,values,size)},canopy};
  }
  let low=Infinity,high=-Infinity;
  if(elevation)for(const h of elevation.values){low=Math.min(low,h);high=Math.max(high,h)}
  const relief=elevation?low.toFixed(1)+'–'+high.toFixed(1)+' m elevation':'Flat terrain';
  return {map,world,suggest,labels,relief,summary:roads.length+' paths and roads · '+buildings.length+' buildings · '+visibleTrees.length.toLocaleString('en')+' trees · '+fences.length+' fences/walls · '+(rocks.length+landmarks.length)+' landmarks'};
}
