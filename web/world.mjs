// Pixel coordinates refer to the full working image. Only the final transform
// changes the vertical axis from image-down to game-north.
export function makeWorld({name, width, labels, paths, box, metres, course, rocks}) {
  const scale = metres/box.w, height=scale*box.h;
  if (!Number.isFinite(scale) || Math.min(metres,height)<20 || Math.max(metres,height)>20000)
    throw Error('Each edge must cover between 20 m and 20 km. Check the scale or crop.');
  const point=({x,y})=>({x:+((x-box.x)*scale).toFixed(3),z:+((box.y+box.h-y)*scale).toFixed(3)});
  const inside = ({x,y})=>x>=box.x && x<box.x+box.w && y>=box.y && y<box.y+box.h;
  const label=({x,y})=>x>=0&&x<width ? labels[Math.floor(y)*width+Math.floor(x)] : undefined;
  if (course.length<2 || !course.every(inside)) throw Error('Place a start and finish inside the crop.');
  const [spawn,...controls]=course.map(point);
  const features=[];
  for(const rock of rocks.filter(inside)) features.push({kind:'point',symbol:206000,points:[point(rock)]});
  // Split centerlines at the crop and where a later brush stroke removed the trail.
  for (const path of paths) {
    let line=[];
    function flush(){
      if(line.length>1) features.push({kind:'line',symbol:505000,points:line});
      line=[];
    }
    for(let i=1;i<path.length;i++){
      const a=path[i-1], b=path[i], dx=b.x-a.x,dy=b.y-a.y;
      const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)));
      for(let j=i===1?0:1;j<=n;j++){
        const p={x:a.x+dx*j/n,y:a.y+dy*j/n};
        if(!inside(p)||label(p)!==5){flush();continue}
        const m=point(p),last=line.at(-1);
        if(!last||Math.hypot(m.x-last.x,m.z-last.z)>.01){
          if(j===n || !last || Math.hypot(m.x-last.x,m.z-last.z)>Math.max(3,scale*4)) line.push(m);
        }
      }
    }
    flush();
  }
  const cell=Math.max(Math.max(box.w,box.h)/512,1);
  const cols=Math.ceil(box.w/cell), rows=Math.ceil(box.h/cell),values=[];
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++)
    values.push(label({x:box.x+(c+.5)*box.w/cols,y:box.y+box.h-(r+.5)*box.h/rows}));
  const trees=[];
  let seed=127;
  const next=()=> (seed=seed*16807%2147483647)/2147483647;
  const keepClear=[...course,...rocks].map(point);
  const density=[.43,0,.7,1,0,0];
  const count=Math.min(41000,Math.round(metres*height/22));
  for(let i=0;i<count;i++){
    const p={x:box.x+next()*box.w,y:box.y+next()*box.h};
    const m=point(p);
    const type=values[Math.min(rows-1,Math.floor(m.z/height*rows))*cols+Math.min(cols-1,Math.floor(m.x/metres*cols))];
    if(next()>=density[type] || !density[label(p)]) continue;
    if(keepClear.some(q=>(q.x-m.x)**2+(q.z-m.z)**2<9)) continue;
    const d=1.6/scale;
    if([[d,0],[-d,0],[0,d],[0,-d]].some(([x,y])=>label({x:p.x+x,y:p.y+y})===5)) continue;
    trees.push(m);
  }
  return {name,width:metres,height,spawn,controls,features,trees,land:{cols,rows,values}};
}

// Seek nearby trail or landmark candidates before falling back to plain paper.
// The inset avoids frame lines on scanned maps. Always review before sharing.
export function suggestCourse({box,paths,rocks,width,labels}) {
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
      if(id===4 || (penalty===0 && id!==5))return;
      const value=d+penalty+Math.max(0,.105-activity(p))*3;
      if(value<score){best=p;score=value}
    }
    for(const rock of rocks)consider(rock,-.02);
    for(const path of paths)for(const p of path)consider(p,0);
    for(let i=-6;i<=6;i++)for(let j=-6;j<=6;j++){
      const p={x:x+w*(u+i*.015),y:y+h*(v+j*.015)};
      const type=labels[Math.floor(p.y)*width+Math.floor(p.x)];
      consider(p,type===0?.34:.24);
    }
    route.push(best||{x:x+w*u,y:y+h*v});
  }
  for(const [u,v] of [[.49,.86],[.27,.68],[.29,.29],[.64,.22],[.79,.46],[.63,.67]])choose(u,v);
  return route;
}
