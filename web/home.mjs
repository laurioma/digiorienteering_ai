import {createClient} from '@supabase/supabase-js';
import {gunzipSync,strFromU8} from 'fflate';
import {demo,osmLayer} from './osm.mjs';
import {surveyLayer} from './survey.mjs';
import {hostedSurvey} from './keskus.mjs';
import {compose,size} from './layers.mjs';
import {drawCourse} from './course.mjs';
import sample from './nomme.json';
import {record,listMaps,removeMap,unpack} from './library.mjs';

const $=id=>document.getElementById(id);
const db=SERVICE_URL&&PUBLIC_KEY?createClient(SERVICE_URL,PUBLIC_KEY,{auth:{flowType:'pkce',storageKey:'orienteering-'+location.pathname}}):null;
const pendingKey='finish:'+location.pathname;
const base=location.origin+location.pathname;
const url=id=>base+'?map='+encodeURIComponent(id);
const time=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
let maps=[],selected,frame,user,attempt;
function error(e){$('notice').textContent=e.message||String(e)}
async function rpc(name,args={}){
  const {data,error}=await db.rpc(name,args);
  if(error)throw error;
  return data;
}
async function starter(){
  const osm=osmLayer(demo,sample);
  const survey=JSON.parse(strFromU8(gunzipSync(Uint8Array.from(atob(NOMME_SURVEY),c=>c.charCodeAt(0)))));
  const scene=compose(demo,[osm,surveyLayer(demo,survey,osm)]);
  const course=scene.suggest(),world=scene.world(course),c=scene.map.getContext('2d');
  drawCourse(c,{course,box:{x:0,y:0,w:size,h:size},rocks:[]});
  c.fillStyle='#fffe';c.fillRect(0,size-24,size,24);
  c.fillStyle='#123a32';c.font='15px sans-serif';c.fillText(world.credits,8,size-7,size-16);
  return record('nomme-v1','Nõmme',scene.map.toDataURL().split(',')[1],world);
}
function stats(m){return m.distance+' m · '+m.controls+' controls + finish'}
function label(m){return m.created?'On this device':m.id==='nomme-v1'?'Estonia · Featured':'Community'}
function element(tag,value){
  const e=document.createElement(tag);e.textContent=value;return e;
}
function render(id){
  const visible=maps.filter(m=>m.name.toLowerCase().includes($('search').value.trim().toLowerCase())
    &&[true,!!m.created,!m.created][$('filter').selectedIndex]);
  selected=visible.find(m=>m.id===id)||visible[0];
  $('list').replaceChildren();
  $('details').hidden=!selected;
  if(!selected){
    $('list').textContent='No matching maps. Try another search or save a course in Fieldwork.';
    return;
  }
  for(const m of visible){
    const card=element('button',''),img=new Image(),info=element('span','');
    card.className='card';card.setAttribute('aria-pressed',String(m===selected));
    img.alt='';img.src='data:image/jpeg;base64,'+m.thumb;
    info.append(element('small',label(m)),element('strong',m.name),element('span',stats(m)));
    info.lastChild.className='stats';card.append(img,info);
    card.onclick=()=>render(m.id);$('list').append(card);
  }
  const m=selected;
  history.replaceState(null,'',url(m.id));
  $('name').textContent=m.name;$('source').textContent=label(m);$('stats').textContent=stats(m);
  $('cover').src='data:image/jpeg;base64,'+m.thumb;
  $('actions').hidden=!m.created;
  $('publish').hidden=!db;
  showResult();
  leaderboard(m).catch(error);
}
async function leaderboard(m){
  $('board').replaceChildren();
  $('message').textContent=m.created?'Private course. Publish to enable shared scores.':!db?'Online scores are currently unavailable.':'Loading times…';
  if(m.created||!db)return;
  const rows=await rpc('course_scores',{course:m.id});
  if(m!==selected)return;
  $('message').textContent=rows.length?'Fastest 50 runners':'No times yet. Be the first to finish.';
  $('board').replaceChildren(...rows.map((r,i)=>{
    const row=element('div',i+1+'.');
    row.append(element('span',r.runner),element('time',time(r.elapsed)));return row;
  }));
}
function showResult(){
  const a=attempt;
  $('result').hidden=!a||a.id!==selected.id;
  if($('result').hidden)return;
  $('finish').textContent='Your time · '+time(a.elapsed);
  $('hint').textContent=a.saved?'Personal best · '+time(a.saved):selected.created?'Publish this map to share your time.':
    !db?'Guest run · Online scores unavailable.':user?'Only your fastest time counts.':'Use a nickname. Your Google name and email stay private.';
  $('submit').hidden=!!a.saved||!!selected.created||!db;
  $('submit').textContent=user?'Save my time':'Save my time with Google';
}
async function signIn(){
  const settings=await fetch(SERVICE_URL+'/auth/v1/settings',{headers:{apikey:PUBLIC_KEY}});
  if(!settings.ok||!(await settings.json()).external?.google){
    const message='Google sign-in is not enabled yet. You can still run as a guest.';
    if(!$('result').hidden)$('hint').textContent=message;
    throw Error(message);
  }
  const {error}=await db.auth.signInWithOAuth({provider:'google',options:{redirectTo:base}});
  if(error)throw error;
}
async function submit(){
  const a=attempt;
  if(!a||selected.id!==a.id||selected.created||a.saved)return;
  if(!user){sessionStorage.setItem(pendingKey,JSON.stringify({...a,when:Date.now()}));return signIn()}
  const key='runner:'+user.id;
  const nickname=localStorage.getItem(key)||prompt('Choose your public nickname (1–24 characters)')?.trim();
  if(!nickname)return;
  if(nickname.length>24)throw Error('Nickname must be at most 24 characters.');
  a.saved=await rpc('save_time',{course:a.id,milliseconds:a.elapsed,nickname});
  localStorage.setItem(key,nickname);sessionStorage.removeItem(pendingKey);
  if(selected?.id===a.id){showResult();await leaderboard(selected)}
}
$('submit').onclick=async()=>{
  $('submit').disabled=true;
  try{await submit()}catch(e){error(e)}finally{$('submit').disabled=false}
};
$('login').onclick=async()=>{
  try{
    if(user){const {error}=await db.auth.signOut({scope:'local'});if(error)throw error;location.reload()}
    else await signIn();
  }catch(e){error(e)}
};
$('publish').onclick=async()=>{
  const m=selected;
  if(!user){sessionStorage.setItem('publish:'+base,m.id);return signIn().catch(error)}
  if(!confirm('Make this course, location and map image public? Only publish content you have permission to share.'))return;
  $('publish').disabled=true;
  try{
    await rpc('publish_course',{course:m.id,title:m.name,metres:m.distance,flags:m.controls,preview:m.thumb,content:btoa(m.payload)});
    delete m.created;
    await removeMap(m.id);
    $('filter').selectedIndex=0;render(m.id);
  }catch(e){error(e)}finally{$('publish').disabled=false}
};
$('remove').onclick=async()=>{
  if(!confirm('Remove this saved course from this browser?'))return;
  const m=selected;
  try{await removeMap(m.id);maps=maps.filter(v=>v!==m);render()}catch(e){error(e)}
};
$('search').oninput=$('filter').onchange=()=>render(selected?.id);
$('cover').onclick=()=>{
  const img=$('cover'),full=img.style.height==='auto';
  img.style.height=full?'':'auto';img.style.cursor=full?'zoom-in':'zoom-out';
};
function closeGame(){
  frame?.remove();frame=null;$('game').hidden=true;
}
$('back').onclick=closeGame;
$('run').onclick=async()=>{
  const m=selected;
  $('run').disabled=true;
  try{
    const payload=m.payload||atob(await rpc('course_data',{course:m.id}));
    if(selected!==m)return;
    const {image,world}=unpack(payload);
    // Older hosted saves only stored OSM. Repair the playable copy, keeping the
    // original artwork, control coordinates and stored snapshot intact.
    if(!world.elevation&&!world.flatByChoice&&world.centre){
      const pack=await hostedSurvey(world.centre);
      if(selected!==m)return;
      if(pack){
        world.elevation={cols:501,rows:501,values:pack.cm.map(v=>v/100)};
        world.credits+=' · Maa- ja Ruumiamet · DTM, Geo3D';
        if(pack.trees.length)world.trees=pack.trees.map(([x,z,height,crown,conifer,year])=>({x,z,height,crown,conifer:!!conifer,year}));
      }
    }
    if(!/^[a-zA-Z0-9+/]+=*$/.test(image))throw Error('Invalid map image');
    frame=document.createElement('iframe');frame.title=m.name;
    frame.setAttribute('sandbox','allow-scripts allow-pointer-lock');
    frame.srcdoc=GAME_TEMPLATE.replace('__PNG__',()=>image).replace('__WORLD__',()=>JSON.stringify(world).replaceAll('<','\\u003c'));
    $('game').append(frame);$('game').hidden=false;
  }catch(e){error(e)}finally{$('run').disabled=false}
};
window.addEventListener('message',e=>{
  if(!frame||e.source!==frame.contentWindow||e.data?.type!=='course-finished')return;
  const {elapsed}=e.data;
  if(!Number.isSafeInteger(elapsed)||elapsed<1)return;
  attempt={id:selected.id,elapsed};closeGame();showResult();
  $('result').scrollIntoView({block:'center'});
  if(db&&user&&!selected.created&&localStorage.getItem('runner:'+user.id))$('submit').click();
});
async function init(){
  const requested=new URL(location.href).searchParams.get('map');
  maps=[await starter()];
  try{maps.unshift(...(await listMaps()).sort((a,b)=>b.created-a.created))}catch(e){error(e)}
  if(db){
    try{
      const session=await db.auth.getSession();
      user=session.data.session?.user;
      $('login').hidden=false;
      if(user)$('login').textContent='Sign out';
      const remote=await rpc('course_list');
      maps.push(...remote.filter(m=>!maps.some(l=>l.id===m.id)));
    }catch(e){error(e)}
  }
  attempt=JSON.parse(sessionStorage.getItem(pendingKey)||'null');
  sessionStorage.removeItem(pendingKey);
  if(attempt&&Date.now()-attempt.when>3600000)attempt=null;
  const publish=sessionStorage.getItem('publish:'+base);
  sessionStorage.removeItem('publish:'+base);
  render(requested||publish||attempt?.id);
  if(user&&attempt&&selected.id===attempt.id)await submit();
  if(user&&publish&&selected.id===publish&&selected.created)$('publish').click();
}
init().catch(error);
