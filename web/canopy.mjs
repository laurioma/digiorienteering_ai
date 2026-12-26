import {trace} from './relief.mjs';

// Large, uniform patches of the canopy model that disagree with mapped forest:
// low trees become light green, gaps become open. forest(x, y) and gap(x, y)
// take editor coordinates; gap marks places the survey also maps as open.
// Minimum sizes in square metres keep single crowns and noise off the map.
export function canopyPatches(canopy,metres,forest,gap=()=>false){
  const {cell,cols,rows,values}=canopy,k=1024/metres,result=[];
  const kind=new Uint8Array(cols*rows);
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=(i+.5)*cell*k,y=1024-(j+.5)*cell*k;
    if(x>=1024||y<0||!forest(x,y))continue;
    let low=0,open=0,total=0;
    for(let v=Math.max(0,j-1);v<=Math.min(rows-1,j+1);v++)for(let u=Math.max(0,i-1);u<=Math.min(cols-1,i+1);u++){
      const h=values[v*cols+u];
      total++;if(h<2)open++;else if(h<=6)low++;
    }
    kind[j*cols+i]=open*2>total?2:low*2>total?1:0;
  }
  const seen=new Uint8Array(cols*rows);
  for(const type of [1,2]){
    const width=cols+2,field=new Float32Array(width*(rows+2));
    let found=false;
    for(let start=0;start<kind.length;start++){
      if(seen[start]||kind[start]!==type)continue;
      const patch=[start];seen[start]=1;
      let hints=0;
      for(let q=0;q<patch.length;q++){
        const p=patch[q],i=p%cols,j=(p-i)/cols;
        if(type===2&&gap((i+.5)*cell*k,1024-(j+.5)*cell*k))hints++;
        for(const [n,ok] of [[p-1,i>0],[p+1,i<cols-1],[p-cols,j>0],[p+cols,j<rows-1]])
          if(ok&&!seen[n]&&kind[n]===type){seen[n]=1;patch.push(n)}
      }
      const area=patch.length*cell*cell;
      if(area<(type===1?800:hints*2>patch.length?150:500))continue;
      found=true;
      for(const p of patch)field[(Math.floor(p/cols)+1)*width+p%cols+1]=1;
    }
    if(!found)continue;
    const soft=new Float32Array(field.length);
    for(let j=1;j<=rows;j++)for(let i=1;i<=cols;i++){
      const p=j*width+i;
      soft[p]=(4*field[p]+2*(field[p-1]+field[p+1]+field[p-width]+field[p+width])+
        field[p-width-1]+field[p-width+1]+field[p+width-1]+field[p+width+1])/16;
    }
    const rings=trace({cols:width,rows:rows+2,values:soft},1,.45).filter(l=>l.closed&&l.level<1)
      .map(l=>l.points.map(([x,y])=>({x:(x-.5)*cell*k,y:1024-(y-.5)*cell*k})));
    if(rings.length)result.push({type:type===1?2:1,rough:type===2,rings});
  }
  return result;
}
