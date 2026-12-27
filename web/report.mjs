// Turns the database's usage report into what the admin page shows.
export const percent=(part,all)=>all?Math.round(100*part/all)+'%':'–';
export function summary({accounts,players,courses,events}){
  const get=name=>events[name]||{total:0,people:0,phone:0,member:0,night:0};
  const visit=get('visit'),run=get('run'),finish=get('finish');
  return [['Daily visitors, added up',visit.people],['Runs started',run.total],['Runs finished',finish.total+' ('+percent(finish.total,run.total)+')'],
    ['Night runs',percent(run.night,run.total)],['Visits on a phone or tablet',percent(visit.phone,visit.total)],
    ['Fieldwork opened',get('studio').total],['Maps saved',get('map').total],
    ['Players with a saved time',players],['Public courses',courses],['Google accounts',accounts]];
}
// One entry for every day of the period, oldest first. The report leaves out days without events.
export function everyDay({today,days},period){
  const known=new Map(days.map(d=>[d.day,d])),end=Date.parse(today+'T00:00:00Z');
  return Array.from({length:period},(_,i)=>{
    const day=new Date(end-(period-1-i)*86400000).toISOString().slice(0,10);
    return known.get(day)||{day,visitors:0,runs:0,finishes:0};
  });
}
