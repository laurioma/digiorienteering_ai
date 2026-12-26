import {zipSync,strToU8} from 'fflate';
import {canvas,decode} from './images.mjs';
import {detect} from './detect.mjs';
import {makeWorld,suggestCourse} from './world.mjs';
const $=id=>document.getElementById(id);
const view=$('canvas'), ctx=view.getContext('2d'), frame=$('game');
const names=['Forest','Open','Light green','Dense','Water','Trail'];
const colors=['#f5f5e9','#ffb920','#96d589','#2b804d','#269ede','#263a35'];
const rgb=colors.map(c=>c.match(/[a-f0-9]{2}/gi).map(s=>parseInt(s,16)));
const modes={pan:'Drag controls or pan · Wheel to zoom',crop:'Drag a rectangle around the playable area',measure:'Click two points a known distance apart',course:'Click start, controls, then finish · Undo removes the last point',rock:'Click to place a boulder'};
let src,detected,state,base,overlay,labels,paths,history=[],mode='pan',ruler=[],drag,over=true;
let W,H,k=1,ox=0,oy=0,token=0;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function say(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error)}
function hideGame(){
  if(!frame.hidden){frame.hidden=true;frame.removeAttribute('srcdoc');$('play').textContent='▶  Run 3D'}
}
function setMode(m){
  mode=m; ruler=[];$('ruler').hidden=m!=='measure';
  for(const id of Object.keys(modes)) $(id).classList.toggle('active',m===id);
  Array.from($('classes').children).forEach((b,i)=>b.classList.toggle('active',i===mode));
  $('tip').textContent=modes[m]||'Drag to paint '+names[m].toLowerCase()+' · Undo to reverse';
  view.style.cursor=m==='pan'?'grab':'crosshair';
  draw();
}
for(const id of ['pan','crop','measure','rock']) $(id).onclick=()=>setMode(id);
names.forEach((name,i)=>{
  const button=document.createElement('button');
  button.innerHTML='<i style="background:'+colors[i]+'"></i>'+name;
  button.onclick=()=>{setMode(i);setOverlay(true)};
  $('classes').append(button);
});
function snapshot(){
  hideGame();
  history.push(structuredClone(state));
  if(history.length>35)history.shift();
}
function inBox(p){
  const b=state.box;
  return p.x>=b.x && p.x<b.x+b.w && p.y>=b.y && p.y<b.y+b.h;
}
function update(){
  const {box,metres,course,auto}=state;
  $('width').value=+metres.toFixed(2);
  $('auto').checked=auto;
  $('dimensions').textContent=Math.round(metres)+' × '+Math.round(metres*box.h/box.w)+' m · '+(state.calibrated?'Scale set':'Estimated width. Calibrate before racing.');
  $('summary').textContent=course.length<2?'Place at least two points':(course.length-2)+(course.length===3?' control':' controls')+' + finish · '+Math.round(course.slice(1).reduce((sum,p,i)=>sum+dist(p,course[i]),0)*metres/box.w)+' m straight line';
  $('undo').disabled=!history.length;
  say(box.w+' × '+box.h+' px  ·  '+paths.filter(path=>path.some(inBox)).length+' candidate trails  ·  '+state.rocks.filter(inBox).length+' boulders');
  draw();
}
function dist(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
function line(c,points,width,color){
  if(!points.length)return;
  c.lineWidth=width;c.lineJoin=c.lineCap='round';c.strokeStyle=color;
  c.beginPath();c.moveTo(points[0].x,points[0].y);
  for(const p of points)c.lineTo(p.x,p.y);
  if(points.length===1)c.lineTo(points[0].x+.01,points[0].y);
  c.stroke();
}
function strokes(c){
  if(state.auto)for(const p of detected.paths)line(c,p,3,colors[5]);
  for(const s of state.edits)line(c,s.p,s.size,colors[s.id]);
}
// A correction mask also clips auto-detected trail vectors at painted boundaries.
function rebuild(){
  paths=state.auto?detected.paths.slice():[];
  for(const s of state.edits)if(s.id===5)paths.push(s.p);
  labels=base.slice();
  const c=overlay.getContext('2d',{willReadFrequently:true});
  c.clearRect(0,0,W,H);strokes(c);
  const img=c.getImageData(0,0,W,H),d=img.data;
  for(let i=0;i<labels.length;i++){
    const j=i*4;
    if(d[j+3]>=110){
      let min=Infinity;
      for(let t=0;t<rgb.length;t++){
        const [r,g,b]=rgb[t],err=Math.abs(d[j]-r)+Math.abs(d[j+1]-g)+Math.abs(d[j+2]-b);
        if(err<min){labels[i]=t;min=err}
      }
    }
    const a=rgb[labels[i]];
    d[j]=a[0];d[j+1]=a[1];d[j+2]=a[2];d[j+3]=labels[i]===0?32:255;
  }
  c.putImageData(img,0,0);
  update();
}
function suggested(){
  return suggestCourse({...state,width:W,labels,paths});
}
function validate(s,w,h){
  const {box,edits,rocks,course,name,metres}=s;
  function point(p){return Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<w&&p.y>=0&&p.y<h}
  if(typeof name!=='string'||name.length>256||!Number.isFinite(metres)||metres<=0||
     !point(box)||!Number.isInteger(box.x)||!Number.isInteger(box.y)||![box.w,box.h].every(v=>Number.isInteger(v)&&v>0)||box.x+box.w>w||box.y+box.h>h||
     ![rocks,course].every(list=>Array.isArray(list)&&list.length<2000&&list.every(point))||
     !Array.isArray(edits)||edits.length>5000||!edits.every(e=>Number.isInteger(e.id)&&e.id>=0&&e.id<=5&&Number.isFinite(e.size)&&e.size>0&&e.size<=65&&Array.isArray(e.p)&&e.p.every(point)))
    throw Error('Invalid editor session.');
}
async function load(file){
  const id=++token;
  if(!file && file!==null)return;
  say('Reading map…');hideGame();
  try{
    let saved;
    const demo=file===null;
    if(demo)file=await (await fetch(DEMO_IMAGE)).blob();
    if(/\.fieldwork$/i.test(file.name)){
      if(file.size>40000000)throw Error('Oversized session.');
      const session=JSON.parse(await file.text());
      if(session.version!==1||!/^data:image\/png;base64,/.test(session.image))throw Error('Invalid editor session.');
      saved=session.state;
      file=await (await fetch(session.image)).blob();
    }
    const photo=await decode(file);
    const ratio=Math.min(1,1600/Math.max(photo.width,photo.height));
    const w=Math.round(photo.width*ratio),h=Math.round(photo.height*ratio);
    if(Math.min(w,h)<32)throw Error('Use a larger map image.');
    if(saved)validate(saved,w,h);
    const sheet=canvas(w,h), c=sheet.getContext('2d');
    c.fillStyle='white';c.fillRect(0,0,w,h);c.drawImage(photo,0,0,w,h);photo.close?.();
    if(id!==token)return;
    const result=detect(c.getImageData(0,0,w,h));
    detected=result;W=w;H=h;src=sheet;overlay=canvas(W,H);
    base=detected.labels.map(n=>n===5?0:n);
    state=saved||{box:{x:0,y:0,w,h},name:demo?'Pine Ridge':file.name.replace(/\.[^.]+$/,'').slice(0,200)||'Course',metres:demo?320:w,calibrated:demo,course:[],edits:[],rocks:[],auto:true};
    history=[];drag=null;
    $('filename').textContent=state.name+(demo?'  ·  Demo':'');
    detected.palette.forEach((color,i)=>{
      const btn=$('classes').children[i];
      btn.title='Source palette estimate '+color;
      btn.firstChild.style.background=colors[i];
    });
    rebuild();
    if(demo)state.rocks=DEMO_ROCKS.map(p=>({x:p.x*w/320,y:h-p.z*h/320}));
    if(!saved)state.course=demo?[[155,32],[146,72],[84,145],[75,229],[218,180],[213,127]].map(([x,z])=>({x:x*w/320,y:h-z*h/320})):suggested();
    update();setMode('pan');fit();
  }catch(e){say('Could not load map. '+e.message,true);console.error(e)}
}
function drawCourse(c){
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
function fit(){
  if(!state||!view.clientWidth)return;
  const {x,y,w,h}=state.box;
  k=Math.max(.02,Math.min((view.clientWidth-46)/w,(view.clientHeight-85)/h));
  ox=(view.clientWidth-w*k)/2-x*k;oy=(view.clientHeight-h*k)/2-y*k-16;
  draw();
}
function draw(){
  if(!src||!view.clientWidth)return;
  const dpr=Math.min(2,devicePixelRatio);
  const cw=view.clientWidth,ch=view.clientHeight;
  if(view.width!==Math.round(cw*dpr)||view.height!==Math.round(ch*dpr)){
    view.width=Math.round(cw*dpr);view.height=Math.round(ch*dpr);
  }
  ctx.resetTransform();ctx.clearRect(0,0,view.width,view.height);
  ctx.setTransform(k*dpr,0,0,k*dpr,ox*dpr,oy*dpr);
  ctx.save();
  ctx.shadowColor='#103c3438';ctx.shadowBlur=15;ctx.shadowOffsetY=5;ctx.drawImage(src,0,0);ctx.restore();
  if(over){
    ctx.save();ctx.globalAlpha=.88;
    for(const s of state.edits)line(ctx,s.p,s.size,colors[s.id]);
    ctx.restore();ctx.globalAlpha=+$('opacity').value/100;ctx.drawImage(overlay,0,0);ctx.globalAlpha=1}
  if(drag?.type==='brush')line(ctx,drag.p,drag.size,colors[drag.id]);
  if(over)drawCourse(ctx);
  else if(state.course.length && mode==='course')drawCourse(ctx);
  const {x,y,w,h}=state.box;
  ctx.fillStyle='#173c3477';ctx.beginPath();ctx.rect(0,0,W,H);ctx.rect(x,y,w,h);ctx.fill('evenodd');
  if(drag?.type==='crop'){
    ctx.strokeStyle='#005e4d';ctx.lineWidth=2/k;
    ctx.strokeRect(drag.a.x,drag.a.y,drag.b.x-drag.a.x,drag.b.y-drag.a.y);
  }
  line(ctx,ruler,3/k,'#ef591f');
  for(const p of ruler){ctx.fillStyle='#ef591f';ctx.beginPath();ctx.arc(p.x,p.y,5/k,0,2*Math.PI);ctx.fill()}
  $('zoom').textContent=Math.round(k*100)+'%';
}
function zoom(f,x=view.clientWidth/2,y=view.clientHeight/2){
  const next=clamp(k*f,.02,25);
  ox=x-(x-ox)*next/k;oy=y-(y-oy)*next/k;k=next;draw();
}
function pos(e){
  const rect=view.getBoundingClientRect();
  return {x:clamp((e.clientX-rect.left-ox)/k,0,W-.001),y:clamp((e.clientY-rect.top-oy)/k,0,H-.001)};
}
function setOverlay(value){
  over=value;$('original').classList.toggle('active',!over);$('detected').classList.toggle('active',over);draw();
}
view.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.18:1/1.18,e.offsetX,e.offsetY)};
view.onpointerdown=e=>{
  if(!state||drag)return;
  const rect=view.getBoundingClientRect();
  if(mode!=='pan' && !e.shiftKey && (e.clientX-rect.left<ox || e.clientY-rect.top<oy || e.clientX-rect.left>ox+k*W || e.clientY-rect.top>oy+k*H))return;
  view.setPointerCapture(e.pointerId);
  const p=pos(e),b=state.box;
  if(over && mode==='pan' && e.button===0 && !e.shiftKey){
    const index=state.course.findIndex(q=>dist(p,q)<Math.max(9/k,.03*Math.min(b.w,b.h)));
    if(index>=0){
      snapshot();
      drag={type:'control',index};
      return;
    }
  }
  if(mode==='pan'||e.button===1||e.shiftKey){drag={type:'pan',x:e.clientX-ox,y:e.clientY-oy};return}
  if(mode==='crop'){drag={type:'crop',a:p,b:p};return}
  if(p.x<b.x||p.y<b.y||p.x>=b.x+b.w||p.y>=b.y+b.h)return;
  if(mode==='measure'){
    if(ruler.length===2)ruler=[];
    ruler.push(p);draw();
    if(ruler.length===2)say('Enter the real distance and click Set scale.');
  }else if(mode==='rock'||mode==='course'){
    snapshot();(mode==='rock'?state.rocks:state.course).push(p);setOverlay(true);update();
  }else{
    drag={type:'brush',id:mode,p:[p],size:+$('size').value};draw();
  }
};
view.onpointermove=e=>{
  if(!drag)return;
  if(drag.type==='pan'){ox=e.clientX-drag.x;oy=e.clientY-drag.y}
  else if(drag.type==='crop')drag.b=pos(e);
  else if(drag.type==='control'){
    const p=pos(e);
    if(inBox(p))state.course[drag.index]=p;
  }
  else if(dist(drag.p.at(-1),pos(e))>1)drag.p.push(pos(e));
  draw();
};
view.onpointerup=e=>{
  const action=drag;drag=null;
  if(action?.type==='control')update();
  else if(action?.type==='brush'){
    snapshot();state.edits.push(action);rebuild();
  }else if(action?.type==='crop'){
    const a=action.a,b=pos(e);
    const w=Math.round(Math.abs(a.x-b.x)),h=Math.round(Math.abs(a.y-b.y));
    if(Math.min(w,h)<32){draw();say('Select at least 32 pixels on each side.',true);return}
    snapshot();state.metres*=w/state.box.w;
    state.box={x:Math.floor(Math.min(a.x,b.x)),y:Math.floor(Math.min(a.y,b.y)),w,h};
    state.course=suggested();setMode('pan');update();fit();
  }
};
view.onpointercancel=()=>{drag=null;update()};
$('file').onchange=e=>{load(e.target.files[0]);e.target.value=''};
document.ondragover=e=>{e.preventDefault();$('board').classList.add('drag')};
document.ondragleave=()=>$('board').classList.remove('drag');
document.ondrop=e=>{e.preventDefault();$('board').classList.remove('drag');load(e.dataTransfer.files[0])};
$('demo').onclick=()=>load(null);
$('fit').onclick=fit;$('minus').onclick=()=>zoom(.8);$('plus').onclick=()=>zoom(1.25);
$('opacity').oninput=()=>setOverlay(true);
$('size').oninput=()=>$('diameter').textContent=$('size').value+'px';
$('detected').onclick=()=>setOverlay(true);$('original').onclick=()=>setOverlay(false);
$('auto').onchange=()=>{snapshot();state.auto=$('auto').checked;rebuild()};
$('undo').onclick=()=>{if(history.length){hideGame();state=history.pop();rebuild();fit()}};
$('course').onclick=()=>{snapshot();state.course=[];setOverlay(true);setMode('course');update()};
$('suggest').onclick=()=>{snapshot();state.course=suggested();setOverlay(true);setMode('pan');update()};
function scale(m){
  if(!Number.isFinite(m)||m<=0){update();say('Set a positive distance.',true);return}
  snapshot();state.metres=m;state.calibrated=true;setMode('pan');update();
}
$('width').onchange=()=>scale(+$('width').value);
$('apply').onclick=()=>{
  if(ruler.length!==2||dist(...ruler)<2){say('Select two distinct points on the map.',true);return}
  scale(+$('known').value*state.box.w/dist(...ruler));
};
function download(blob,name){
  const link=document.createElement('a');link.download=name;link.href=URL.createObjectURL(blob);link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
function create(){
  const {box:b}=state;
  const world=makeWorld({...state,width:W,labels,paths});
  const sheet=canvas(b.w,b.h), c=sheet.getContext('2d');
  c.translate(-b.x,-b.y);c.drawImage(src,0,0);
  for(const edit of state.edits)line(c,edit.p,edit.id===5?Math.min(edit.size,3):edit.size,edit.id===0?'white':colors[edit.id]);
  drawCourse(c);
  const image=sheet.toDataURL().split(',')[1];
  const data=JSON.stringify(world);
  say(world.trees.length.toLocaleString()+' trees · '+world.features.length+' features · '+(state.calibrated?'Scale set':'Estimated scale'));
  return {image,data};
}
function generate(action){
  $('exportMenu').hidden=true;
  try{
    const stem=state.name.replace(/[^\p{L}\p{N} _-]/gu,'_').trim()||'Course';
    if(action==='session'){
      download(new Blob([JSON.stringify({version:1,image:src.toDataURL(),state})]),stem+'.fieldwork');return;
    }
    const {image,data}=create();
    if(action==='unity'){
      const archive=zipSync({'Map.png':Uint8Array.from(atob(image),c=>c.charCodeAt(0)),'World.json':strToU8(data)});
      download(new Blob([archive],{type:'application/zip'}),stem+'-Unity.zip');
    }else{
      const html=GAME_TEMPLATE.replace('__PNG__',()=>image).replace('__WORLD__',()=>data.replaceAll('<','\\u003c'));
      if(action==='browser')download(new Blob([html],{type:'text/html'}),stem+'.html');
      else{
        frame.srcdoc=html;frame.hidden=false;$('play').textContent='Close 3D';
      }
    }
  }catch(e){say(e.message,true);console.error(e)}
}
$('play').onclick=()=>frame.hidden?generate('play'):hideGame();
$('export').onclick=()=>$('exportMenu').hidden=!$('exportMenu').hidden;
for(const id of ['browser','unity','session'])$(id).onclick=()=>generate(id);
document.addEventListener('click',e=>{if(!e.target.closest('#export,#exportMenu'))$('exportMenu').hidden=true});
new ResizeObserver(fit).observe($('board'));
load(null);
