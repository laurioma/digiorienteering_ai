import {createClient} from '@supabase/supabase-js';
import {hostedSurvey} from './keskus.mjs';
import {listMaps,saveMap,removeMap,pack,unpack,updateKey} from './library.mjs';
import {trackPath,readTrack} from './track.mjs';
import {showReview} from './review.mjs';
import {showVersion} from './version.mjs';
import {count} from './usage.mjs';
import {clock,gap,extra,details,compare} from './splits.mjs';

const $=id=>document.getElementById(id);
const db=SERVICE_URL&&PUBLIC_KEY?createClient(SERVICE_URL,PUBLIC_KEY,{auth:{flowType:'pkce',storageKey:'orienteering-'+location.pathname}}):null;
const pendingKey='finish:'+location.pathname,nameKey='runner-name:'+location.pathname;
// Players without an account have an anonymous one. Only Google accounts can publish.
const member=()=>!!user&&!user.is_anonymous;
const base=location.origin+location.pathname;
const url=id=>base+'?map='+encodeURIComponent(id);
const time=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
let maps=[],selected,frame,user,attempt,running,starting,runningMap,runningVersion,resultMap;
// Runs with leg times and the leaderboard's fastest time, each for one course. Rows are null until loaded.
let runs,fastest;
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
// The published course that a map made with Update map will replace.
const replaced=m=>m.created&&m.replaces&&maps.find(v=>v.id===m.replaces&&!v.created);
function label(m){return replaced(m)?'New version · not published':m.created?'On this device':'Community'}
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
  $('publish').textContent=m&&replaced(m)?'Replace published map':'Publish map';
  $('update').hidden=!owned||!m.version;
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
const machine=device=>({phone:'📱 Phone',computer:'💻 Computer'})[device]||'';
// The chosen leaderboard: device and light, each empty for all.
let board='/';
const wantedDevice=()=>board.split('/')[0],wantedLight=()=>board.split('/')[1];
const fits=a=>(!wantedDevice()||a.device===wantedDevice())&&(!wantedLight()||a.night===(wantedLight()==='night'));
const asked=m=>({course:m.id,...wantedDevice()&&{on_device:wantedDevice()},...wantedLight()&&{at_night:wantedLight()==='night'}});
const conditions=(device,night)=>[device&&'on a '+device,night===true?'at night':night===false?'by day':''].filter(Boolean).join(' ');
$('device').onchange=$('light').onchange=()=>{
  board=$('device').value+'/'+$('light').value;
  if(selected){showResult();leaderboard(selected).catch(error)}
};
async function leaderboard(m,again){
  loadRuns(m,again).catch(error);
  $('board').replaceChildren();
  $('message').textContent=m.created?'Private course. Publish to enable shared scores.':!db?'Online scores are currently unavailable.':'Loading times…';
  $('device').hidden=$('light').hidden=!!m.created||!db;
  if(m.created||!db)return;
  const on=board;
  let rows;
  try{rows=await rpc('course_scores',asked(m))}catch(e){
    if(on==='/'||e.code!=='PGRST202')throw e;
    if(m===selected&&on===board)$('message').textContent='Separate times are not available yet.';
    return;
  }
  if(m!==selected||on!==board)return;
  fastest={id:m.id,board,elapsed:rows[0]?.elapsed};showSplits();
  $('message').textContent=rows.length?'Fastest 50 runners. Choose one to see the legs and the route.':['No times',conditions(wantedDevice(),wantedLight()?wantedLight()==='night':null),'yet. Be the first to finish.'].filter(Boolean).join(' ');
  $('board').replaceChildren(...rows.map((r,i)=>{
    const row=element('button',i+1+'.');
    row.onclick=()=>pick(r).catch(error);
    row.append(element('span',r.runner),element('small',[daylight(r.night),machine(r.device)].filter(Boolean).join(' · ')),element('time',time(r.elapsed)));return row;
  }));
}
// Anyone can analyse a run on the leaderboard, also without one of their own.
async function pick(r){
  const m=selected,on=board;
  if(!currentRun(m).loaded)await loadRuns(m,true,true);
  if(m!==selected||on!==board)return;
  const run=currentRun(m).rows.find(o=>['runner','elapsed','night','device'].every(key=>o[key]===r[key]));
  if(run)return analyse(run);
  $('message').textContent='The time of '+r.runner+' has no leg times for this course, so there is nothing to analyse.';
}
// Only fetched when there is a run to compare, or when someone picks one.
async function loadRuns(m,again,wanted){
  if(m.created||!db||!wanted&&!user&&attempt?.id!==m.id||!again&&runs?.id===m.id&&runs.board===board)return;
  const before=runs,next=runs={id:m.id,board,rows:before?.id===m.id&&before.board===board?before.rows:null};
  try{
    const rows=await rpc('course_splits',asked(m));
    if(runs!==next)return;
    next.rows=rows||[];
    if(selected?.id===m.id){showSplits();if($('review').open)refresh()}
  }catch(e){
    // Without courses-owner.sql there is nothing to compare with.
    if(e.code==='PGRST202')return;
    if(runs===next)runs=before;
    throw e;
  }
}
// The finished run, or the player's stored one.
function currentRun(m){
  const rows=runs?.id===m.id&&runs.board===board&&runs.rows,fresh=attempt?.id===m.id&&fits(attempt);
  return {rows:rows||[],loaded:!!rows,fresh,run:fresh?attempt:rows&&rows.find(r=>r.mine)};
}
const runTitle=(run,fresh,who)=>[who||(fresh?'Your run':'Your best run'),time(run.elapsed),daylight(run.night),machine(run.device)].filter(Boolean).join(' · ');
const sheetOf=({image,world})=>({image,width:world.width,height:world.height,route:[world.spawn,...world.controls]});
// The table opens at once. The map and route follow, because a stored run downloads both.
let refresh,viewing;
// Shared routes of the compared runners, loaded while the analysis is open.
const routes=new Map();
const hidden=runner=>'The route of '+runner+' is not public. It was saved before routes were shared.';
function rivalRoute(m,rival,course,done){
  if(rival.shared===false&&!rival.own)return {note:hidden(rival.runner)};
  if(!rival.shared&&!rival.own)return {};
  const key=JSON.stringify([m.id,rival.runner,rival.elapsed]);
  if(!routes.has(key)){
    routes.set(key,{});
    const failed={note:'The route of '+rival.runner+' could not be loaded.'};
    rpc('course_route',{course:m.id,runner:rival.runner,elapsed:rival.elapsed}).then(text=>{
      const points=text&&readTrack(text,course,rival.elapsed);
      return points?{points}:failed;
    }).catch(()=>failed).then(found=>{routes.set(key,found);done()});
  }
  return routes.get(key);
}
// picked: a run from the leaderboard. Without it, the player's own.
async function analyse(picked){
  const m=selected,own=currentRun(m),run=picked||own.run,fresh=!picked&&own.fresh,who=picked&&!picked.mine?picked.runner:'';
  // Everyone else is a rival of the picked runner, the player included.
  const field=picked&&own.rows.map(r=>({...r,mine:r===picked,own:r.mine}));
  const shown={run,who,title:runTitle(run,fresh,who)+' · '+m.name},view=viewing={};
  const open=()=>$('review').open&&viewing===view&&selected===m&&(picked||currentRun(m).run?.elapsed===run.elapsed);
  const show=more=>(refresh=()=>{
    const rows=field||currentRun(m).rows,{rival}=compare(run,rows);
    const other=rival&&more.course?rivalRoute(m,rival,more.course,()=>{if(open())refresh()}):{};
    showReview({...shown,runs:rows,...more,other:other.points,note:[more.note,other.note].filter(Boolean).join(' ')});
  })();
  routes.clear();
  show({note:'Loading the map…'});
  let course,points,note='';
  try{
    if(fresh&&resultMap?.id===m.id){course=resultMap;points=resultMap.track}
    else{
      const [sheet,track]=await Promise.all([coursePayload(m).then(unpack),fresh?run.track:
        rpc('course_route',{course:m.id,runner:run.runner,elapsed:run.elapsed}).catch(e=>{if(e.code!=='PGRST202')throw e})]);
      course=sheetOf(sheet);
      if(track)points=readTrack(track,course,run.elapsed);
    }
    if(!points)note=who&&run.shared===false?hidden(who):'The route of this run is not available.';
  }catch(e){note='The map or route could not be loaded. '+(e.message||e)}
  if(open())show({course,points,note});
}
$('analyse').onclick=()=>analyse().catch(error);
function showSplits(){
  const m=selected,{rows,loaded,fresh,run}=currentRun(m);
  $('splits').hidden=!run?.splits;
  if($('splits').hidden)return;
  const {rival,size,leads,rows:legs}=compare(run,rows);
  $('splits-title').textContent=fresh?'Your legs':runTitle(run);
  $('length').textContent=[run.distance!=null&&'Ran '+run.distance+' m',m.distance>0&&'straight lines '+m.distance+' m',
    run.distance!=null&&m.distance>0&&extra(run.distance,m.distance)].filter(Boolean).join(' · ');
  let text=loaded&&!rival?'No other leg times to compare with yet.':'';
  if(rival){
    const unknown=fastest?.id===m.id&&fastest.board===board&&fastest.elapsed<Math.min(run.elapsed,...rows.map(r=>r.elapsed));
    const who=[rival.runner,time(rival.elapsed),daylight(rival.night),machine(rival.device)].filter(Boolean).join(' · ');
    text=(unknown?'Compared with the fastest other run that has leg times: '+who+'. The leaderboard’s fastest time has none.':
      leads?'You lead. Compared with the next fastest: '+who+'.':'Compared with the winner: '+who+'.')
      +' Places are among the '+size+' runners with leg times.';
  }
  $('rival').textContent=text;
  $('legs').replaceChildren(...[null,...legs].map((l,i)=>{
    const row=element('tr','');
    const cells=l?[i===legs.length?'Finish':i,clock(l.leg),l.rank,gap(l.behind),clock(l.time),l.place+'/'+size]:['Control','Leg','Rank','Behind','Time','Place'];
    row.append(...cells.map((v,j)=>element(l&&j?'td':'th',v)).filter((c,j)=>rival||j===0||j===1||j===4));
    row.firstChild.scope=l?'row':'col';
    if(l&&rival&&l.rank===1)row.className='best';
    if(l&&rival&&l.behind)row.children[3].className=l.behind<0?'ahead':'behind';
    return row;
  }));
}
function showResult(){
  showSplits();
  const a=attempt;
  $('result').hidden=!a||a.id!==selected.id;
  $('result-map').hidden=$('result').hidden||resultMap?.id!==a?.id;
  if($('result').hidden)return;
  if(!$('result-map').hidden){
    $('result-sheet').src='data:image/png;base64,'+resultMap.image;
    $('result-track').setAttribute('viewBox','0 0 '+resultMap.width+' '+resultMap.height);
    for(const path of $('result-track').querySelectorAll('path'))path.setAttribute('d',trackPath(resultMap.track,resultMap.height));
  }
  $('finish').textContent=['Your time',time(a.elapsed),daylight(a.night),machine(a.device)].filter(Boolean).join(' · ');
  const stores=a.splits||a.track?' Saving also stores your leg times, distance and route. Others can see them.':'';
  $('hint').textContent=a.saved?['Personal best',a.device&&conditions(a.device,a.night),'· '].filter(Boolean).join(' ')+time(a.saved)+' · Saved as '+a.runner+(a.stored?' with your leg times and route.':'.'):selected.created?'Publish this map to share your time.':
    !db?'Guest run · Online scores unavailable.':'Only your fastest time counts.'+stores;
  $('submit').hidden=!!a.saved||!!selected.created||!db;
  $('submit').textContent=$('submit').disabled?'Saving…':'Save my time';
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
  const nickname=prompt('Your public name (1–24 characters)',current)?.trim();
  if(nickname?.length>24)throw Error('The name must be at most 24 characters.');
  return nickname;
}
function forgetPending(id){
  if(JSON.parse(sessionStorage.getItem(pendingKey)||'null')?.id===id)sessionStorage.removeItem(pendingKey);
}
// A full or blocked storage must not stop the sign-in. The route is the largest part.
function keepPending(a){
  const run={...a,when:Date.now()},{track,...light}=run,{splits,distance,...bare}=light;
  try{sessionStorage.removeItem(pendingKey)}catch{}
  for(const v of [run,light,bare])try{return sessionStorage.setItem(pendingKey,JSON.stringify(v))}catch{}
}
async function saveTime(a,nickname){
  // The version tells which forest was run. The course may have been replaced meanwhile.
  const {id,elapsed,night,splits,distance,track,version}=a,run={course:id,milliseconds:elapsed,nickname,...version&&{version}};
  // Databases without the current courses-owner.sql cannot store the leg times, or day and night.
  const calls=[{...run,night:night??null},run],more=!!splits||distance!=null||!!track;
  // Devices, day and night keep separate bests. share says that the page told the player who sees the route.
  if(more){
    const full={...calls[0],splits,distance,track};
    calls.unshift({...full,share:true,...a.device&&{device:a.device}},full);
  }
  for(const [i,args] of calls.entries())try{
    a.saved=await rpc('save_time',args);
    a.stored=more&&i<2&&!!splits&&!!track&&a.saved===elapsed;
    return;
  }catch(e){if(e.code!=='PGRST202'||args===run)throw e}
}
// A nickname used on another device comes from the player's saved times.
async function knownNickname(){
  try{return await rpc('my_nickname')}
  catch(e){if(e.code!=='PGRST202')throw e}
}
function rememberName(nickname){
  localStorage.setItem('runner:'+user.id,nickname);localStorage.setItem(nameKey,nickname);
}
// An anonymous account belongs to this browser, so nobody else can change its times.
async function startGuest(a){
  const {data,error:failure}=await db.auth.signInAnonymously();
  if(!failure){user=data.user;loadOwned().catch(error);return true}
  if(failure.code!=='anonymous_provider_disabled')throw failure;
  // The project does not allow them. The finish waits for Google instead.
  keepPending(a);await signIn();
}
function askName(a){
  $('offer-time').textContent=[time(a.elapsed),daylight(a.night),selected.name].filter(Boolean).join(' · ');
  $('offer').showModal();
}
async function submit(){
  const a=attempt;
  if(!a||selected.id!==a.id||selected.created||a.saved)return;
  const nickname=user&&(localStorage.getItem('runner:'+user.id)||await knownNickname())||localStorage.getItem(nameKey);
  if(!nickname)return askName(a);
  if(!user&&!await startGuest(a))return;
  await saveTime(a,nickname);
  a.runner=nickname;rememberName(nickname);forgetPending(a.id);
  if(selected?.id===a.id){showResult();await leaderboard(selected,true)}
}
$('submit').onclick=async()=>{
  $('submit').disabled=true;
  if(attempt&&selected?.id===attempt.id)showResult();
  let failure;
  try{await submit()}catch(e){failure=e;error(e)}
  $('submit').disabled=false;
  if(!attempt||selected?.id!==attempt.id)return;
  showResult();
  if(failure)$('hint').textContent='Your time is not saved yet. '+(failure.message||failure);
};
// Save a finished run at once when the name is known. Others are asked once per visit.
// The button in the result stays either way.
let nameAsked=false;
function settleRun(){
  const a=attempt;
  if(!db||loading||!a||a.saved||selected?.id!==a.id||selected.created)return;
  if(!user&&!localStorage.getItem(nameKey)){
    if(nameAsked)return;
    nameAsked=true;
  }
  $('submit').click();
}
$('offer-no').onclick=()=>{$('offer').close();if(attempt)forgetPending(attempt.id)};
$('offer-form').onsubmit=e=>{
  e.preventDefault();
  const nickname=$('offer-name').value.trim();
  if(!nickname)return;
  localStorage.setItem(nameKey,nickname);
  $('offer').close();$('submit').click();
};
$('login').onclick=async()=>{
  try{
    if(member()){const {error}=await db.auth.signOut({scope:'local'});if(error)throw error;location.reload()}
    else await signIn();
  }catch(e){error(e)}
};
$('rename').onclick=async()=>{
  const key='runner:'+user.id;
  try{
    const nickname=askNickname(localStorage.getItem(key)||'');
    if(!nickname)return;
    await rpc('rename_runner',{nickname});
    rememberName(nickname);
    if(selected)await leaderboard(selected,true);
  }catch(e){error(e)}
};
$('publish').onclick=async()=>{
  const m=selected;
  touched=true;
  if(!member()){sessionStorage.setItem('publish:'+base,m.id);return signIn().catch(error)}
  if(replaced(m))return replace(m);
  if(!confirm('Make this course, location and map image public? Only publish content you have permission to share.'))return;
  $('publish').disabled=true;
  try{
    await rpc('publish_course',{course:m.id,title:m.name,metres:m.distance,flags:m.controls,preview:m.thumb,content:btoa(m.payload)});
    delete m.created;m.mine=true;
    await removeMap(m.id);
    reveal(selected?.id);
  }catch(e){error(e)}finally{$('publish').disabled=false}
};
// The course keeps its ID, so its link, place and times stay.
async function replace(m){
  const old=replaced(m);
  if(!confirm('Replace the published map '+old.name+' with this one? Its link and all times stay.'))return;
  $('publish').disabled=true;
  try{
    const next=unpack(m.payload),{world}=unpack(await coursePayload(old)),route=w=>[w.spawn,...w.controls];
    // Leg times and routes only fit while start and controls are where they were.
    const moved=route(world).length!==route(next.world).length||
      route(world).some((p,i)=>Math.hypot(p.x-route(next.world)[i].x,p.z-route(next.world)[i].z)>.5);
    const {name,distance,controls,thumb}=m,version=next.world.version=old.version+1;
    await rpc('replace_course',{course:old.id,title:name,metres:distance,flags:controls,preview:thumb,content:btoa(pack(next)),version,moved});
    Object.assign(old,{name,distance,controls,thumb,version,season:null,weather:null});
    maps=maps.filter(v=>v!==m);
    if([m.id,old.id].includes(attempt?.id))attempt=null;
    runs=null;reveal(old.id);
    await removeMap(m.id);
  }catch(e){error(e)}finally{$('publish').disabled=false}
}
$('update').onclick=async()=>{
  const m=selected;
  $('update').disabled=true;
  try{
    const {world}=unpack(await coursePayload(m));
    sessionStorage.setItem(updateKey(),JSON.stringify({id:m.id,name:m.name,area:world.centre,course:[world.spawn,...world.controls],
      season:m.season||world.season,weather:m.weather||world.weather}));
    location.href='studio/?update='+encodeURIComponent(m.id);
  }catch(e){error(e)}finally{$('update').disabled=false}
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
    runs=null;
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
  if(!phone||!document.fullscreenEnabled)return;
  // Android turns phones sideways until full screen ends. Elsewhere the game asks for it.
  page.requestFullscreen({navigationUI:'hide'}).then(()=>{
    if(Math.min(screen.width,screen.height)<600)return screen.orientation?.lock?.('landscape');
  }).catch(()=>{});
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
// Choices made in the game, whose sandboxed frame cannot store them.
const gameOptions={aligned:['0','1'],sound:['0','1']};
const keptOption=name=>gameOptions[name].find(v=>v===localStorage.getItem(name));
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
    // An administrator can change the season and weather of a published course.
    if(m.season)world.season=m.season;
    if(m.weather)world.weather=m.weather;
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
    frame.srcdoc=GAME_TEMPLATE.replace('<body>','<body'+Object.keys(gameOptions).map(name=>keptOption(name)?' data-'+name+'="'+keptOption(name)+'"':'').join('')+'>').replace('__PNG__',()=>image).replace('__WORLD__',()=>JSON.stringify(world).replaceAll('<','\\u003c'));
    running=m;runningMap=sheetOf({image,world});runningVersion=world.version;
    $('game').append(frame);$('game').hidden=false;
  }catch(e){error(e)}finally{
    if(starting===start){starting=null;$('run').disabled=false}
    if(!frame&&!starting)leaveFull();
  }
};
window.addEventListener('message',e=>{
  if(!frame||e.source!==frame.contentWindow)return;
  if(e.data?.type==='course-exit')return closeGame();
  if(e.data?.type==='course-option'){
    const {name,on,value=on?'1':'0'}=e.data;
    if(Object.hasOwn(gameOptions,name)&&gameOptions[name].includes(value))localStorage.setItem(name,value);
    return;
  }
  if(e.data?.type==='course-ready'){$('back').hidden=phone;return updateBar()}
  const place={course:running.created?'private':running.id,member:member()};
  if(e.data?.type==='course-started')return count('run',{...place,night:e.data.night===true});
  if(e.data?.type!=='course-finished')return;
  const {elapsed,night}=e.data;
  if(!Number.isSafeInteger(elapsed)||elapsed<1)return;
  count('finish',{...place,night:night===true});
  const {points,...more}=details(e.data,{...runningMap,controls:running.controls});
  resultMap=points?{...runningMap,id:running.id,track:points}:null;runs=null;
  attempt={id:running.id,elapsed,...runningVersion&&{version:runningVersion},night:typeof night==='boolean'?night:undefined,
    device:machine(e.data.device)?e.data.device:undefined,...more};
  // Show the new run: a filter that leaves it out is cleared.
  if(!fits(attempt))$('device').value=$('light').value='',board='/';
  closeGame();reveal(running.id);
  $('result').scrollIntoView({block:'center'});
  settleRun();
});
async function loadOwned(){
  try{
    const mine=await rpc('my_courses');
    for(const m of maps)m.mine||=!m.created&&mine.some(o=>o.id===m.id);
    managed=true;$('rename').hidden=false;showActions();
  }catch(e){if(e.code!=='PGRST202')throw e}
}
// Only administrators get a link to the admin page, which checks again.
async function loadAdmin(){
  try{$('admin').hidden=!await rpc('is_admin')}
  catch(e){if(e.code!=='PGRST202')throw e}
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
    if(member())$('login').textContent='Sign out';
    // Someone who signed in from the admin page goes back there.
    const admin='admin:'+location.pathname,back=sessionStorage.getItem(admin);
    sessionStorage.removeItem(admin);
    if(back&&member())return location.replace('admin/');
    const remote=await rpc('course_list');
    maps=maps.filter(l=>!remote.some(m=>m.id===l.id)).concat(remote);
    loading=false;tell('');
    if(signInError)error(signInError);
  }catch(e){error(e)}finally{clearTimeout(slow);waiting=false}
  count('visit',{member:member()});
  if(touched)reveal(selected?.id);else render(wanted);
  if(loading)return;
  if(user)loadOwned().catch(error);
  if(member())loadAdmin().catch(error);
  // Without an answer about the session, or during a run, sign-in results wait for the next visit.
  if(signInError||frame)return;
  if(sessionStorage.getItem(publishKey)===publish)sessionStorage.removeItem(publishKey);
  // The player may have started another sign-in meanwhile. Only drop the finish loaded above.
  if(!user&&sessionStorage.getItem(pendingKey)===saved)sessionStorage.removeItem(pendingKey);
  // Someone who came back from Google without signing in must not be sent there again.
  if(user||!returned)settleRun();
  if(member()&&publish&&selected?.id===publish&&selected.created)$('publish').click();
}
showVersion($('version'));
init().catch(error);
