// Steps of a job with one overall bar. Weights are rough shares of the waiting time.
const megabytes=n=>(n/1e6).toFixed(1);
export function describe({state,loaded,total,unit,note}){
  if(state==='done')return note||'Done';
  if(state==='failed')return note||'Not available';
  if(state==='waiting')return 'Waiting';
  if(unit==='bytes'&&loaded)return total?megabytes(loaded)+' of '+megabytes(total)+' MB':megabytes(loaded)+' MB';
  if(unit==='parts'&&total)return loaded+' of '+total;
  return 'Working…';
}
export function overall(steps){
  const share=({state,loaded,total})=>state==='done'||state==='failed'?1:state==='working'&&total?Math.min(1,loaded/total):0;
  const sum=steps.reduce((n,s)=>n+s.weight,0);
  return steps.reduce((n,s)=>n+s.weight*share(s),0)/sum;
}
// Draws into a <progress> and a list. Returns the function that updates one step.
export function progressView(bar,list,steps){
  const rows=steps.map(step=>{
    Object.assign(step,{state:'waiting',loaded:0,total:null});
    const row=document.createElement('li'),value=document.createElement('span');
    row.append(step.label,value);return {row,value};
  });
  list.replaceChildren(...rows.map(r=>r.row));
  function draw(){
    bar.value=overall(steps);
    steps.forEach((step,i)=>{rows[i].row.className=step.state;rows[i].value.textContent=describe(step)});
  }
  draw();
  return (key,change)=>{Object.assign(steps.find(s=>s.key===key),change);draw()};
}
