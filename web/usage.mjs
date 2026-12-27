// Counts visits and runs. Sends no identifier and stores nothing in the browser.
// docs/privacy.md says what the database keeps.
export const optedOut=n=>!!n.globalPrivacyControl||n.doNotTrack==='1';
export function count(event,{course='',night=false,member=false}={}){
  if(!SERVICE_URL||!PUBLIC_KEY||optedOut(navigator))return;
  const device=matchMedia('(pointer: coarse)').matches?'phone':'computer';
  // keepalive lets the request finish when the page closes. Counting must never disturb the game.
  fetch(SERVICE_URL+'/rest/v1/rpc/log_event',{method:'POST',keepalive:true,
    headers:{apikey:PUBLIC_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({event,course,device,night,member})}).catch(()=>{});
}

const percent=(part,all)=>all?Math.round(100*part/all)+'%':'–';
// Turns the database report into tables of text.
export function reportTables({accounts,players,courses,events,days,played}){
  const get=name=>events[name]||{total:0,people:0,phone:0,member:0,night:0};
  const visit=get('visit'),run=get('run'),finish=get('finish');
  return [
    {title:'Totals',rows:[['Google accounts',accounts],['Players with a saved time',players],['Public courses',courses]]},
    {title:'Last 30 days',rows:[['Daily visitors, added up',visit.people],['Runs started',run.total],
      ['Runs finished',finish.total+' ('+percent(finish.total,run.total)+')'],['Night runs',percent(run.night,run.total)],
      ['Visits on a phone or tablet',percent(visit.phone,visit.total)],['Visits signed in',percent(visit.member,visit.total)],
      ['Fieldwork opened',get('studio').total],['Maps saved',get('map').total]]},
    {title:'What people play',head:['Course','Runs','Runners','Finished'],
      rows:played.map(p=>[p.name,p.runs,p.people,p.finishes])},
    {title:'Day by day',head:['Day','Visitors','Runs','Finished'],rows:days.map(d=>[d.day,d.visitors,d.runs,d.finishes])}
  ];
}
export function drawReport(place,report){
  const make=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e};
  place.replaceChildren(...reportTables(report).flatMap(({title,head,rows})=>{
    const table=make('table');
    for(const [i,cells] of [...head?[head]:[],...rows].entries()){
      const row=make('tr');row.append(...cells.map(c=>make(head&&i===0?'th':'td',String(c))));table.append(row);
    }
    return [make('h4',title),rows.length?table:make('p','Nothing yet.')];
  }));
}
