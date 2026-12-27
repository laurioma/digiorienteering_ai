import {mapView} from './mapview.mjs';
import {trackPath} from './track.mjs';
import {clock,gap,extra,compare,sections,speeds} from './splits.mjs';

const $=id=>document.getElementById(id);
const svg=(tag,attributes={},text)=>{
  const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [key,value] of Object.entries(attributes))e.setAttribute(key,value);
  if(text!=null)e.textContent=text;
  return e;
};
const sight=mapView(),fingers=new Map();
let course,parts,otherParts,chosen=null;

const sizes=()=>[{width:$('review-map').clientWidth,height:$('review-map').clientHeight},course];
function place(){
  if(!course||!$('review').open)return;
  const [view,sheet]=sizes(),t=sight.settle(view,sheet);
  const fit=Math.min(view.width/sheet.width,view.height/sheet.height)*t.zoom,w=sheet.width*fit,h=sheet.height*fit;
  Object.assign($('review-sheet').style,{width:w+'px',height:h+'px',left:(view.width-w)/2+t.x+'px',top:(view.height-h)/2+t.y+'px'});
}
function zoom(factor,dx=0,dy=0){sight.scale(factor,dx,dy,...sizes());place()}
function choose(i){
  chosen=i===chosen?null:i;
  for(const [n,row] of [...$('review-legs').tBodies[0].rows].entries()){
    row.classList.toggle('chosen',n===chosen);row.querySelector('button').setAttribute('aria-pressed',String(n===chosen));
  }
  for(const g of $('review-track').children)g.classList.toggle('faded',chosen!==null&&+g.dataset.leg!==chosen);
  if(!course)return;
  if(chosen===null)sight.fit();
  else sight.show([course.route[chosen],course.route[chosen+1],...parts?.[chosen]||[],...otherParts?.[chosen]||[]].map(p=>({x:p.x/course.width,y:1-p.z/course.height})),
    100/Math.max(course.width,course.height),...sizes());
  place();
}
const line=(points,i,name)=>{
  const g=svg('g',{'data-leg':i,class:name}),d=trackPath(points,course.height);
  g.append(svg('path',{d,'vector-effect':'non-scaling-stroke'}),svg('path',{d,'vector-effect':'non-scaling-stroke'}));
  return g;
};
function drawTrack(worst){
  $('review-track').setAttribute('viewBox','0 0 '+course.width+' '+course.height);
  $('review-track').replaceChildren(...(otherParts||[]).map((points,i)=>line(points,i,'other')),
    ...(parts||[]).map((points,i)=>line(points,i,worst.includes(i)?'slow':'own')));
}
// Time behind the compared runner at every control: up to five others, thin.
function drawGraph(run,rival,runs,who){
  $('review-graph').toggleAttribute('hidden',!rival);
  if(!rival)return;
  const behind=r=>[0,...r.splits.map((t,i)=>t-rival.splits[i])],mine=behind(run);
  const others=runs.filter(r=>!r.mine&&r!==rival&&r.splits.length===run.splits.length).sort((a,b)=>a.splits.at(-1)-b.splits.at(-1)).slice(0,5);
  const lines=[...others.map(r=>[behind(r),r.runner]),[mine,who]];
  // Someone far behind must not flatten the rest.
  const most=Math.max(1000,...mine)*1.6,values=lines.flatMap(l=>l[0]).filter(v=>v<=most),low=Math.min(0,...values),high=Math.max(1000,...values);
  const x=i=>44+i*(500/run.splits.length),y=v=>16+(v-low)/(high-low)*128;
  const step=Math.ceil(run.splits.length/12);
  $('review-graph').replaceChildren(svg('line',{x1:44,x2:544,y1:y(0),y2:y(0)}),
    svg('text',{x:40,y:y(0)+4,'text-anchor':'end'},'0'),svg('text',{x:40,y:y(high)+4,'text-anchor':'end'},gap(high)),
    ...run.splits.map((_,i)=>(i+1)%step&&i+1<run.splits.length||i+1<run.splits.length&&i+1+step>run.splits.length&&step>1?null:svg('text',{x:x(i+1),y:164,'text-anchor':'middle'},i+1===run.splits.length?'F':i+1)).filter(Boolean),
    ...lines.map(([line,name],i)=>{
      const shown=svg('polyline',{points:line.map((v,j)=>x(j)+','+y(Math.min(v,high))).join(' '),class:i===others.length?'mine':''});
      shown.append(svg('title',{},name));return shown;
    }));
  // Names at the line ends, leaving out those that would overlap.
  const used=[];
  for(const [v,name] of [[mine.at(-1),who],[0,rival.runner],...others.map(r=>[behind(r).at(-1),r.runner])]){
    const at=y(Math.min(v,high))+4;
    if(used.some(u=>Math.abs(u-at)<12))continue;
    used.push(at);$('review-graph').append(svg('text',{x:550,y:at},name.slice(0,14)));
  }
}
// data: run, runs (others and the stored own run), who (empty for the player), title, course {image,width,height,route}
// points of the track, and other: points of the compared runner's track.
// The last three are missing while they load, or for good.
export function showReview({run,runs,who='',title,course:next,points,other,note=''}){
  const fresh=!$('review').open;
  course=next?.route?.length===run.splits.length+1?next:null;
  parts=course&&points?sections(points,run.splits):null;
  const {rival,size,leads,rows}=compare(run,runs);
  otherParts=course&&other&&rival?sections(other,rival.splits):null;
  const speed=course&&speeds(run.splits,course.route,parts),worst=speed?.worst||[];
  const name=i=>i===rows.length-1?'Finish':String(i+1);
  $('review-title').textContent=title;
  const say=[];
  if(rival)say.push(leads?(who?who+' leads':'You lead')+'. Compared with the next fastest, '+rival.runner+'.':
    'Behind '+rival.runner+', the fastest of '+size+' runners with leg times: '+gap(rows.at(-1).total)+'.');
  if(rival){
    const most=rows.reduce((best,r,i)=>r.behind>rows[best].behind?i:best,0);
    if(rows[most].behind>0)say.push('Most lost to '+rival.runner+' on the leg to '+(most===rows.length-1?'the finish':most+1)+': '+gap(rows[most].behind)+'.');
  }
  if(speed)say.push('Average '+speed.kmh.toFixed(1)+' km/h along straight lines.'+
    (worst.length?' Slowest against it: '+worst.map(i=>name(i)+' ('+gap(speed.rows[i].lost)+')').join(', ')+'.':' No leg stands out as slow.'));
  $('review-text').textContent=say.join(' ');
  const than=leads?'2nd':'winner',columns=[['To'],['Leg'],['Rank','Place on this leg alone',rival],['Leg vs '+than,'Won or lost to '+rival?.runner+' on this leg',rival],
    ['Time'],['Place','Place at this control',rival],['Total vs '+than,'Ahead of or behind '+rival?.runner+' at this control',rival],
    ['km/h','Along the straight line',speed],['vs own average','Won or lost against the average speed of this run',speed],['Detour','Distance run compared with the straight line',parts]];
  const used=columns.map(c=>c.length===1||!!c[2]);
  const tableRow=(tag,cells)=>{
    const row=document.createElement('tr');
    row.append(...cells.map((v,i)=>{
      const cell=document.createElement(i?tag:'th');
      if(v instanceof Node)cell.append(v);else if(Array.isArray(v)){cell.textContent=v[0];cell.className=v[1]}else cell.textContent=v;
      return cell;
    }).filter((_,i)=>used[i]));
    return row;
  };
  const sign=v=>[gap(v),v<0?'ahead':v>0?'behind':''],head=tableRow('th',columns.map(c=>c[0]));
  [...head.cells].forEach((c,i)=>{c.scope='col';c.title=columns.filter((_,j)=>used[j])[i][1]||''});
  $('review-legs').tHead.replaceChildren(head);
  $('review-legs').tBodies[0].replaceChildren(...rows.map((r,i)=>{
    const button=document.createElement('button'),s=speed?.rows[i];
    button.textContent=name(i);button.setAttribute('aria-label','Show the leg to '+name(i));
    const row=tableRow('td',[button,clock(r.leg),r.rank,sign(r.behind),clock(r.time),r.place+'/'+size,sign(r.total),
      s?.kmh.toFixed(1),s?sign(s.lost):'',s?.ran!=null&&s.straight?extra(s.ran,s.straight):'']);
    row.cells[0].scope='row';row.classList.toggle('slow',worst.includes(i));row.onclick=()=>{choose(i);$('review-map').scrollIntoView({block:'nearest',behavior:'smooth'})};
    return row;
  }));
  $('review-map').hidden=!course;$('review-keys').hidden=!course;
  $('review-own').textContent=who?who+'’s route':'Your route';
  $('review-other').hidden=!otherParts;$('review-other-name').textContent=rival?rival.runner+'’s route':'';
  $('review-note').textContent=note;
  drawGraph(run,rival,runs,who||'You');
  if(course){$('review-image').src='data:image/png;base64,'+course.image;drawTrack(worst)}
  if(fresh){chosen=null;sight.fit();$('review').showModal()}
  const again=chosen;chosen=null;
  if(again!==null&&again<rows.length)choose(again);else place();
}

const box=$('review-map');
const middle=()=>{
  const all=[...fingers.values()],r=box.getBoundingClientRect(),[a,b=a]=all;
  return {x:(a.x+b.x)/2-r.left-r.width/2,y:(a.y+b.y)/2-r.top-r.height/2,apart:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
};
box.onpointerdown=e=>{
  if(e.target.closest('button')||fingers.size===2)return;
  box.setPointerCapture(e.pointerId);fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
};
box.onpointermove=e=>{
  const finger=fingers.get(e.pointerId);
  if(!finger)return;
  const before=middle();
  finger.x=e.clientX;finger.y=e.clientY;
  const after=middle();
  sight.pan(after.x-before.x,after.y-before.y,...sizes());
  zoom(fingers.size===2?after.apart/before.apart:1,after.x,after.y);
};
box.onpointerup=box.onpointercancel=box.onlostpointercapture=e=>fingers.delete(e.pointerId);
box.addEventListener('wheel',e=>{
  e.preventDefault();
  const r=box.getBoundingClientRect(),turn=Math.max(-200,Math.min(200,e.deltaY*(e.deltaMode?16:1)));
  zoom(Math.exp(-turn*.0025),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);
},{passive:false});
$('review-plus').onclick=()=>zoom(1.5);
$('review-minus').onclick=()=>zoom(1/1.5);
$('review-fit').onclick=()=>{if(chosen!==null)choose(chosen);else{sight.fit();place()}};
$('review-close').onclick=()=>$('review').close();
$('review').onclose=()=>fingers.clear();
addEventListener('resize',place);
