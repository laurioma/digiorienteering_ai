import {canvas} from './canvas.mjs';
import {symbol,lineWidth,sheet} from './symbols.mjs';

// Draw items with the symbols they name. items: Map of symbol to a list of
// {rings} for areas, {points, closed, width} for lines (width in pixels) and
// {x, y, angle} for points. 'cover' lists {id, rings} from bottom to top.
export function drawSymbols(c,items,metres,order){
  c.save();c.lineJoin='round';c.lineCap='butt';
  for(const entry of order){
    if(entry==='cover')for(const f of items.get('cover')||[])area(c,[f.rings],f.id,metres);
    else if(Array.isArray(entry))casings(c,items,metres,entry);
    else if(items.has(entry)){
      const list=items.get(entry),s=symbol(entry,metres);
      if(s.point)points(c,list,s,metres);
      else if(s.area||s.screen)area(c,list.map(f=>f.rings),entry,metres);
      else if(s.edge)casings(c,items,metres,[entry]);
      else lines(c,list,entry,metres);
    }
  }
  c.restore();
}
export function trail(c,points,closed=false){
  c.moveTo(points[0].x,points[0].y);
  for(let i=1;i<points.length;i++)c.lineTo(points[i].x,points[i].y);
  if(closed)c.closePath();
}
// Call back at even distances with the position and the unit direction of travel.
export function along(points,spacing,visit,start=spacing/2){
  let left=start;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],d=Math.hypot(b.x-a.x,b.y-a.y);
    if(!d)continue;
    const dx=(b.x-a.x)/d,dy=(b.y-a.y)/d;
    for(;left<d;left+=spacing)visit(a.x+dx*left,a.y+dy*left,dx,dy);
    left-=d;
  }
}
function area(c,list,id,metres){
  const s=symbol(id,metres),{mm}=sheet(metres);
  const pattern=s.screen&&c.createPattern(screen(s.screen,mm),'repeat');
  for(const rings of list){
    c.beginPath();for(const ring of rings)trail(c,ring,true);
    if(s.area){c.fillStyle=s.area;c.fill('evenodd')}
    if(pattern){c.fillStyle=pattern;c.fill('evenodd')}
    if(s.outline?.width){c.strokeStyle=s.outline.colour;c.lineWidth=Math.max(1.2,s.outline.width*mm);c.stroke()}
  }
}
// Screens repeat from the sheet corner, so they line up across areas.
function screen({colour,dots,lines,spacing},mm){
  if(lines){
    const gap=Math.max(3,Math.round(spacing*mm)),tile=canvas(gap,gap),t=tile.getContext('2d');
    t.fillStyle=colour;t.fillRect(0,0,gap,Math.max(1,lines*mm));
    return tile;
  }
  const side=Math.max(4,Math.round(spacing*mm*Math.SQRT2)),tile=canvas(side,side),t=tile.getContext('2d');
  t.fillStyle=colour;
  for(const p of [side/4,side*3/4]){t.beginPath();t.arc(p,p,Math.max(.6,dots*mm/2),0,2*Math.PI);t.fill()}
  return tile;
}
function points(c,list,s,metres){
  const mm=sheet(metres).mm*(s.size||1);
  c.fillStyle=c.strokeStyle=s.colour;
  for(const p of list){
    c.save();c.translate(p.x,p.y);if(p.angle)c.rotate(p.angle);c.scale(mm,mm);
    c.beginPath();s.point(c);
    if(s.pen){c.lineWidth=Math.max(s.pen,1.2/mm);c.stroke()}else c.fill();
    c.restore();
  }
}
// Stroke lines of equal width together.
function stroke(c,list,width){
  const widths=new Map();
  for(const f of list){
    const w=width(f);
    if(!widths.has(w))widths.set(w,[]);
    widths.get(w).push(f);
  }
  for(const [w,same] of widths){
    c.lineWidth=w;c.beginPath();for(const f of same)trail(c,f.points,f.closed);c.stroke();
  }
}
// Two passes over a group of lines, first the black casing, then the filling.
function casings(c,items,metres,ids){
  const {mm}=sheet(metres),present=ids.filter(id=>items.has(id));
  const width=id=>f=>Math.max(lineWidth(id,metres),symbol(id,metres).toScale&&f.width||0);
  const edge=id=>Math.max(1.2,symbol(id,metres).edge.width*mm);
  for(const id of present){
    const s=symbol(id,metres);
    c.strokeStyle=s.edge.colour;c.setLineDash((s.edge.dash||[]).map(v=>v*mm));
    stroke(c,items.get(id),width(id));c.setLineDash([]);
  }
  for(const id of present){
    const s=symbol(id,metres),inner=f=>Math.max(1,width(id)(f)-2*edge(id));
    // Round ends open the casing where lines meet.
    c.strokeStyle=s.colour;c.lineCap=s.rungs||s.steps?'butt':'round';stroke(c,items.get(id),inner);c.lineCap='butt';
    if(s.rungs){c.strokeStyle=s.rungs.colour;c.setLineDash(s.rungs.dash.map(v=>v*mm));stroke(c,items.get(id),inner);c.setLineDash([])}
    if(s.steps){
      c.strokeStyle=s.edge.colour;c.lineWidth=Math.max(1,s.steps.width*mm);c.beginPath();
      for(const f of items.get(id)){
        const h=width(id)(f)/2;
        along(f.points,Math.min(s.steps.spacing*mm,length(f.points)/3),(x,y,dx,dy)=>{c.moveTo(x-dy*h,y+dx*h);c.lineTo(x+dy*h,y-dx*h)});
      }
      c.stroke();
    }
  }
}
function lines(c,list,id,metres){
  const s=symbol(id,metres),{mm}=sheet(metres),width=s.width?lineWidth(id,metres):0;
  c.strokeStyle=c.fillStyle=s.colour;c.lineWidth=width;
  if(s.brackets){
    // Short parallel lines with bent ends on both sides of a bridge.
    c.beginPath();
    for(const f of list)for(const side of [-1,1]){
      const half=Math.max(s.brackets*mm,f.width||0)/2+width,n=normals(f.points),reach=.4*mm;
      const row=f.points.map((p,i)=>({x:p.x+n[i].x*side*half,y:p.y+n[i].y*side*half}));
      const end=(i,sign)=>({x:row.at(i).x+(n.at(i).x*side-n.at(i).y*sign)*reach,y:row.at(i).y+(n.at(i).y*side+n.at(i).x*sign)*reach});
      trail(c,[end(0,1),...row,end(-1,-1)]);
    }
    c.stroke();
  }else if(s.twin){
    c.beginPath();
    for(const f of list)for(const side of [-1,1]){
      const n=normals(f.points),half=side*Math.max(3,s.twin*mm)/2;
      trail(c,f.points.map((p,i)=>({x:p.x+n[i].x*half,y:p.y+n[i].y*half})));
    }
    c.stroke();
  }else if(s.taper)for(const f of list)tapered(c,f.points,width/2,s.taper*mm);
  else if(width){
    // Keep narrow gaps open on wide sheets.
    c.setLineDash((s.dash||[]).map((v,i)=>i%2?Math.max(2.5,v*mm):v*mm));
    stroke(c,list,()=>width);c.setLineDash([]);
  }
  if(s.tags){
    const {length:reach,width:pen,spacing,angle=Math.PI/2,pair}=s.tags,l=reach*mm,ahead=Math.cos(angle)*l,across=Math.sin(angle)*l;
    c.lineWidth=Math.max(1.2,pen*mm);c.beginPath();
    for(const f of list)along(f.points,spacing*mm,(x,y,dx,dy)=>{
      for(const shift of pair?[-pair/2*mm,pair/2*mm]:[0]){
        const u=x+dx*shift,v=y+dy*shift,side=f.left?-1:1;
        c.moveTo(u,v);c.lineTo(u+dx*ahead-dy*across*side,v+dy*ahead+dx*across*side);
      }
    });
    c.stroke();
  }
  if(s.beads){
    const {size,spacing,pair}=s.beads,r=Math.max(1.5,size*mm/2);
    c.beginPath();
    for(const f of list)along(f.points,Math.max(spacing*mm,s.width?0:2.6*r),(x,y,dx,dy)=>{
      for(const shift of pair?[-pair/2*mm,pair/2*mm]:[0]){
        const u=x+dx*shift,v=y+dy*shift;
        c.moveTo(u+r,v);c.arc(u,v,r,0,2*Math.PI);
      }
    });
    c.fill();
  }
}
function length(points){
  let sum=0;
  for(let i=1;i<points.length;i++)sum+=Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y);
  return sum;
}
function normals(points){
  return points.map((p,i)=>{
    const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],d=Math.hypot(b.x-a.x,b.y-a.y)||1;
    return {x:-(b.y-a.y)/d,y:(b.x-a.x)/d};
  });
}
// Full width in the middle, pointed at both ends.
function tapered(c,points,half,taper){
  const total=length(points),dense=[];
  const reach=Math.min(total/2,taper);
  along(points,Math.max(.5,total/Math.ceil(total/3)),(x,y)=>dense.push({x,y}),0);
  dense.push(points.at(-1));
  const n=normals(dense),left=[],right=[];
  let run=0;
  dense.forEach((p,i)=>{
    if(i)run+=Math.hypot(p.x-dense[i-1].x,p.y-dense[i-1].y);
    const w=half*Math.max(0,Math.min(1,run/reach,(total-run)/reach));
    left.push({x:p.x+n[i].x*w,y:p.y+n[i].y*w});right.push({x:p.x-n[i].x*w,y:p.y-n[i].y*w});
  });
  c.beginPath();trail(c,left.concat(right.reverse()),true);c.fill();
}
