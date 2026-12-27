import {drawCourse} from './course.mjs';
import {saveMap,record,updateKey} from './library.mjs';
import {zipSync,strToU8,gunzipSync,strFromU8} from 'fflate';
import {canvas} from './canvas.mjs';
import {compose,size} from './layers.mjs';
import {demo,endpoint,queryFor,osmLayer} from './osm.mjs';
import sample from './nomme.json';
import {surveyLayer} from './survey.mjs';
import {hostedSurvey} from './keskus.mjs';
import {showAreaMap} from './area-map.mjs';
import {routeChecker} from './route.mjs';
import {inEstonia,liveSurvey,addLandforms} from './live.mjs';
import {progressView} from './progress.mjs';
import {showVersion} from './version.mjs';
import {count} from './usage.mjs';

const $=id=>document.getElementById(id);
const nommeSurvey=JSON.parse(strFromU8(gunzipSync(Uint8Array.from(atob(NOMME_SURVEY),c=>c.charCodeAt(0)))));
const local=location.origin==='http://127.0.0.1:5181';
let survey,useSurvey=true;
const view=$('canvas'),ctx=view.getContext('2d'),frame=$('game');
const box={x:0,y:0,w:size,h:size};
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
let state,scene,area,extract,drag,mode='pan',markers=true;
let ox=0,oy=0,k=1,history=[],revision=0;
let checker,issues=[],checking;
// updating: the published course that the map on screen will replace. wanted: one still to be loaded.
let updating=null,wantedUpdate=null;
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
// The barriers depend on the area only, so one checker serves every edit.
function checkRoute(){
  clearTimeout(checking);checking=null;
  const scale=area.metres/size,metres=p=>({x:p.x*scale,z:(size-p.y)*scale}),ready=state.course.length>1;
  if(ready)checker??=routeChecker(scene.world([{x:0,y:0},{x:1,y:1}]));
  issues=ready?checker(state.course.map(metres)):[];
  const lines=issues.map(({level,text})=>[level,text]);
  if(ready&&!issues.some(i=>i.level!=='note'))lines.unshift(['ok','✓ Every control can be reached and punched.']);
  $('route').replaceChildren(...lines.map(([level,text])=>{
    const item=document.createElement('li');item.className=level;item.textContent=text;return item;
  }));
  draw();
  return issues;
}
function update(){
  const route=state.course;
  issues=[];$('route').replaceChildren();
  clearTimeout(checking);checking=setTimeout(checkRoute,120);
  $('undo').disabled=!history.length;
  $('markers').classList.toggle('active',markers);
  $('summary').textContent=route.length<2?'Place a start and finish':(route.length-2)+' controls + finish · '+Math.round(route.slice(1).reduce((sum,p,i)=>sum+dist(p,route[i]),0)*area.metres/size)+' m';
  say('OpenStreetMap · '+area.lat.toFixed(5)+', '+area.lon.toFixed(5));
  draw();
}
function install(a,data,course,regional=null,wanted=!!regional,season=$('season').value,weather=$('weather').value){
  const osm=osmLayer(a,data);
  const next=compose(a,regional?[osm,surveyLayer(a,regional,osm)]:[osm]);
  if(course!==undefined&&(!Array.isArray(course)||course.length>2000||!course.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<size&&p.y>=0&&p.y<size)))throw Error('Invalid course.');
  hideGame();
  scene=next;area=a;extract=data;survey=regional;useSurvey=wanted;checker=null;
  state={course:course??scene.suggest(),box,metres:area.metres,ink:scene.ink,name:'Fieldwork '+area.lat.toFixed(5)+' '+area.lon.toFixed(5)};
  drag=null;history=[];
  updating=null;$('updating').hidden=true;
  $('season').value=season;
  if(!$('season').value)$('season').value='auto';
  $('weather').value=weather==='cloudy'?'cloudy':'sunny';
  $('source').textContent=(data===sample?'Nõmme · ':'')+(regional?'OSM + survey':'OpenStreetMap');
  $('national').hidden=!regional;
  $('sources').textContent=/DTM/.test(regional?.credits||'')?regional.credits:'Geo3D · DTM · ETAK';
  $('dimensions').textContent=area.metres+' × '+area.metres+' m · '+scene.relief;
  $('detail').textContent='North up · '+scene.legend+(regional?'':' · Flat terrain');
  $('objects').textContent=scene.summary;
  setMode('pan');fit();
}
$('changeArea').onclick=()=>{
  $('regional').checked=useSurvey;
  $('lat').value=area.lat;$('lon').value=area.lon;$('area').value=area.metres;
  $('areaStatus').textContent='Loading an area replaces the course. Areas in Estonia get real heights and national map data.';
  $('picker').showModal();
  showAreaMap(area,scene.map);
};
$('cancelArea').onclick=()=>$('picker').close();
$('picker').onclose=()=>{revision++;wantedUpdate=null;job?.abort();$('loading').hidden=true;$('useArea').disabled=false};
// Prepared surveys also hold surveyed trees and detailed buildings, so they come first.
// Everywhere else in Estonia the national services supply heights and map data.
async function getSurvey(a,signal,progress){
  if(a.lat===demo.lat&&a.lon===demo.lon&&a.metres===demo.metres)return nommeSurvey;
  try{
    const res=local?await fetch('/survey?'+new URLSearchParams(a),{signal}):null;
    const pack=res?res.status===200?await res.json():null:await hostedSurvey(a);
    if(pack)return pack;
  }catch(e){signal.throwIfAborted();console.warn('Prepared survey unavailable:',e)}
  return liveSurvey(a,{signal,progress});
}
async function getExtract(a,signal,progress){
  const query=queryFor(a.lat,a.lon,a.metres);
  const url=local?'/osm?'+new URLSearchParams(a):endpoint+encodeURIComponent(query);
  const res=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(40000)])});
  if(!res.ok)throw Error('OpenStreetMap returned '+res.status+'.');
  const parts=[];
  let loaded=0;
  for(const reader=res.body.getReader();;){
    const {done,value}=await reader.read();
    if(done)break;
    parts.push(value);progress(loaded+=value.length);
  }
  const data=JSON.parse(await new Blob(parts).text());
  if(!data.elements?.length)throw Error('No map objects found here.');
  return data;
}
let job;
$('useArea').onclick=async()=>{
  const id=++revision,{signal}=job=new AbortController(),wanted=$('regional').checked;
  try{
    let a={lat:$('lat').valueAsNumber,lon:$('lon').valueAsNumber,metres:Number($('area').value)};
    // The picker may round the centre. The controls only fit the exact one.
    const same=w=>w?.metres===a.metres&&Math.abs(w.lat-a.lat)<1e-6&&Math.abs(w.lon-a.lon)<1e-6;
    const update=same(wantedUpdate?.area)?wantedUpdate:null;
    if(update)a=update.area;
    queryFor(a.lat,a.lon,a.metres);
    const regional=wanted&&inEstonia(a);
    $('useArea').disabled=true;$('areaStatus').textContent='';$('loading').hidden=false;
    const step=progressView($('bar'),$('steps'),[{key:'osm',label:'OpenStreetMap',weight:4,unit:'bytes'},
      ...regional?[{key:'heights',label:'Ground heights',weight:3,unit:'bytes'},{key:'map',label:'Estonian map data',weight:2,unit:'parts'},{key:'trees',label:'Tree heights',weight:1}]:[],
      {key:'draw',label:'Drawing the map',weight:1}]);
    const failed=e=>{signal.throwIfAborted();console.warn('Survey unavailable:',e);
      for(const key of ['heights','map','trees'])step(key,{state:'failed'});return e};
    step('osm',{state:'working'});
    if(regional)step('heights',{state:'working'});
    const [data,pack]=await Promise.all([
      getExtract(a,signal,loaded=>step('osm',{loaded})).then(data=>{step('osm',{state:'done'});return data}),
      regional?getSurvey(a,signal,(key,loaded,total)=>{
        if(key==='map')step('heights',{state:'done'});
        if(key==='trees')return step(key,{state:loaded?'done':'working'});
        step(key,{state:'working',loaded,total});
      }).then(pack=>{for(const key of ['heights','map','trees'])step(key,pack?{state:'done'}:{state:'failed',note:'No data here'});return pack},failed):null
    ]);
    if(id!==revision)return;
    step('draw',{state:'working'});
    // Let the browser paint the last step before the map takes over the thread.
    await new Promise(done=>requestAnimationFrame(()=>setTimeout(done)));
    if(id!==revision)return;
    const survey=pack instanceof Error?null:pack;
    // A published map must not lose its heights because a service was slow.
    if(update&&regional&&!survey)throw Error('Heights and Estonian map data did not arrive.');
    if(survey?.terrain)try{addLandforms(survey)}catch(e){console.warn('Landforms skipped:',e)}
    if(update){
      const scale=size/a.metres;
      install(a,data,update.course.map(p=>({x:clamp(p.x*scale,0,size-.01),y:clamp(size-p.z*scale,0,size-.01)})),survey,wanted,update.season??'auto',update.weather);
      updating=update;$('updating').hidden=false;
      $('updating').textContent='New version of '+update.name+'. Check the course and save it. The published map changes only when you replace it.';
    }else install(a,data,undefined,survey,wanted);
    $('picker').close();
    if(pack instanceof Error)say('Heights and Estonian map data could not be loaded. Loaded OpenStreetMap only. Load the area again to retry.',true);
    else if(survey?.missing?.length)say('Loaded, but some Estonian map layers did not answer: '+survey.missing.join(', ')+'.',true);
    else if(wanted&&!survey)say('No Estonian survey here. Loaded OpenStreetMap only.');
  }catch(e){
    if(id!==revision)return;
    job.abort();$('loading').hidden=true;$('useArea').disabled=false;
    $('areaStatus').textContent=(e.name==='TimeoutError'?'OpenStreetMap did not answer in time.':e.message)+' Try again.';
  }
};
async function openFile(file){
  if(!file)return;
  const id=++revision;
  try{
    if(!/\.fieldwork$/i.test(file.name))throw Error('Only .fieldwork sessions can be opened here.');
    if(file.size>96000000)throw Error('Maximum session size is 96 MB.');
    const s=JSON.parse(await file.text());
    if(s.version!==2)throw Error('Use an OSM session. Earlier image-only sessions have no world coordinates.');
    if(id!==revision)return;
    // Open sessions as saved. Adding survey data here would change the course.
    install(s.area,s.extract,s.course,s.survey??null,s.useSurvey??(!!s.survey||useSurvey),s.season??'auto',s.weather);
    if(s.image)say('Session opened without its image. Navigation images are no longer supported.');
  }catch(e){say(e.message,true)}
}
$('openSession').onclick=()=>$('file').click();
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
  ctx.drawImage(scene.map,0,0);if(markers){
    drawCourse(ctx,state);
    // Mark problems on screen only. Saved and exported maps stay clean.
    for(const {index,level} of issues)if(level!=='note'){
      const p=state.course[index],r=11/k;
      ctx.beginPath();ctx.arc(p.x,p.y,r,0,2*Math.PI);ctx.fillStyle=level==='fail'?'#c8321a':'#e08a00';ctx.fill();
      ctx.lineWidth=2/k;ctx.strokeStyle='white';ctx.stroke();
      ctx.fillStyle='white';ctx.font='bold '+16/k+'px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('!',p.x,p.y+1/k);
    }
  }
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
  }else drag={index,x:e.clientX,y:e.clientY};
};
view.onpointermove=e=>{
  if(!drag)return;
  if(drag.index===undefined){ox=e.clientX-drag.x;oy=e.clientY-drag.y}
  else{
    if(!drag.moved){
      if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<3)return;
      snapshot();drag.moved=true;
    }
    const p=pos(e);
    state.course[drag.index]={x:clamp(p.x,0,size-.01),y:clamp(p.y,0,size-.01)};
  }
  draw();
};
view.onlostpointercapture=()=>{drag=null;update()};
$('pan').onclick=()=>setMode('pan');
$('fit').onclick=fit;$('minus').onclick=()=>zoom(.8);$('plus').onclick=()=>zoom(1.25);
$('markers').onclick=()=>{markers=!markers;update()};
$('season').onchange=$('weather').onchange=hideGame;
$('undo').onclick=()=>{if(history.length){hideGame();state.course=history.pop();update()}};
$('course').onclick=()=>{snapshot();state.course=[];setMode('course')};
$('suggest').onclick=()=>{snapshot();state.course=scene.suggest();setMode('pan')};
function create(){
  const world=scene.world(state.course);
  if(!survey)world.flatByChoice=true;
  if($('season').value!=='auto')world.season=$('season').value;
  world.weather=$('weather').value;
  const sheet=canvas(size,size),c=sheet.getContext('2d');
  c.drawImage(scene.map,0,0);drawCourse(c,state);
  c.fillStyle='#fffe';c.fillRect(0,size-24,size,24);
  c.font='15px sans-serif';c.fillStyle='#123a32';c.fillText(scene.legend+' · '+world.credits,8,size-7,size-16);
  return {image:sheet.toDataURL().split(',')[1],data:JSON.stringify(world)};
}
function session(){
  return {version:2,area,extract,survey,useSurvey,course:state.course,season:$('season').value,weather:$('weather').value};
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
    const found=checkRoute(),failed=found.filter(i=>i.level==='fail'),fix=found.filter(i=>i.level==='fix');
    if(failed.length)return say('Fix the route before saving. '+failed[0].text,true);
    $('saveCheck').hidden=!fix.length;
    $('saveCheck').textContent=fix.map(i=>i.text).join(' ')+' Players can still punch from the outside, but may not see the flag.';
    $('confirmSave').textContent=fix.length?'Save anyway':'Save map';
    $('mapName').value=updating?.name??(extract===sample?'Nõmme':state.name);
    $('saveTitle').textContent=updating?'Save the new version':'Save to My maps';
    $('saveText').textContent=updating?'It appears in the map browser on this device, where you can try it. Then choose Replace published map. The link and all times stay.':
      'This playable course will appear in the map browser on this device. Export a Fieldwork session to keep an editable copy.';
    $('saveSeason').textContent='Season in 3D: '+$('season').selectedOptions[0].textContent.toLowerCase()+', '+$('weather').value+'.';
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
      await saveMap({...map,...updating&&{replaces:updating.id}});
      sessionStorage.removeItem(updateKey());
      count('map');
      location.href='../?map='+map.id;
    }catch(error){$('saveError').textContent=error.message}
    finally{$('confirmSave').disabled=false}
  };
}
$('play').onclick=()=>frame.hidden?generate('play'):hideGame();
$('export').onclick=()=>$('exportMenu').hidden=!$('exportMenu').hidden;
for(const id of ['browser','unity','session'])$(id).onclick=()=>generate(id);
addEventListener('message',e=>{if(e.source===frame.contentWindow&&e.data?.type==='course-exit')hideGame()});
document.addEventListener('click',e=>{if(!e.target.closest('#export,#exportMenu'))$('exportMenu').hidden=true});

showVersion($('version'));
count('studio');
new ResizeObserver(fit).observe($('board'));
install(demo,sample,undefined,nommeSurvey);
// Update map on the map browser leaves the course here and opens its area again.
const asked=new URLSearchParams(location.search).get('update');
if(asked){
  const update=JSON.parse(sessionStorage.getItem(updateKey())||'null');
  if(update?.id!==asked)say('Choose Update map in the map browser again.',true);
  else{
    $('changeArea').click();
    $('lat').value=update.area.lat;$('lon').value=update.area.lon;$('area').value=update.area.metres;$('regional').checked=true;
    wantedUpdate=update;$('useArea').click();
  }
}
