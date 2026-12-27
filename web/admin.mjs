import {createClient} from '@supabase/supabase-js';
import {summary,everyDay,percent} from './report.mjs';
import {clock} from './splits.mjs';

const $=id=>document.getElementById(id),shown=100;
// The session of the homepage, one folder up.
const home=new URL('../',location.href);
const db=SERVICE_URL&&PUBLIC_KEY?createClient(SERVICE_URL,PUBLIC_KEY,{auth:{flowType:'pkce',storageKey:'orienteering-'+home.pathname}}):null;
let results=[],asked=0;
const tell=e=>{$('notice').textContent=e.message||String(e)};
async function rpc(name,args={}){
  const {data,error}=await db.rpc(name,args);
  if(error)throw error;
  return data;
}
function make(tag,content='',name=''){
  const e=document.createElement(tag);e.className=name;e.append(...[content].flat());return e;
}
function table(place,head,rows){
  const line=(tag,cells)=>make('tr',cells.map((v,i)=>make(tag,v instanceof Array||v instanceof Node?v:String(v),head[i][1]||'')));
  place.replaceChildren(line('th',head.map(h=>h[0])),...rows.map(r=>line('td',r)));
}
function chart(title,days,key){
  const ns='http://www.w3.org/2000/svg',most=Math.max(1,...days.map(d=>d[key])),step=300/days.length;
  const draw=(tag,attributes,text)=>{
    const e=document.createElementNS(ns,tag);
    for(const [name,value] of Object.entries(attributes))e.setAttribute(name,value);
    if(text!=null)e.textContent=text;
    return e;
  };
  const svg=draw('svg',{viewBox:'0 0 330 130',role:'img','aria-label':title+' per day, at most '+most});
  svg.append(draw('line',{x1:28,x2:328,y1:110,y2:110}),draw('text',{x:24,y:18,'text-anchor':'end'},most),draw('text',{x:24,y:113,'text-anchor':'end'},0),
    draw('text',{x:28,y:126},days[0].day.slice(5)),draw('text',{x:328,y:126,'text-anchor':'end'},days.at(-1).day.slice(5)),
    ...days.map((d,i)=>{
      const height=d[key]/most*96,bar=draw('rect',{x:28+i*step+step*.1,y:110-height,width:step*.8,height});
      bar.append(draw('title',{},d.day+': '+d[key]));return bar;
    }));
  return make('figure',[make('figcaption',title+' · '+days.reduce((n,d)=>n+d[key],0)),svg]);
}
async function loadReport(){
  const turn=++asked,period=Number($('period').value),report=await rpc('usage_report',{period});
  if(turn!==asked)return;
  if(!report)throw Error('Only administrators can see this page.');
  const days=everyDay(report,period);
  $('charts').replaceChildren(chart('Visitors',days,'visitors'),chart('Runs started',days,'runs'),chart('Runs finished',days,'finishes'));
  $('cards').replaceChildren(...summary(report).map(([name,value])=>make('div',[make('strong',String(value)),name])));
  table($('courses'),[['Course'],['Started','number'],['Runners','number'],['Finished','number'],['Typical time','number']],
    report.played.map(p=>[p.name,p.runs,p.people,p.finishes+' ('+percent(p.finishes,p.runs)+')',p.typical?clock(p.typical):'–']));
}
function button(text,label,action,name=''){
  const e=make('button',text,name);
  e.setAttribute('aria-label',label);
  e.onclick=async()=>{
    e.disabled=true;
    try{await action();$('notice').textContent=''}catch(failure){tell(failure)}
    e.disabled=false;
  };
  return e;
}
// The whole order is stored after every move, so the page and the site always agree.
async function loadMaps(){
  const maps=await rpc('course_list');
  const move=async(from,to)=>{
    const ids=maps.map(m=>m.id);
    ids.splice(to,0,...ids.splice(from,1));
    for(const b of $('maps').querySelectorAll('button'))b.disabled=true;
    try{await rpc('admin_order_courses',{ids})}finally{await loadMaps()}
    // Keep the keyboard on the map that moved.
    $('maps').children[to]?.querySelectorAll('button')[to<from?0:1].focus();
  };
  $('maps').replaceChildren(...maps.map((m,i)=>{
    const image=new Image();image.alt='';image.src='data:image/jpeg;base64,'+m.thumb;
    const up=button('↑','Move '+m.name+' up',()=>move(i,i-1)),down=button('↓','Move '+m.name+' down',()=>move(i,i+1));
    up.disabled=!i;down.disabled=i===maps.length-1;
    // Saves at once. A refused change goes back.
    const choice=(key,title,names)=>{
      const select=make('select');select.setAttribute('aria-label',title+' of '+m.name);
      for(const name of ['',...names]){
        const option=make('option',name?name[0].toUpperCase()+name.slice(1):title+' as made');option.value=name;select.append(option);
      }
      select.value=m[key]||'';
      select.onchange=async()=>{
        select.disabled=true;
        try{await rpc('admin_set_'+key,{course:m.id,[key]:select.value});m[key]=select.value;$('notice').textContent=''}
        catch(e){select.value=m[key]||'';tell(e)}
        select.disabled=false;
      };
      return select;
    };
    // Databases without the current courses-owner.sql have no weather.
    const looks=[choice('season','Season',['summer','autumn','winter'])];
    if('weather' in m)looks.push(choice('weather','Weather',['sunny','cloudy']));
    return make('li',[image,make('span',[i+1+'. '+m.name,make('small',m.distance+' m · '+m.controls+' controls')]),...looks,up,down]);
  }));
}
async function loadResults(){results=await rpc('admin_results');showResults()}
function showResults(){
  const words=$('find').value.trim().toLowerCase(),found=results.filter(r=>(r.runner+' '+r.title).toLowerCase().includes(words));
  table($('results'),[['Saved'],['Course'],['Name'],['Time','number'],['How'],['','number']],found.slice(0,shown).map(r=>{
    const what=r.runner+', '+clock(r.elapsed)+' on '+r.title;
    return [r.saved?new Date(r.saved).toLocaleString('et-EE',{dateStyle:'short',timeStyle:'short'}):'Earlier',r.title,r.runner,clock(r.elapsed),
      [r.device,r.light].filter(Boolean).join(', ')||'–',
      [button('Rename','Rename '+what,async()=>{
        const nickname=prompt('New name for all times of this player',r.runner)?.trim();
        if(!nickname||nickname===r.runner)return;
        await rpc('admin_rename_player',{player:r.player,nickname});await loadResults();
      }),button('Delete','Delete '+what,async()=>{
        if(!confirm('Delete this time for good? '+what))return;
        await rpc('admin_delete_result',{course:r.course,player:r.player,device:r.device,light:r.light,...r.version&&{version:r.version}});await loadResults();
      },'delete')]];
  }));
  $('more').textContent=!found.length?'No results.':found.length>shown?'The newest '+shown+' of '+found.length+'. Search to find others.':'';
}
// Google returns to the homepage, which is an accepted address and sends the player on here.
$('login').onclick=async()=>{
  sessionStorage.setItem('admin:'+home.pathname,'1');
  const {error}=await db.auth.signInWithOAuth({provider:'google',options:{redirectTo:home.href}});
  if(error)tell(error);
};
$('find').oninput=showResults;
$('period').onchange=()=>loadReport().catch(tell);
async function init(){
  if(!db)throw Error('This build is not connected to an online service.');
  const {data,error}=await db.auth.getSession();
  if(error)throw error;
  const user=data.session?.user;
  if(!user||user.is_anonymous){$('login').hidden=false;throw Error('Sign in with Google to open this page.')}
  try{await loadReport();await loadMaps();await loadResults()}
  catch(e){throw e.code==='PGRST202'?Error('Run the current courses-owner.sql in Supabase first.'):e}
  $('notice').textContent='';$('page').hidden=false;
}
init().catch(tell);
