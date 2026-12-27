// also: [element, action] pairs. A drag on them looks around and a tap runs the action.
export function touchControls({field,also=[],pad,knob,buttons,look}){
 const doc=pad.ownerDocument,win=doc.defaultView;
 // Laptops with a touchscreen keep mouse capture until the screen is touched.
 let enabled=win.matchMedia('(pointer: coarse)').matches;
 let stick=null,aim=null,forward=0,side=0;
 function enable(){
  enabled=true;doc.body.classList.add('touch');
 }
 if(enabled)enable();
 function reset(){
  stick=aim=null;forward=side=0;
  knob.style.transform='';
 }
 function move(e){
  const r=pad.getBoundingClientRect(),radius=r.width*.32;
  const dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2;
  const scale=Math.max(radius,Math.hypot(dx,dy));
  side=dx/scale;forward=-dy/scale;
  if(Math.hypot(dx,dy)<radius*.12)side=forward=0;
  knob.style.transform=`translate(${side*radius}px,${-forward*radius}px)`;
 }
 pad.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch'||stick!==null)return;
  enable();stick=e.pointerId;
  pad.setPointerCapture(stick);move(e);
 });
 pad.addEventListener('pointermove',e=>{if(e.pointerId===stick)move(e)});
 function stopStick(e){
  if(e.pointerId!==stick)return;
  stick=null;forward=side=0;knob.style.transform='';
 }
 for(const event of ['pointerup','pointercancel','lostpointercapture'])
  pad.addEventListener(event,stopStick);
 for(const [area,tapped] of [[field],...also]){
 area.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch'||aim||area!==field&&e.target!==area)return;
  enable();
  aim={id:e.pointerId,x:e.clientX,y:e.clientY,far:0};
  area.setPointerCapture(e.pointerId);
 });
 area.addEventListener('pointermove',e=>{
  if(aim?.id!==e.pointerId)return;
  // A finger is never quite still, so a tap may move a little.
  aim.far+=Math.hypot(e.clientX-aim.x,e.clientY-aim.y);
  if(!tapped||aim.far>10)look(e.clientX-aim.x,e.clientY-aim.y);
  aim.x=e.clientX;aim.y=e.clientY;
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture'])
  area.addEventListener(event,e=>{
   if(aim?.id!==e.pointerId)return;
   const tap=event==='pointerup'&&aim.far<=10;
   aim=null;
   if(tap)tapped?.();
  });
 }
 function actionButton(button,action){
  button.addEventListener('pointerup',e=>{
   if(e.pointerType!=='touch')return;
   const r=button.getBoundingClientRect();
   if(e.clientX>=r.left&&e.clientX<=r.left+r.width&&e.clientY>=r.top&&e.clientY<=r.top+r.height)
    action();
  });
  button.addEventListener('click',e=>{
   if(e.pointerType!=='touch'&&!e.sourceCapabilities?.firesTouchEvents)action();
  });
 }
 for(const [button,action] of buttons)actionButton(button,action);
 win.addEventListener('blur',reset);
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)reset()});
 return {reset,get enabled(){return enabled},get forward(){return forward},
  get side(){return side}};
}
