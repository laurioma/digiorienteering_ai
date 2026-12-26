import {palette,sheet} from './symbols.mjs';

function line(c,points,width,color){
  c.lineWidth=width;c.lineJoin=c.lineCap='round';c.strokeStyle=color;
  c.beginPath();for(const p of points)c.lineTo(p.x,p.y);c.stroke();
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
// Overprint sizes in sheet pixels: ISSprOM for 500 m sheets, ISOM for wider ones.
export function courseSizes(metres=500){
  const {mm,sprint}=sheet(metres);
  return {radius:(sprint?3:2.5)*mm,side:(sprint?7:6)*mm,finish:(sprint?[3.5,2.5]:[3,2]).map(r=>r*mm),
    line:.35*mm,gap:.6*mm,digits:4*mm,outline:.15*mm};
}
// Pass the sheet's width in metres and its ink layer: the course then lies below
// black, brown and blue detail, and only the numbers stay on top.
export function drawCourse(c,{course:route,box,rocks=[],metres,ink}){
  const {radius:r,side,finish,line:width,gap,digits,outline}=courseSizes(metres);
  const purple=palette.purple,corner=side/Math.sqrt(3),last=route.length-1;
  const reach=i=>(i===0?corner:i===last?finish[0]:r)+gap;
  c.save();
  c.fillStyle='#192124';
  for(const p of rocks){c.beginPath();c.arc(p.x,p.y,r*.2,0,2*Math.PI);c.fill()}
  for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i],d=dist(a,b);
    if(d<reach(i-1)+reach(i))continue;
    const dx=(b.x-a.x)/d,dy=(b.y-a.y)/d;
    line(c,[{x:a.x+dx*reach(i-1),y:a.y+dy*reach(i-1)},{x:b.x-dx*reach(i),y:b.y-dy*reach(i)}],width,purple);
  }
  c.strokeStyle=purple;c.lineWidth=width;c.lineJoin='miter';
  route.forEach(({x,y},i)=>{
    c.beginPath();
    if(i===0){
      const theta=route[1]?Math.atan2(route[1].y-y,route[1].x-x):-Math.PI/2;
      for(let n=0;n<3;n++)c.lineTo(x+corner*Math.cos(theta+n*2*Math.PI/3),y+corner*Math.sin(theta+n*2*Math.PI/3));
      c.closePath();
    }else for(const q of i===last?finish:[r]){c.moveTo(x+q,y);c.arc(x,y,q,0,2*Math.PI)}
    c.stroke();
  });
  if(ink)c.drawImage(ink,0,0);
  c.font=digits/.716+'px Arial,Helvetica,sans-serif';c.textAlign='center';c.textBaseline='alphabetic';c.lineJoin='round';
  route.forEach((p,i)=>{
    if(i===0||i===last)return;
    const w=c.measureText(i).width,at=numberPlace(route,i,box,r+gap,w,digits);
    c.strokeStyle='white';c.lineWidth=2*outline;c.fillStyle=purple;
    c.strokeText(i,at.x,at.y+digits/2);c.fillText(i,at.x,at.y+digits/2);
  });
  c.restore();
}
// Put the number beside its circle where it is furthest from legs and circles.
function numberPlace(route,i,box,reach,w,h){
  const p=route[i];
  let best,score=-Infinity;
  for(let k=0;k<16;k++){
    const angle=-Math.PI/4+k*Math.PI/8,ux=Math.cos(angle),uy=Math.sin(angle);
    const away=reach+Math.min(w/2/Math.abs(ux||1e-9),h/2/Math.abs(uy||1e-9),Math.hypot(w,h)/2);
    const x=p.x+ux*away,y=p.y+uy*away;
    if(x-w/2<box.x||y-h/2<box.y||x+w/2>box.x+box.w||y+h/2>box.y+box.h)continue;
    let clear=2*h;
    for(let j=1;j<route.length;j++){
      const a=route[j-1],b=route[j],dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
      clear=Math.min(clear,Math.hypot(x-a.x-t*dx,y-a.y-t*dy));
    }
    route.forEach((q,j)=>{if(j!==i)clear=Math.min(clear,dist(q,{x,y})-reach)});
    // Prefer the usual place, above and to the right, when it is clear enough.
    const value=Math.min(clear,h)-k*.01;
    if(value>score){score=value;best={x,y}}
  }
  return best||{x:Math.max(box.x+w/2,Math.min(box.x+box.w-w/2,p.x+reach+w)),y:Math.max(box.y+h/2,Math.min(box.y+box.h-h/2,p.y))};
}
