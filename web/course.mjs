function line(c,points,width,color){
  c.lineWidth=width;c.lineJoin=c.lineCap='round';c.strokeStyle=color;
  c.beginPath();for(const p of points)c.lineTo(p.x,p.y);c.stroke();
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function drawCourse(c,state){
  const {course:route,box,rocks}=state;
  const r=Math.max(2,Math.min(box.w,box.h)*.023);
  c.save();
  c.fillStyle='#192124';
  for(const p of rocks){c.beginPath();c.arc(p.x,p.y,r*.2,0,2*Math.PI);c.fill()}
  const purple='#b10076';
  for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i],d=dist(a,b);
    if(d<2*r)continue;
    const dx=r*(b.x-a.x)/d,dy=r*(b.y-a.y)/d;
    line(c,[{x:a.x+dx,y:a.y+dy},{x:b.x-dx,y:b.y-dy}],r*.12,purple);
  }
  c.font='bold '+r*1.45+'px sans-serif';c.textAlign='center';c.textBaseline='middle';
  route.forEach(({x,y},i)=>{
    c.strokeStyle=purple;c.lineWidth=r*.16;
    if(i===0){
      const theta=route[1]?Math.atan2(route[1].y-y,route[1].x-x):0;
      line(c,[0,1,2,3].map(n=>({x:x+1.25*r*Math.cos(theta+n*2*Math.PI/3),y:y+1.25*r*Math.sin(theta+n*2*Math.PI/3)})),r*.16,purple);
    }else{
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.stroke();
      if(i===route.length-1){c.beginPath();c.arc(x,y,r*.67,0,Math.PI*2);c.stroke()}
      else{
        const tx=x+(x>box.x+.93*box.w?-1:1)*1.6*r,ty=y+(y<box.y+2*r?1:-1)*r;
        c.strokeStyle='white';c.fillStyle=purple;c.strokeText(i,tx,ty);c.fillText(i,tx,ty);
      }
    }
  });
  c.restore();
}
