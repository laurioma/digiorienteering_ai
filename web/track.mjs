export function track(){
 let points=[],spacing=.5;
 function add(x,z,force=false){
  const last=points.at(-1);
  if(!force&&last&&Math.hypot(x-last.x,z-last.z)<spacing)return;
  if(points.length===8192){
   points=points.filter((_,i)=>i%2===0);spacing*=2;
  }
  points.push({x,z});
 }
 return {add,reset(x,z){points=[];spacing=.5;add(x,z)},get points(){return points}};
}

export function trackPath(points,height){
 return points.map(({x,z},i)=>(i?'L':'M')+x+' '+(height-z)).join(' ');
}
