import {latestRules} from './movement.mjs';
import {canvas} from './canvas.mjs';
import {suggestCourse,landGrid,groundGrid} from './world.mjs';
import {canopyPatches,openPatches} from './canopy.mjs';
import {segmentIndex} from './geometry.mjs';
import {drawPaper,stonyRadius} from './paper.mjs';
import {sheet} from './symbols.mjs';

export const size=1024;
// One bit per colour channel, so antialiased edges still read as either side.
const codes=['#000000','#ff0000','#00ff00','#ffff00','#0000ff','#ff00ff','#00ffff','#ffffff'];
// Survey land cover from bottom to top: movement type and ground class.
const covers={forest:[0,0],open:[1,1],green:[1,1],sport:[1,1],rough:[1,2],sand:[1,3],yard:[1,4],parking:[1,5]};
// Bottom to top. A park says how land is used, not what grows there, so woods and
// surveyed cover show through it. Any other OSM area wins over the survey, and
// water always stays on top.
export function layerAreas(areas){
  const order=Object.keys(covers),park=f=>!f.cover&&f.kind==='park';
  return {
    parks:areas.filter(park),
    surveyed:areas.filter(f=>covers[f.cover]).sort((a,b)=>order.indexOf(a.cover)-order.indexOf(b.cover)),
    mapped:areas.filter(f=>!f.cover&&f.type!==4&&!park(f)).sort((a,b)=>a.type-b.type),
    // Wet ground keeps the forest or grass that is mapped below it.
    marshes:areas.filter(f=>f.cover==='marsh'||!f.cover&&f.kind==='wetland'),
    ponds:areas.filter(f=>f.type===4)
  };
}
export function compose(area,layers){
  // The course is printed between the base and the ink, see course.mjs.
  const map=canvas(size,size),ink=canvas(size,size),mask=canvas(size,size),cover=canvas(size,size);
  const c=map.getContext('2d'),m=mask.getContext('2d'),g=cover.getContext('2d');
  const scale=size/area.metres;
  // Red marks wet ground. The ground mask has no colour left for it.
  const damp=canvas(size,size),wet=damp.getContext('2d');
  const collect=key=>layers.flatMap(l=>l[key]||[]);
  const buildings=collect('buildings'),trees=collect('trees'),rocks=collect('rocks');
  const fences=collect('fences'),landmarks=collect('landmarks');
  const elevation=layers.find(l=>l.elevation)?.elevation;
  const visibleTrees=trees.filter(t=>!t.mapOnly);
  const lines=collect('lines'),roads=lines.filter(l=>l.kind==='road');
  const fixtures=collect('fixtures'),stony=collect('stony'),stands=collect('stands'),landforms=collect('landforms'),rails=lines.filter(l=>l.kind==='rail');
  const paths=roads.map(l=>l.points);
  // The movement mask and the ground classes share every shape, so both agree at
  // the edges. The paper map is drawn separately from the same objects.
  function paint(rings,type,ground,width=0){
    for(const [ctx,code] of [[m,type],[g,ground]]){
      ctx.beginPath();
      for(const ring of rings){
        ctx.moveTo(ring[0].x,ring[0].y);
        for(const p of ring)ctx.lineTo(p.x,p.y);
      }
      ctx.fillStyle=ctx.strokeStyle=codes[code];
      if(width){
        ctx.lineWidth=Math.max(1.8,width*scale);
        ctx.lineJoin=ctx.lineCap='round';
        ctx.stroke();
      }else ctx.fill('evenodd');
    }
  }
  const read=ctx=>{
    const pixels=ctx.getImageData(0,0,size,size).data,values=new Uint8Array(size*size);
    for(let i=0,j=0;i<values.length;i++,j+=4)values[i]=(pixels[j]>>7)+2*(pixels[j+1]>>7)+4*(pixels[j+2]>>7);
    return values;
  };
  const pixel=(x,y)=>Math.min(size-1,Math.floor(y))*size+Math.min(size-1,Math.floor(x));
  m.fillStyle=codes[1];m.fillRect(0,0,size,size);
  g.fillStyle=codes[7];g.fillRect(0,0,size,size);
  const areas=collect('areas').map(f=>({...f,rings:f.rings||[f.points]}));
  const {parks,surveyed,mapped,marshes,ponds}=layerAreas(areas);
  for(const f of parks)paint(f.rings,f.type,1);
  for(const f of surveyed)paint(f.rings,...covers[f.cover]);
  const canopy=layers.find(l=>l.canopy)?.canopy;
  const gaps=canopy&&surveyed.length?read(g):null;
  for(const f of mapped)paint(f.rings,f.type,Math.min(2,f.type));
  const patches=[];
  if(canopy){
    const cover=read(g),moves=read(m);
    patches.push(...canopyPatches(canopy,area.metres,(x,y)=>cover[pixel(x,y)]===0,
      (x,y)=>gaps&&gaps[pixel(x,y)]>=1&&gaps[pixel(x,y)]<=3),
      ...openPatches(canopy,area.metres,(x,y)=>moves[pixel(x,y)]===3,(x,y)=>moves[pixel(x,y)]===1&&[1,2].includes(cover[pixel(x,y)])));
    for(const f of patches)paint(f.rings,f.type,f.ground);
  }
  // Bogs and stones slow the runner like light undergrowth.
  function slow(ctx,colour,draw){ctx.fillStyle=colour;ctx.beginPath();draw(ctx);ctx.fill('evenodd')}
  for(const f of marshes)for(const [ctx,colour] of [[m,codes[2]],[wet,codes[1]]])
    slow(ctx,colour,c=>{for(const ring of f.rings)ring.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y))});
  for(const p of stony)slow(m,codes[2],c=>c.arc(p.x,p.y,stonyRadius*scale,0,2*Math.PI));
  for(const f of ponds)paint(f.rings,4,0);
  const ground=read(g);
  for(const f of lines)if(f.kind==='water'&&f.deep)paint([f.points],4,0,f.width);
  // Capture deep water separately so small ditches only slow the runner down.
  const water=m.getImageData(0,0,size,size).data;
  for(const f of lines)if(f.kind==='water'&&!f.deep)paint([f.points],4,0,f.width);
  for(const f of rails){
    g.beginPath();for(const p of f.points)g.lineTo(p.x,p.y);
    g.strokeStyle=codes[6];g.lineWidth=Math.max(1.8,3.4*scale);g.stroke();
  }
  for(const f of roads)paint([f.points],5,f.surface==='trail'?7:f.surface==='gravel'?6:5,f.width);
  for(const f of buildings)paint([f.points],6,4);
  drawPaper(c,ink.getContext('2d'),{metres:area.metres,cover:[...parks,...surveyed,...mapped,...patches,...marshes.filter(f=>f.cover),...ponds],lines,buildings,fences,
    trees:trees.filter(t=>!t.crown),rocks,stony,landmarks,fixtures,landforms,elevation,
    forest:(x,y)=>ground[pixel(x,y)]===0,paved:(x,y)=>ground[pixel(x,y)]===5,grass:(x,y)=>[1,2,3,7].includes(ground[pixel(x,y)])});
  c.drawImage(ink,0,0);
  const labels=read(m).map(v=>Math.min(6,v)),classes=read(g),soaked=read(wet);
  const box={x:0,y:0,w:size,h:size};
  // Yards are private and tracks are dangerous, so no control belongs there.
  const tracks=segmentIndex(16*scale);
  for(const f of rails)tracks.add(f.points);
  // Controls also keep a few metres from water, or a shoreline boulder could end up in it.
  const shore=p=>[-4,0,4].some(dx=>[-4,0,4].some(dy=>labels[pixel(Math.max(0,p.x+dx),Math.max(0,p.y+dy))]===4));
  const avoid=p=>classes[pixel(p.x,p.y)]===4||shore(p)||!!tracks.nearest(p,10*scale);
  const suggest=()=>suggestCourse({box,width:size,paths,rocks,labels,avoid});
  function world(course){
    if(course.length<2)throw Error('Place a start and finish first.');
    const point=p=>({x:p.x/scale,z:(size-p.y)/scale});
    // Millimetres are plenty for map objects. Course points keep full precision.
    const mm=v=>Math.round(v*1000)/1000,place=p=>({x:mm(p.x/scale),z:mm((size-p.y)/scale)});
    const features=roads.map(f=>({kind:'line',symbol:f.width<2?506000:505000,width:f.width,surface:f.surface,bridge:f.bridge,points:f.points.map(place)}));
    for(const p of rocks)features.push({kind:'point',symbol:p.kind==='Kivihunnik'?204000:206000,height:p.height,points:[place(p)]});
    const {values,deep}=landGrid(labels,water,size);
    // rules: how trees stop the runner, see movement.mjs. Older worlds have none.
    return {rules:latestRules,name:'Fieldwork · '+area.lat.toFixed(5)+', '+area.lon.toFixed(5),width:area.metres,height:area.metres,
      sources:layers.map(l=>l.source),credits:layers.map(l=>l.credit).join(' · '),centre:area,
      spawn:point(course[0]),controls:course.slice(1).map(point),features,
      fixtures:fixtures.map(p=>({...place(p),kind:p.kind})),
      details:lines.filter(l=>!['road','clearing','gully'].includes(l.kind)).map(({type,...l})=>({...l,points:l.points.map(place)})),
      elevation,interval:elevation?sheet(area.metres).interval:undefined,
      trees:visibleTrees.map(p=>({...place(p),height:p.height,crown:p.crown,conifer:p.conifer,year:p.year})),
      stones:stony.length?stony.map(place):undefined,
      buildings:buildings.map(f=>({height:f.height,points:f.points.map(place),faces:f.faces,kind:f.kind,roof:f.roof})),
      fences:fences.map(f=>({kind:f.kind,points:f.points.map(place),height:f.height,style:f.style})),
      landmarks:landmarks.map(p=>({...place(p),kind:p.kind,height:p.height})),
      land:{cols:512,rows:512,values,deep},ground:{cols:512,rows:512,values:groundGrid(labels,classes,values,size,soaked)},canopy,
      stands:stands.length?stands.map(s=>({species:s.species,age:s.age,room:s.room||undefined,layered:s.layered||undefined,rings:s.rings.map(r=>r.map(p=>({x:Math.round(p.x/scale*10)/10,z:Math.round((size-p.y)/scale*10)/10})))})):undefined};
  }
  let low=Infinity,high=-Infinity;
  if(elevation)for(const h of elevation.values){low=Math.min(low,h);high=Math.max(high,h)}
  const relief=elevation?low.toFixed(1)+'–'+high.toFixed(1)+' m elevation':'Flat terrain';
  const print=sheet(area.metres);
  const legend='1:'+print.scale.toLocaleString('en').replace(',',' ')+(elevation?' · contours '+print.interval+' m':'');
  return {map,ink,legend,world,suggest,labels,relief,summary:roads.length+' paths and roads · '+buildings.length+' buildings · '+visibleTrees.length.toLocaleString('en')+' trees · '+fences.length+' fences/walls · '+(rocks.length+landmarks.length)+' landmarks'};
}
