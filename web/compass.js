// A rose that turns against the runner's heading, so the top shows the way ahead.
export function compass(){
 const rose=document.getElementById('rose');
 for(let n=0;n<360;n+=5){
  const group=document.createElementNS(rose.namespaceURI,'g');
  group.setAttribute('transform','rotate('+n+')');
  const tick=document.createElementNS(rose.namespaceURI,'path');
  tick.setAttribute('d','M0 -69v'+(n%30===0?10:4));
  tick.setAttribute('stroke','white');group.append(tick);
  if(n%30===0){
   const label=document.createElementNS(rose.namespaceURI,'text');
   label.textContent=['N','E','S','W'][n/90]||n;
   label.setAttribute('y','-44');label.setAttribute('fill',n?'white':'#ff7162');
   group.append(label);
  }
  rose.append(group);
 }
 return heading=>rose.setAttribute('transform','rotate('+(-heading)+')');
}
