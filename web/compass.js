const degrees=(x,y)=>(Math.round(Math.atan2(x,-y)*180/Math.PI)+360)%360;
const format=n=>String(n).padStart(3,'0')+'°';
export function compass(view){
 const el=id=>document.getElementById(id);
 const dial=el('dial'),rose=el('rose'),target=el('target');
 let course=null,heading=0,origin,end,hover,setting=false;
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
 const tool=()=>document.body.classList.contains('bearings');
 function update(angle){
  heading=angle;
  rose.setAttribute('transform','rotate('+(-angle)+')');
  const bearing=setting&&!end?hover:course;
  target.style.display=bearing==null?'none':'';
  if(bearing!=null){
   const delta=(bearing-angle+540)%360-180;
   target.setAttribute('transform','rotate('+delta+')');
  }
  const label=!tool()?'Compass':bearing==null?'Compass. Drag to set a bearing.':'Compass. Bearing '+format(bearing);
  if(dial.getAttribute('aria-label')!==label)dial.setAttribute('aria-label',label);
 }
 function set(value){course=value;update(heading)}
 function aim(e){
  const r=dial.getBoundingClientRect();
  const x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
  if(Math.hypot(x,y)<r.width*.14)return false;
  set((heading+degrees(x,y))%360);
  return true;
 }
 // The centre locks the current heading, or clears a bearing that is already set.
 dial.onpointerdown=e=>{
  if(e.button!==0||setting||!tool())return;
  if(aim(e))dial.setPointerCapture(e.pointerId);
  else set(course===null?heading:null);
 };
 dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))aim(e)};
 const line=el('measure'),hint=el('mapHint'),sheet=el('sheet'),instrument=el('compass');
 function bounds(){
  const r=sheet.getBoundingClientRect();
  const side=Math.min(r.width,r.height);
  return {left:r.left+(r.width-side)/2,top:r.top+(r.height-side)/2,width:side,height:side};
 }
 function layout(){
  line.hidden=!origin;
  if(!origin)return;
  const r=bounds(),box=view.getBoundingClientRect();
  const x=r.left+origin.x*r.width,y=r.top+origin.y*r.height;
  const dx=end?(end.x-origin.x)*r.width:0,dy=end?(end.y-origin.y)*r.height:0;
  line.style.left=x-box.left+'px';line.style.top=y-box.top+'px';
  line.style.width=Math.hypot(dx,dy)+'px';
  line.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
  place(x,y);
 }
 function place(x,y){
  instrument.style.left=x+'px';
  instrument.style.top=y+'px';
 }
 window.addEventListener('pointermove',e=>{
  if(!setting||end)return;
  if(!origin)return place(e.clientX,e.clientY);
  const r=bounds();
  hover=degrees(e.clientX-r.left-origin.x*r.width,e.clientY-r.top-origin.y*r.height);
 });
 function mode(on){
  setting=on;origin=end=hover=null;
  document.body.classList.toggle('setting',on);
  instrument.style.left=instrument.style.top='';
  if(on){
   const r=view.getBoundingClientRect();
   place(r.left+r.width/2,r.top+r.height/2);
  }
  const touch=document.body.classList.contains('touch');
  hint.textContent=on?'1 · '+(touch?'Tap':'Click')+' your position on the map':touch?'Pinch or double-tap to zoom':'Drag to pan · Scroll to zoom · L for this leg';
  layout();
 }
 function pick(e){
  const r=bounds();
  const point={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};
  if(point.x<0||point.x>1||point.y<0||point.y>1)return;
  if(!origin||end){
   origin=point;end=hover=null;
   hint.textContent='2 · '+(document.body.classList.contains('touch')?'Tap':'Click')+' your destination';
  }else{
   if(Math.hypot(point.x-origin.x,point.y-origin.y)*r.width<3)return;
   end=point;
   set(degrees(end.x-origin.x,end.y-origin.y));
   hint.textContent=format(course)+' · '+(document.body.classList.contains('touch')?'Tap Bearing to resume or tap to start over':'Press B to resume or click to start over');
  }
  layout();
 }
 return {update,layout,mode,pick,get setting(){return setting},reset:()=>{mode(false);set(null)}};
}
