// Each movement cell covers 2 x 2 pixels, south row first. A thin path may
// touch any of them, so sampling one pixel would leave gaps along the path.
export function landGrid(labels,water,size){
  const values=[],deep=[];
  for(let y=size-1;y>0;y-=2)for(let x=0;x<size;x+=2){
    const i=y*size+x,j=i-size;
    const path=labels[i]===5||labels[i+1]===5||labels[j]===5||labels[j+1]===5;
    const value=path?5:labels[i];
    if(value===4&&water[4*i+2]>127)deep.push(values.length);
    values.push(value===6?1:value);
  }
  return {values,deep};
}
// What the ground looks like, for rendering only. Classes in the ground mask are
// 0 forest floor, 1 grass, 2 rough, 3 sand, 4 yard or building, 5 paved, 6 gravel
// and 7 dirt path. Away from roads 7 means unmapped, which looks like grass.
// Class 9 is wet ground, from its own mask.
export function groundGrid(labels,classes,land,size,soaked){
  const values=[];
  for(let y=size-1;y>0;y-=2)for(let x=0;x<size;x+=2){
    const type=land[values.length],i=y*size+x;
    if(type===4)values.push(4);
    else if(type===5)values.push(Math.max(5,classes[[i,i+1,i-size,i-size+1].find(j=>labels[j]===5)]));
    else if(soaked?.[i])values.push(9);
    else{const v=classes[i];values.push(v===7?1:v===4?8:v)}
  }
  return values;
}
// Choose controls near mapped paths and landmarks, avoiding water,
// buildings and any place the caller rules out, such as private yards.
export function suggestCourse({box,paths,rocks,width,labels,avoid=()=>false}) {
  const {x,y,w,h}=box;
  // Integral image of map details. A lone north line in a margin has
  // much less surrounding land cover and trail ink than a trail junction.
  const stride=w+1, ink=new Uint32Array(stride*(h+1));
  for(let row=0;row<h;row++){
    let count=0;
    for(let col=0;col<w;col++){
      if(labels[(row+y)*width+col+x])count++;
      ink[(row+1)*stride+col+1]=count+ink[row*stride+col+1];
    }
  }
  const r=Math.max(2,Math.floor(Math.min(w,h)*.024));
  function activity(p){
    const i=Math.floor(p.x)-x,j=Math.floor(p.y)-y;
    const a=(j-r)*stride+i-r,b=(j+r)*stride+i-r;
    return (ink[b+2*r]-ink[b]-ink[a+2*r]+ink[a])/(4*r*r);
  }
  const route=[];
  function choose(u,v){
    let best,score=Infinity;
    function consider(p,penalty){
      const a=(p.x-x)/w,b=(p.y-y)/h;
      if(a<.055||b<.055||a>.945||b>.945)return;
      const d=Math.hypot(a-u,b-v);
      if(d+penalty>=score || route.some(q=>Math.hypot((q.x-p.x)/w,(q.y-p.y)/h)<.14))return;
      const id=labels[Math.floor(p.y)*width+Math.floor(p.x)];
      if(id===4 || id===6 || (penalty===0 && id!==5))return;
      const value=d+penalty+Math.max(0,.105-activity(p))*3;
      if(value<score&&!avoid(p)){best=p;score=value}
    }
    for(const rock of rocks)consider(rock,-.02);
    for(const path of paths)for(const p of path)consider(p,0);
    for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
      const p={x:x+w*(u+i*.015),y:y+h*(v+j*.015)};
      const type=labels[Math.floor(p.y)*width+Math.floor(p.x)];
      consider(p,type===0?.34:.24);
    }
    // Nothing usable nearby: look further away before settling for the ideal spot.
    if(!best)for(let i=-10;i<=10;i++)for(let j=-10;j<=10;j++)consider({x:x+w*(u+i*.035),y:y+h*(v+j*.035)},.3);
    route.push(best||{x:x+w*u,y:y+h*v});
  }
  for(const [u,v] of [[.49,.86],[.27,.68],[.29,.29],[.64,.22],[.79,.46],[.63,.67]])choose(u,v);
  return route;
}
