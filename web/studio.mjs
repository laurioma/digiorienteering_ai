import {drawCourse} from './course.mjs';
import {saveMap,record} from './library.mjs';
import {zipSync,strToU8,gunzipSync,strFromU8} from 'fflate';
import {canvas,decode} from './images.mjs';
import {compose,size} from './layers.mjs';
import {demo,endpoint,queryFor,osmLayer} from './osm.mjs';
import sample from './nomme.json';
import {surveyLayer} from './survey.mjs';
import {hostedSurvey} from './keskus.mjs';
import {showAreaMap} from './area-map.mjs';

const $=id=>document.getElementById(id);
const nommeSurvey=JSON.parse(strFromU8(gunzipSync(Uint8Array.from(atob(NOMME_SURVEY),c=>c.charCodeAt(0)))));
const local=location.origin==='http://127.0.0.1:5181';
let survey;
const view=$('canvas'),ctx=view.getContext('2d'),frame=$('game');
const box={x:0,y:0,w:size,h:size};
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
let state,scene,area,extract,image,pending,transform,active,drag,mode='pan',markers=true;
let ox=0,oy=0,k=1,history=[],revision=0;
function say(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error)}
function hideGame(){
  frame.hidden=true;frame.removeAttribute('srcdoc');$('play').textContent='▶  Run 3D';
}
function snapshot(){
  hideGame();history.push(structuredClone(state.course));if(history.length>35)history.shift();
}
function setMode(m){
  mode=m;markers=true;
  $('pan').classList.toggle('active',m==='pan');
  $('course').classList.toggle('active',m==='course');
  $('tip').textContent=m==='pan'?'Drag markers or pan · Wheel to zoom':'Click start, controls and finish · Select Pan when done';
  update();
}
function update(){
  const route=state.course;
  $('undo').disabled=!history.length;
  $('markers').classList.toggle('active',markers);
  $('filename').textContent=active?image.name:'Generated OSM map';
  $('editImage').disabled=!image;
  $('baseMap').disabled=!active;
  $('summary').textContent=route.length<2?'Place a start and finish':(route.length-2)+' controls + finish · '+Math.round(route.slice(1).reduce((sum,p,i)=>sum+dist(p,route[i]),0)*area.metres/size)+' m';
  say('OpenStreetMap · '+area.lat.toFixed(5)+', '+area.lon.toFixed(5));
  draw();
}
function install(a,data,course,photo=null,showImage=false,regional=null){
  const osm=osmLayer(a,data);
  const next=compose(a,regional?[osm,surveyLayer(a,regional,osm)]:[osm]);
  if(course!==undefined&&(!Array.isArray(course)||course.length>2000||!course.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<size&&p.y>=0&&p.y<size)))throw Error('Invalid course.');
  hideGame();
  scene=next;area=a;extract=data;image=photo;active=!!photo&&showImage;survey=regional;
  state={course:course??scene.suggest(),box,rocks:[],name:'Fieldwork '+area.lat.toFixed(5)+' '+area.lon.toFixed(5)};
  drag=null;history=[];
  $('source').textContent=(data===sample?'Nõmme · ':'')+(regional?'OSM + survey':'OpenStreetMap');
  $('national').hidden=!regional;
  $('dimensions').textContent=area.metres+' × '+area.metres+' m · '+scene.relief;
  $('detail').textContent=regional?'North up · 2.5 m contours':'North up · Flat terrain';
  $('objects').textContent=scene.summary;
  setMode('pan');fit();
}
$('openWorld').onclick=$('changeArea').onclick=()=>{
  $('lat').value=area.lat;$('lon').value=area.lon;$('area').value=area.metres;
  $('areaStatus').textContent='Loading an area replaces the course. Survey coverage includes central Nõmme. The full square must fit inside the survey.';
  $('picker').showModal();
  showAreaMap(area,scene.map);
};
$('cancelArea').onclick=()=>$('picker').close();
$('picker').onclose=()=>{revision++;$('useArea').disabled=false};
$('sample').onclick=()=>{
  install(demo,sample,undefined,null,false,$('regional').checked?nommeSurvey:null);
  $('picker').close();
};
async function getSurvey(a){
  if(a.lat===demo.lat&&a.lon===demo.lon&&a.metres===demo.metres)return nommeSurvey;
  if(!local)return hostedSurvey(a);
  const res=await fetch('/survey?'+new URLSearchParams(a),{signal:AbortSignal.timeout(30000)});
  if(res.status===204)return null;
  if(!res.ok)throw Error('Survey unavailable');
  return res.json();
}
$('useArea').onclick=async()=>{
  const id=++revision;
  try{
    const a={lat:$('lat').valueAsNumber,lon:$('lon').valueAsNumber,metres:Number($('area').value)};
    const query=queryFor(a.lat,a.lon,a.metres);
    $('useArea').disabled=true;$('areaStatus').textContent='Reading OpenStreetMap features…';
    const url=local?'/osm?'+new URLSearchParams(a):endpoint+encodeURIComponent(query);
    const res=await fetch(url,{signal:AbortSignal.timeout(28000)});
    if(!res.ok)throw Error('Overpass returned '+res.status);
    const data=await res.json();
    if(id!==revision)return;
    if(!data.elements?.length)throw Error('No map objects found here.');
    const wanted=$('regional').checked;
    $('areaStatus').textContent='Checking terrain, buildings and vegetation…';
    const pack=wanted?await getSurvey(a):null;
    if(id!==revision)return;
    install(a,data,undefined,null,false,pack);$('picker').close();
    if(wanted&&!pack)say('No survey available for this area. Loaded OpenStreetMap only.');
  }catch(e){
    if(id!==revision)return;
    $('useArea').disabled=false;
    $('areaStatus').textContent=e.message+' Try again or open the offline demo.';
  }
};
function paint(c,photo,t,opacity=1){
  c.save();c.globalAlpha=opacity;c.translate(size/2+t.x,size/2+t.y);
  c.rotate(t.angle*Math.PI/180);
  const factor=size/Math.max(photo.width,photo.height)*t.scale/100;
  c.scale(factor,factor);c.drawImage(photo,-photo.width/2,-photo.height/2);c.restore();
}
function paper(c){
  c.drawImage(scene.map,0,0);
  if(active)paint(c,image.sheet,image.transform);
}
const preview=$('alignment');
function align(){
  const c=preview.getContext('2d');
  c.setTransform(preview.width/size,0,0,preview.width/size,0,0);
  c.drawImage(scene.map,0,0);
  paint(c,pending.sheet,transform,$('opacity').value/100);
  for(const key of ['angle','scale','opacity'])$(key+'Value').value=$(key).value+(key==='angle'?'°':'%');
}
function reset(t={x:0,y:0,scale:100,angle:0}){
  transform={...t};$('angle').value=t.angle;$('scale').value=t.scale;$('opacity').value=55;align();
}
function edit(photo){
  pending=photo;reset(photo.transform);$('align').showModal();
}
for(const key of ['angle','scale','opacity'])$(key).oninput=()=>{
  transform.angle=+$('angle').value;transform.scale=+$('scale').value;align();
};
let shift;
preview.onpointerdown=e=>{
  preview.setPointerCapture(e.pointerId);
  shift={x:e.clientX,y:e.clientY,start:{...transform}};
};
preview.onpointermove=e=>{
  if(!shift)return;
  transform.x=shift.start.x+(e.clientX-shift.x)*size/preview.clientWidth;
  transform.y=shift.start.y+(e.clientY-shift.y)*size/preview.clientHeight;align();
};
preview.onlostpointercapture=()=>{shift=null};
$('resetImage').onclick=()=>reset();
$('cancelImage').onclick=()=>$('align').close();
$('applyImage').onclick=()=>{
  image={...pending,transform};active=true;hideGame();$('align').close();update();
};
$('editImage').onclick=()=>edit(image);
$('baseMap').onclick=()=>{active=false;hideGame();update()};
async function openFile(file){
  if(!file)return;
  const id=++revision;
  try{
    if(file.size>96000000)throw Error('Maximum session size is 96 MB.');
    if(/\.fieldwork$/i.test(file.name)){
      const s=JSON.parse(await file.text());
      if(s.version!==2)throw Error('Use an OSM session. Earlier image-only sessions have no world coordinates.');
      let photo;
      if(s.image){
        const {url,name,transform:t}=s.image;
        if(!/^data:image\/png;base64,/.test(url)||typeof name!=='string'||![t.x,t.y,t.angle,t.scale].every(Number.isFinite)||t.scale<10||t.scale>800)throw Error('Invalid image layer.');
        const bitmap=await decode(await (await fetch(url)).blob());
        const sheet=canvas(bitmap.width,bitmap.height);sheet.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
        photo={sheet,name,transform:t};
      }
      const pack=s.survey??($('regional').checked?await getSurvey(s.area):null);
      if(id===revision)install(s.area,s.extract,s.course,photo,s.active,pack);
      return;
    }
    const bitmap=await decode(file);
    const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
    const sheet=canvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
    sheet.getContext('2d').drawImage(bitmap,0,0,sheet.width,sheet.height);bitmap.close?.();
    if(id===revision)edit({name:file.name,sheet});
  }catch(e){say(e.message,true)}
}
$('file').onchange=e=>{openFile(e.target.files[0]);e.target.value=''};
document.ondragover=e=>e.preventDefault();
document.ondrop=e=>{e.preventDefault();if(!document.querySelector('dialog[open]'))openFile(e.dataTransfer.files[0])};
function fit(){
  if(!state)return;
  k=Math.max(.02,Math.min(view.clientWidth-38,view.clientHeight-85)/size);
  ox=(view.clientWidth-size*k)/2;oy=(view.clientHeight-size*k)/2-15;draw();
}
function draw(){
  if(!state)return;
  const d=devicePixelRatio;
  view.width=Math.round(view.clientWidth*d);view.height=Math.round(view.clientHeight*d);
  ctx.setTransform(k*d,0,0,k*d,ox*d,oy*d);
  ctx.beginPath();ctx.rect(0,0,size,size);ctx.clip();
  paper(ctx);if(markers)drawCourse(ctx,state);
  $('zoom').textContent=Math.round(k*100)+'%';
}
function zoom(f,x=view.clientWidth/2,y=view.clientHeight/2){
  const next=clamp(k*f,.02,25);
  ox=x-(x-ox)*next/k;oy=y-(y-oy)*next/k;k=next;draw();
}
function pos(e){return {x:(e.offsetX-ox)/k,y:(e.offsetY-oy)/k}}
view.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.18:1/1.18,e.offsetX,e.offsetY)};
view.onpointerdown=e=>{
  const p=pos(e);
  view.setPointerCapture(e.pointerId);
  const index=markers?state.course.findIndex(q=>dist(p,q)<Math.max(9/k,26)):-1;
  if(e.shiftKey||e.button!==0||(mode==='pan'&&index<0)){
    drag={x:e.clientX-ox,y:e.clientY-oy};return;
  }
  if(mode==='course'){
    if(p.x<0||p.y<0||p.x>=size||p.y>=size)return;
    snapshot();markers=true;state.course.push(p);update();
  }else{snapshot();drag={index}}
};
view.onpointermove=e=>{
  if(!drag)return;
  if(drag.index===undefined){ox=e.clientX-drag.x;oy=e.clientY-drag.y}
  else{
    const p=pos(e);
    state.course[drag.index]={x:clamp(p.x,0,size-.01),y:clamp(p.y,0,size-.01)};
  }
  draw();
};
view.onlostpointercapture=()=>{drag=null;update()};
$('pan').onclick=()=>setMode('pan');
$('fit').onclick=fit;$('minus').onclick=()=>zoom(.8);$('plus').onclick=()=>zoom(1.25);
$('markers').onclick=()=>{markers=!markers;update()};
$('undo').onclick=()=>{if(history.length){hideGame();state.course=history.pop();update()}};
$('course').onclick=()=>{snapshot();state.course=[];setMode('course')};
$('suggest').onclick=()=>{snapshot();state.course=scene.suggest();setMode('pan')};
function create(){
  const world=scene.world(state.course);
  if(!survey&&!$('regional').checked)world.flatByChoice=true;
  const sheet=canvas(size,size),c=sheet.getContext('2d');
  paper(c);drawCourse(c,state);
  c.fillStyle='#fffe';c.fillRect(0,size-24,size,24);
  c.font='15px sans-serif';c.fillStyle='#123a32';c.fillText(world.credits,8,size-7,size-16);
  return {image:sheet.toDataURL().split(',')[1],data:JSON.stringify(world)};
}
function session(){
  const layer=image?{name:image.name,transform:image.transform,url:image.sheet.toDataURL()}:null;
  return {version:2,area,extract,survey,image:layer,active,course:state.course};
}
function download(blob,name){
  const link=document.createElement('a');link.download=name;link.href=URL.createObjectURL(blob);link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

function generate(action){
  $('exportMenu').hidden=true;
  try{
    const stem=state.name.replace(/[^\p{L}\p{N} _-]/gu,'_').trim()||'Course';
    if(action==='session'){
      download(new Blob([JSON.stringify(session())]),stem+'.fieldwork');return;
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
if(location.protocol.startsWith('http')){
  $('library').hidden=$('save').hidden=false;
  $('save').onclick=()=>{
    if(state.course.length<2)return say('Place a start and finish first.',true);
    $('mapName').value=extract===sample?'Nõmme':state.name;
    $('saveDialog').showModal();$('mapName').select();
  };
  $('saveForm').onsubmit=async e=>{
    e.preventDefault();
    const name=$('mapName').value.trim();
    if(!name)return;
    $('confirmSave').disabled=true;
    try{
      const {image,data}=create();
      const map=await record(crypto.randomUUID(),name,image,JSON.parse(data));
      await saveMap(map);
      location.href='../?map='+map.id;
    }catch(error){$('saveError').textContent=error.message}
    finally{$('confirmSave').disabled=false}
  };
}
$('play').onclick=()=>frame.hidden?generate('play'):hideGame();
$('export').onclick=()=>$('exportMenu').hidden=!$('exportMenu').hidden;
for(const id of ['browser','unity','session'])$(id).onclick=()=>generate(id);
document.addEventListener('click',e=>{if(!e.target.closest('#export,#exportMenu'))$('exportMenu').hidden=true});

new ResizeObserver(fit).observe($('board'));
install(demo,sample,undefined,null,false,nommeSurvey);
