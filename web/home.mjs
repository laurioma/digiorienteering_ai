import {createClient} from '@supabase/supabase-js';
import {hostedSurvey} from './keskus.mjs';
import {listMaps,saveMap,removeMap,unpack} from './library.mjs';
import {trackPath} from './track.mjs';

const $=id=>document.getElementById(id);
const db=SERVICE_URL&&PUBLIC_KEY?createClient(SERVICE_URL,PUBLIC_KEY,{auth:{flowType:'pkce',storageKey:'orienteering-'+location.pathname}}):null;
const pendingKey='finish:'+location.pathname;
const base=location.origin+location.pathname;
const url=id=>base+'?map='+encodeURIComponent(id);
const time=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
let maps=[],selected,frame,user,attempt,running,starting,runningMap,resultMap;
// touched: the player chose something, so late online results must not move the selection.
// managed: the database has the owner functions from deploy/courses-owner.sql.
// waiting: the online list may still arrive. Unlike loading, it also ends on failure.
let touched=false,loading=!!db,waiting=!!db,managed=false;
function error(e){$('notice').textContent=e.message||String(e)}
async function rpc(name,args={}){
  const {data,error}=await db.rpc(name,args);
  if(error)throw error;
  return data;
}
async function coursePayload(m){
  if(m.payload)return m.payload;
  const content=await rpc('course_data',{course:m.id});
  if(!content)throw Error('This course is no longer available.');
  return atob(content);
}
function stats(m){return m.distance+' m · '+m.controls+' controls + finish'}
function label(m){return m.created?'On this device':'Community'}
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
    $('list').textContent=maps.length?'No matching maps. Try another search or filter.':waiting?'Loading courses…':'No courses yet. Make one in Fieldwork.';
    return;
  }
  for(const m of visible){
    const card=element('button',''),img=new Image(),info=element('span','');
    card.className='card';card.setAttribute('aria-pressed',String(m===selected));
    img.alt='';img.src='data:image/jpeg;base64,'+m.thumb;
    info.append(element('small',label(m)),element('strong',m.name),element('span',stats(m)));
    info.lastChild.className='stats';card.append(img,info);
    card.onclick=()=>{touched=true;render(m.id)};$('list').append(card);
  }
  const m=selected;
  if(!loading||touched)history.replaceState(null,'',url(m.id));
  $('name').textContent=m.name;$('source').textContent=label(m);$('stats').textContent=stats(m);
  $('cover').src='data:image/jpeg;base64,'+m.thumb;
  $('run').disabled=starting?.id===m.id;
  showActions();
  showResult();
  leaderboard(m).catch(error);
}
function showActions(){
  const m=selected,owned=managed&&!!m?.mine;
  $('actions').hidden=!m?.created&&!owned;
  $('publish').hidden=!db||!m?.created;
  $('remove').hidden=!m?.created;
  $('unpublish').hidden=!owned;
}
// Keep this course selected even if the filters no longer match it.
function reveal(id){
  render(id);
  if(!id||selected?.id===id)return;
  $('search').value='';$('filter').selectedIndex=0;render(id);
}
// Times saved before the database recorded this have no label.
const daylight=night=>night===true?'☾ Night':night===false?'☀ Day':'';
async function leaderboard(m){
  $('board').replaceChildren();
  $('message').textContent=m.created?'Private course. Publish to enable shared scores.':!db?'Online scores are currently unavailable.':'Loading times…';
  if(m.created||!db)return;
  const rows=await rpc('course_scores',{course:m.id});
  if(m!==selected)return;
  $('message').textContent=rows.length?'Fastest 50 runners':'No times yet. Be the first to finish.';
  $('board').replaceChildren(...rows.map((r,i)=>{
    const row=element('div',i+1+'.');
    row.append(element('span',r.runner),element('small',daylight(r.night)),element('time',time(r.elapsed)));return row;
  }));
}
function showResult(){
  const a=attempt;
  $('result').hidden=!a||a.id!==selected.id;
  $('result-map').hidden=$('result').hidden||resultMap?.id!==a?.id;
  if($('result').hidden)return;
  if(!$('result-map').hidden){
    $('result-sheet').src='data:image/png;base64,'+resultMap.image;
    $('result-track').setAttribute('viewBox','0 0 '+resultMap.width+' '+resultMap.height);
    for(const path of $('result-track').querySelectorAll('path'))path.setAttribute('d',trackPath(resultMap.track,resultMap.height));
  }
  $('finish').textContent=['Your time',time(a.elapsed),daylight(a.night)].filter(Boolean).join(' · ');
  $('hint').textContent=a.saved?'Personal best · '+time(a.saved):selected.created?'Publish this map to share your time.':
    !db?'Guest run · Online scores unavailable.':user?'Only your fastest time counts.':'Use a nickname. Your Google name and email stay private.';
  $('submit').hidden=!!a.saved||!!selected.created||!db;
  $('submit').textContent=user?'Save my time':'Save my time with Google';
}
async function signIn(){
  const settings=await fetch(SERVICE_URL+'/auth/v1/settings',{headers:{apikey:PUBLIC_KEY},signal:AbortSignal.timeout(10000)});
  if(!settings.ok||!(await settings.json()).external?.google){
    const message='Google sign-in is not enabled yet. You can still run as a guest.';
    if(!$('result').hidden)$('hint').textContent=message;
    throw Error(message);
  }
  const {error}=await db.auth.signInWithOAuth({provider:'google',options:{redirectTo:base}});
  if(error)throw error;
}
function askNickname(current=''){
  const nickname=prompt('Choose your public nickname (1–24 characters)',current)?.trim();
  if(nickname?.length>24)throw Error('Nickname must be at most 24 characters.');
  return nickname;
}
function forgetPending(id){
  if(JSON.parse(sessionStorage.getItem(pendingKey)||'null')?.id===id)sessionStorage.removeItem(pendingKey);
}
async function saveTime({id,elapsed,night},nickname){
  const run={course:id,milliseconds:elapsed,nickname};
  try{return await rpc('save_time',{...run,night:night??null})}
  // Without courses-owner.sql the database cannot store day or night.
  catch(e){if(e.code!=='PGRST202')throw e;return rpc('save_time',run)}
}
async function submit(){
  const a=attempt;
  if(!a||selected.id!==a.id||selected.created||a.saved)return;
  if(!user){sessionStorage.setItem(pendingKey,JSON.stringify({...a,when:Date.now()}));return signIn()}
  const key='runner:'+user.id;
  const nickname=localStorage.getItem(key)||askNickname();
  if(!nickname)return forgetPending(a.id);
  a.saved=await saveTime(a,nickname);
  localStorage.setItem(key,nickname);forgetPending(a.id);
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
$('rename').onclick=async()=>{
  const key='runner:'+user.id;
  try{
    const nickname=askNickname(localStorage.getItem(key)||'');
    if(!nickname)return;
    await rpc('rename_runner',{nickname});
    localStorage.setItem(key,nickname);
    if(selected)await leaderboard(selected);
  }catch(e){error(e)}
};
$('publish').onclick=async()=>{
  const m=selected;
  touched=true;
  if(!user){sessionStorage.setItem('publish:'+base,m.id);return signIn().catch(error)}
  if(!confirm('Make this course, location and map image public? Only publish content you have permission to share.'))return;
  $('publish').disabled=true;
  try{
    await rpc('publish_course',{course:m.id,title:m.name,metres:m.distance,flags:m.controls,preview:m.thumb,content:btoa(m.payload)});
    delete m.created;m.mine=true;
    await removeMap(m.id);
    reveal(selected?.id);
  }catch(e){error(e)}finally{$('publish').disabled=false}
};
$('unpublish').onclick=async()=>{
  const m=selected;
  if(!confirm('Stop sharing this course? Its leaderboard will be permanently deleted. A private copy stays on this device.'))return;
  $('unpublish').disabled=true;
  try{
    // Keep a copy first. Until removal succeeds, the public entry takes precedence in the list.
    const payload=await coursePayload(m);
    const {id,name,distance,controls,thumb}=m;
    await saveMap({id,name,distance,controls,thumb,payload});
    await rpc('unpublish_course',{course:id});
    Object.assign(m,{payload,created:Date.now(),mine:false});
    if(attempt?.id===id)attempt=null;
    reveal(selected?.id);
  }catch(e){error(e)}finally{$('unpublish').disabled=false}
};
$('remove').onclick=async()=>{
  if(!confirm('Remove this saved course from this browser?'))return;
  const m=selected;
  touched=true;
  try{await removeMap(m.id);maps=maps.filter(v=>v!==m);render()}catch(e){error(e)}
};
$('search').oninput=$('filter').onchange=()=>{touched=true;render(selected?.id)};
$('cover').onclick=()=>{
  const img=$('cover'),full=img.style.height==='auto';
  img.style.height=full?'':'auto';img.style.cursor=full?'zoom-in':'zoom-out';
};
// Browsers allow full screen only during a tap, so ask before the course downloads.
const phone=matchMedia('(pointer: coarse)').matches,page=document.documentElement;
function enterFull(){
  if(phone&&document.fullscreenEnabled)page.requestFullscreen({navigationUI:'hide'}).catch(()=>{});
}
function leaveFull(){
  if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
}
// Phones have an Exit button inside the game, so the bar only appears when it is needed.
function updateBar(){
  $('full').hidden=!phone||!document.fullscreenEnabled||!!document.fullscreenElement;
  $('bar').hidden=$('back').hidden&&$('full').hidden;
}
document.onfullscreenchange=updateBar;
updateBar();
$('full').onclick=enterFull;
// iPhones have no full screen for web pages, only for sites on the home screen.
$('homescreen').hidden=!phone||document.fullscreenEnabled||matchMedia('(display-mode: standalone)').matches||!!navigator.standalone;
function closeGame(){
  frame?.remove();frame=null;$('game').hidden=true;$('back').hidden=false;updateBar();leaveFull();
}
$('back').onclick=closeGame;
$('run').onclick=async()=>{
  enterFull();
  const m=selected,start={id:m.id};
  // Compare IDs: the online list can replace the selected object for the same course.
  const stale=()=>starting!==start||selected?.id!==m.id;
  touched=true;
  starting=start;$('run').disabled=true;
  try{
    const payload=await coursePayload(m);
    if(stale())return;
    const {image,world}=unpack(payload);
    // Older hosted saves only stored OSM. Repair the playable copy, keeping the
    // original artwork, control coordinates and stored snapshot intact.
    if(!world.elevation&&!world.flatByChoice&&world.centre){
      const pack=await hostedSurvey(world.centre);
      if(stale())return;
      if(pack){
        const n=Math.sqrt(pack.cm.length);
        world.elevation={cols:n,rows:n,values:pack.cm.map(v=>v/100)};
        world.credits+=' · Maa- ja Ruumiamet · DTM, Geo3D';
        if(pack.trees.length)world.trees=pack.trees.map(([x,z,height,crown,conifer,year])=>({x,z,height,crown,conifer:!!conifer,year}));
      }
    }
    if(!/^[a-zA-Z0-9+/]+=*$/.test(image))throw Error('Invalid map image');
    frame=document.createElement('iframe');frame.title=m.name;
    frame.setAttribute('sandbox','allow-scripts allow-pointer-lock');
    frame.srcdoc=GAME_TEMPLATE.replace('__PNG__',()=>image).replace('__WORLD__',()=>JSON.stringify(world).replaceAll('<','\\u003c'));
    running=m;runningMap={image,width:world.width,height:world.height};
    $('game').append(frame);$('game').hidden=false;
  }catch(e){error(e)}finally{
    if(starting===start){starting=null;$('run').disabled=false}
    if(!frame&&!starting)leaveFull();
  }
};
window.addEventListener('message',e=>{
  if(!frame||e.source!==frame.contentWindow)return;
  if(e.data?.type==='course-exit')return closeGame();
  if(e.data?.type==='course-ready'){$('back').hidden=phone;return updateBar()}
  if(e.data?.type!=='course-finished')return;
  const {elapsed,night}=e.data;
  if(!Number.isSafeInteger(elapsed)||elapsed<1)return;
  const track=e.data.track;
  resultMap=Array.isArray(track)&&track.length>0&&track.length<=8192&&
    track.every(p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&
      p.x>=0&&p.x<=runningMap.width&&p.z>=0&&p.z<=runningMap.height)?
    {...runningMap,id:running.id,track}:null;
  attempt={id:running.id,elapsed,night:typeof night==='boolean'?night:undefined};closeGame();reveal(running.id);
  $('result').scrollIntoView({block:'center'});
  if(db&&user&&!selected.created&&localStorage.getItem('runner:'+user.id))$('submit').click();
});
async function loadOwned(){
  try{
    const mine=await rpc('my_courses');
    for(const m of maps)m.mine||=!m.created&&mine.some(o=>o.id===m.id);
    managed=true;$('rename').hidden=false;showActions();
  }catch(e){if(e.code!=='PGRST202')throw e}
}
async function init(){
  const requested=new URL(location.href).searchParams.get('map');
  try{maps=(await listMaps()).sort((a,b)=>b.created-a.created)}catch(e){error(e)}
  const saved=sessionStorage.getItem(pendingKey);
  attempt=JSON.parse(saved||'null');
  if(attempt&&Date.now()-attempt.when>3600000){sessionStorage.removeItem(pendingKey);attempt=null}
  const publishKey='publish:'+base,publish=sessionStorage.getItem(publishKey);
  const returned=attempt,wanted=requested||publish||attempt?.id;
  render(wanted);
  if(!db)return;
  // Local courses stay usable while the online list loads, however long it takes.
  let shown='';
  const tell=text=>{if($('notice').textContent===shown)$('notice').textContent=shown=text};
  if(requested&&selected?.id!==requested)tell('Loading the shared course…');
  const slow=setTimeout(()=>tell('Online courses are not responding. Courses saved on this device still work.'),8000);
  let signInError;
  try{
    const session=await db.auth.getSession();
    signInError=session.error;
    user=session.data.session?.user;
    $('login').hidden=false;
    if(user)$('login').textContent='Sign out';
    const remote=await rpc('course_list');
    maps=maps.filter(l=>!remote.some(m=>m.id===l.id)).concat(remote);
    loading=false;tell('');
    if(signInError)error(signInError);
  }catch(e){error(e)}finally{clearTimeout(slow);waiting=false}
  if(touched)reveal(selected?.id);else render(wanted);
  if(loading)return;
  if(user)loadOwned().catch(error);
  // Without an answer about the session, or during a run, sign-in results wait for the next visit.
  if(signInError||frame)return;
  if(sessionStorage.getItem(publishKey)===publish)sessionStorage.removeItem(publishKey);
  // The player may have started another sign-in meanwhile. Only drop the finish loaded above.
  if(!user&&sessionStorage.getItem(pendingKey)===saved)sessionStorage.removeItem(pendingKey);
  if(user&&returned&&attempt===returned&&selected?.id===returned.id)await submit();
  if(user&&publish&&selected?.id===publish&&selected.created)$('publish').click();
}
init().catch(error);
