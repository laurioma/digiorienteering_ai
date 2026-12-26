import {canvas} from './canvas.mjs';
import {suggestCourse,landGrid} from './world.mjs';
import {contours,drawLandforms,drawEarthworks} from './relief.mjs';
import {symbols} from './details.mjs';

export const size=1024;
const palette=['#fcfcf5','#ffce63','#bbe695','#79bf72','#6ac3ed','#433a33','#686462'];
const codes=['#000000','#ff0000','#00ff00','#ffff00','#0000ff','#ff00ff','#00ffff'];
export function compose(area,layers){
  const map=canvas(size,size),mask=canvas(size,size);
  const c=map.getContext('2d'),m=mask.getContext('2d');
  const scale=size/area.metres,s=area.metres>1000?.65:area.metres>500?.85:1;
  const collect=key=>layers.flatMap(l=>l[key]||[]);
  const buildings=collect('buildings'),trees=collect('trees'),rocks=collect('rocks');
  const fences=collect('fences'),landmarks=collect('landmarks');
  const elevation=layers.find(l=>l.elevation)?.elevation;
  const visibleTrees=trees.filter(t=>!t.mapOnly);
  const lines=collect('lines'),roads=lines.filter(l=>l.kind==='road');
  const fixtures=collect('fixtures'),landforms=collect('landforms');
  const paths=roads.map(l=>l.points);
  function paint(points,type,width=0,rings=[points]){
    for(const ctx of [c,m]){
      ctx.beginPath();
      for(const ring of rings){
        ctx.moveTo(ring[0].x,ring[0].y);
        for(const p of ring)ctx.lineTo(p.x,p.y);
      }
      ctx.fillStyle=ctx.strokeStyle=ctx===c?palette[type]:codes[type];
      if(width){
        ctx.lineWidth=Math.max(1.8,width*scale);
        ctx.lineJoin=ctx.lineCap='round';
        ctx.stroke();
      }else ctx.fill('evenodd');
    }
  }
  c.fillStyle='#f0eee3';c.fillRect(0,0,size,size);
  m.fillStyle=codes[1];m.fillRect(0,0,size,size);
  for(const f of collect('areas').sort((a,b)=>a.type-b.type))paint(f.points,f.type,0,f.rings);
  if(elevation)contours(c,elevation,landforms);
  drawEarthworks(c,lines,s);
  drawLandforms(c,landforms,rocks,elevation,s);
  for(const f of lines)if(f.kind==='water'&&f.deep)paint(f.points,4,f.width);
  // Capture deep water separately so small ditches only slow the runner down.
  const water=m.getImageData(0,0,size,size).data;
  for(const f of lines)if(f.kind==='water'&&!f.deep)paint(f.points,4,f.width);
  for(const f of roads)paint(f.points,5,f.width);
  for(const f of buildings)paint(f.points,6);
  for(const f of fences){
    c.beginPath();c.strokeStyle='#393436';c.lineWidth=f.kind==='Piirdeaed'?2:4;
    for(const p of f.points)c.lineTo(p.x,p.y);
    c.stroke();
    c.setLineDash([1.5,13]);c.lineWidth=7;c.stroke();c.setLineDash([]);
  }
  for(const p of landmarks){
    c.strokeStyle='#222';c.lineWidth=2;c.strokeRect(p.x-4,p.y-4,8,8);
    c.fillStyle='#222';c.fillRect(p.x-1,p.y-1,2,2);
  }
  symbols(c,lines,fixtures);
  for(const p of trees.filter(t=>!t.crown)){
    c.beginPath();c.arc(p.x,p.y,4,0,Math.PI*2);c.strokeStyle='#237949';c.lineWidth=2;c.stroke();
  }
  for(const p of rocks){
    c.beginPath();c.arc(p.x,p.y,3,0,Math.PI*2);c.fillStyle='#292525';c.fill();
  }
  const pixels=m.getImageData(0,0,size,size).data;
  const labels=new Uint8Array(size*size);
  for(let i=0;i<labels.length;i++){
    const j=4*i;
    labels[i]=Math.min(6,(pixels[j]>>7)+2*(pixels[j+1]>>7)+4*(pixels[j+2]>>7));
  }
  const box={x:0,y:0,w:size,h:size};
  const suggest=()=>suggestCourse({box,width:size,paths,rocks,labels});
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
      details:lines.filter(l=>l.kind!=='road'&&l.kind!=='gully').map(({type,...l})=>({...l,points:l.points.map(place)})),
      elevation,interval:elevation?2.5:undefined,
      trees:visibleTrees.map(p=>({...place(p),height:p.height,crown:p.crown,conifer:p.conifer,year:p.year})),
      buildings:buildings.map(f=>({height:f.height,points:f.points.map(place),faces:f.faces,kind:f.kind,roof:f.roof})),
      fences:fences.map(f=>({kind:f.kind,points:f.points.map(place),height:f.height,style:f.style})),
      landmarks:landmarks.map(p=>({...place(p),kind:p.kind,height:p.height})),
      land:{cols:512,rows:512,values,deep}};
  }
  let low=Infinity,high=-Infinity;
  if(elevation)for(const h of elevation.values){low=Math.min(low,h);high=Math.max(high,h)}
  const relief=elevation?low.toFixed(1)+'–'+high.toFixed(1)+' m elevation':'Flat terrain';
  return {map,world,suggest,labels,relief,summary:roads.length+' paths and roads · '+buildings.length+' buildings · '+visibleTrees.length.toLocaleString('en')+' trees · '+fences.length+' fences/walls · '+(rocks.length+landmarks.length)+' landmarks'};
}
