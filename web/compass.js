const degrees=(x,y)=>(Math.round(Math.atan2(x,-y)*180/Math.PI)+360)%360;
const format=n=>String(n).padStart(3,'0')+'°';
export function compass(view){
 const el=id=>document.getElementById(id);
 const dial=el('dial'),rose=el('rose'),target=el('target'),readout=el('azimuth');
 let course=null,heading=0,origin;
 for(let n=0;n<360;n+=5){
  const group=document.createElementNS(rose.namespaceURI,'g');
  group.setAttribute('transform','rotate('+n+')');
  const tick=document.createElementNS(rose.namespaceURI,'path');
  tick.setAttribute('d','M0 -69v'+(n%30===0?10:4));
  tick.setAttribute('stroke','white');group.append(tick);
  if(n%30===0){
   const label=document.createElementNS(rose.namespaceURI,'text');
   label.textContent=['N','E','S','W'][n/90]||n;
   label.setAttribute('y','-44');label.setAttribute('fill',n?'white':'#ff7162');
   group.append(label);
  }
  rose.append(group);
 }
 function update(angle){
  heading=angle;
  rose.setAttribute('transform','rotate('+(-angle)+')');
  target.style.display=course===null?'none':'';
  if(course!==null){
   const delta=(course-angle+540)%360-180;
   target.setAttribute('transform','rotate('+delta+')');
   readout.textContent=format(course)+' '+(Math.abs(delta)<=1?'✓':(delta<0?'← ':'→ ')+Math.abs(delta)+'°')+' ×';
  }else readout.textContent='Lock '+format(angle);
 }
 function set(value){course=value;update(heading)}
 readout.onclick=()=>set(course===null?heading:null);
 function aim(e){
  const r=dial.getBoundingClientRect();
  const x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
  set(Math.hypot(x,y)<8?heading:(heading+degrees(x,y))%360);
 }
 dial.onpointerdown=e=>{dial.setPointerCapture(e.pointerId);aim(e)};
 dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))aim(e)};
 const line=el('measure');
 view.oncontextmenu=e=>e.preventDefault();
 view.addEventListener('pointerdown',e=>{
  if(e.button!==2)return;
  e.stopImmediatePropagation();
  view.setPointerCapture(e.pointerId);
  origin={x:e.clientX,y:e.clientY,id:e.pointerId};
  line.style.left=origin.x+'px';line.style.top=origin.y+'px';
 },true);
 view.addEventListener('pointermove',e=>{
  if(origin?.id!==e.pointerId)return;
  const x=e.clientX-origin.x,y=e.clientY-origin.y,d=Math.hypot(x,y);
  if(d<3)return;
  set(degrees(x,y));
  line.hidden=false;line.style.width=d+'px';
  line.style.transform='rotate('+(course-90)+'deg)';
 });
 function cancel(){origin=null;line.hidden=true}
 view.addEventListener('lostpointercapture',cancel);
 return {update,cancel,reset:()=>{cancel();set(null)}};
}
