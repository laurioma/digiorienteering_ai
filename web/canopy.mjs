import {trace} from './relief.mjs';

// Outlines of connected cells whose surroundings mostly pass the test on canopy height.
// inside(x, y) takes editor coordinates. Minimum sizes are in square metres. A patch of
// which hint covers more than half may be smaller.
function regions({cell,cols,rows,values},metres,inside,test,least,hint,smaller){
  const k=1024/metres,kind=new Uint8Array(cols*rows),width=cols+2,field=new Float32Array(width*(rows+2));
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=(i+.5)*cell*k,y=1024-(j+.5)*cell*k;
    if(x>=1024||y<0||!inside(x,y))continue;
    let passed=0,total=0;
    for(let v=Math.max(0,j-1);v<=Math.min(rows-1,j+1);v++)for(let u=Math.max(0,i-1);u<=Math.min(cols-1,i+1);u++){
      total++;if(test(values[v*cols+u]))passed++;
    }
    if(passed*2>total)kind[j*cols+i]=1;
  }
  let found=false;
  for(let start=0;start<kind.length;start++){
    if(kind[start]!==1)continue;
    const patch=[start];kind[start]=2;
    let hints=0;
    for(let q=0;q<patch.length;q++){
      const p=patch[q],i=p%cols,j=(p-i)/cols;
      if(hint?.((i+.5)*cell*k,1024-(j+.5)*cell*k))hints++;
      for(const [n,ok] of [[p-1,i>0],[p+1,i<cols-1],[p-cols,j>0],[p+cols,j<rows-1]])
        if(ok&&kind[n]===1){kind[n]=2;patch.push(n)}
    }
    if(patch.length*cell*cell<(hints*2>patch.length?smaller:least))continue;
    found=true;
    for(const p of patch)field[(Math.floor(p/cols)+1)*width+p%cols+1]=1;
  }
  if(!found)return [];
  const soft=new Float32Array(field.length);
  for(let j=1;j<=rows;j++)for(let i=1;i<=cols;i++){
    const p=j*width+i;
    soft[p]=(4*field[p]+2*(field[p-1]+field[p+1]+field[p-width]+field[p+width])+
      field[p-width-1]+field[p-width+1]+field[p+width-1]+field[p+width+1])/16;
  }
  return trace({cols:width,rows:rows+2,values:soft},1,.45).filter(l=>l.closed&&l.level<1)
    .map(l=>l.points.map(([x,y])=>({x:(x-.5)*cell*k,y:1024-(y-.5)*cell*k})));
}
// Large, uniform patches of the canopy model that disagree with mapped forest:
// low trees become light green, gaps become open. gap marks places the survey also
// maps as open. The minimum sizes keep single crowns and noise off the map.
export function canopyPatches(canopy,metres,forest,gap=()=>false){
  return [{type:2,rough:false,ground:2,rings:regions(canopy,metres,forest,h=>h>=2&&h<=6,800)},
    {type:1,rough:true,ground:2,rings:regions(canopy,metres,forest,h=>h<2,500,gap,150)}].filter(p=>p.rings.length);
}
// Mapped scrub without bushes is rough open land. Open land under trees is forest, with
// grass below: parks are often mapped as lawn only.
export function openPatches(canopy,metres,scrub,open){
  return [{type:1,rough:true,ground:2,rings:regions(canopy,metres,scrub,h=>h<1,150)},
    {type:0,ground:1,rings:regions(canopy,metres,open,h=>h>=10,400)}].filter(p=>p.rings.length);
}
