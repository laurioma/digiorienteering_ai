// Survey packs use local metres from the southwest corner, like the game.
// Paper coordinates increase southwards. Heights stay in EH2000 throughout.
export function surveyLayer(area,data,osm){
  const n=501,m=area.metres,k=1024/m;
  const validPoint=p=>Array.isArray(p)&&p.length>=2&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<10000);
  const check=ok=>{if(!ok)throw Error('Invalid regional survey data.')};
  check(data.area[0]===area.lat&&data.area[1]===area.lon&&data.area[2]===m);
  check(data.cm.length===n*n&&data.cm.every(v=>Number.isInteger(v)&&v>=-2000&&v<=20000));
  const elevation={rows:n,cols:n,values:data.cm.map(v=>v/100)};
  const paper=([x,z])=>({x:x*k,y:1024-z*k});
  const trees=data.trees.map(t=>{
    check(validPoint(t)&&t.length===6&&t[2]>0&&t[2]<100&&t[3]>0&&t[3]<100);
    return {...paper(t),height:t[2],crown:t[3],conifer:!!t[4],year:t[5]};
  });
  const buildings=data.buildings.map(([id,kind,h,ring,faces])=>{
    check(ring.length>=4&&ring.every(validPoint)&&faces.every(face=>face.length&&face.every(r=>r.length>=3&&r.every(p=>validPoint(p)&&p.length===3))));
    return {id,kind,points:ring.map(paper),height:h>0&&h<250?h:kind==='Vare'?2:6,faces};
  });
  const fences=data.fences.map(([kind,points])=>{
    check(points.length>=2&&points.every(validPoint));
    return {kind,points:points.map(paper)};
  });
  const rocks=[],landmarks=[];
  for(const [kind,h,pt] of data.marks){
    check(validPoint(pt));
    const mark={...paper(pt),kind,height:h>0&&h<300?h:null};
    if(kind==='Üksik kivi'||kind==='Kivihunnik')rocks.push(mark);
    else if(['Torn','Korsten','Sidemast'].includes(kind))landmarks.push(mark);
  }
  // Prefer one national footprint per matched building, retaining unmatched OSM features.
  function bounds({points}){
    let x=Infinity,y=Infinity,u=-Infinity,v=-Infinity;
    for(const p of points){x=Math.min(x,p.x);y=Math.min(y,p.y);u=Math.max(u,p.x);v=Math.max(v,p.y)}
    return {x,y,u,v,area:(u-x)*(v-y)};
  }
  const boxes=buildings.map(bounds);
  osm.buildings=osm.buildings.filter(f=>{
    const a=bounds(f);
    return !boxes.some(b=>Math.max(0,Math.min(a.u,b.u)-Math.max(a.x,b.x))*
      Math.max(0,Math.min(a.v,b.v)-Math.max(a.y,b.y))>.5*Math.min(a.area,b.area));
  });
  const near=(p,q,r)=>Math.hypot(p.x-q.x,p.y-q.y)<k*r;
  osm.rocks=osm.rocks.filter(p=>!rocks.some(q=>near(p,q,3)));
  osm.landmarks=osm.landmarks.filter(p=>!landmarks.some(q=>near(p,q,5)));
  // A fence can have different vertex spacing in the two sources.
  function onSurveyFence(p){
    return fences.some(f=>f.points.some((a,i)=>{
      if(!i)return false;
      const b=f.points[i-1],dx=b.x-a.x,dy=b.y-a.y;
      const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
      return near(p,{x:a.x+t*dx,y:a.y+t*dy},2);
    }));
  }
  osm.fences=osm.fences.filter(f=>!f.points.every(onSurveyFence));
  // Retain the OSM map symbol, but avoid placing a second tree in its crown.
  const cells=new Map();
  for(const p of trees){
    const key=Math.floor(p.x/(6*k))+','+Math.floor(p.y/(6*k));
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key).push(p);
  }
  for(const p of osm.trees){
    const x=Math.floor(p.x/(6*k)),y=Math.floor(p.y/(6*k));
    for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)
      if(cells.get(i+','+j)?.some(q=>near(p,q,Math.min(6,q.crown/2))))p.mapOnly=true;
  }
  return {source:'Geo3D · DTM · ETAK',credit:'Maa- ja Ruumiamet · Geo3D, DTM, ETAK',
    elevation,trees,rocks,landmarks,fences,buildings};
}

// Trace 2.5 m contours on the same height field as the preview.
export function contours(c,g){
  const a=g.values,n=g.cols,step=1024/(n-1);
  c.save();c.translate(0,1024);c.scale(step,-step);
  c.strokeStyle='#ac643c';c.lineWidth=.52;c.beginPath();
  for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){
    const p=j*n+i,v=a[p],w=a[p+1],x=a[p+n+1],y=a[p+n];
    const hi=Math.max(v,w,x,y);
    for(let h=(Math.floor(Math.min(v,w,x,y)/2.5)+1)*2.5;h<=hi;h+=2.5){
      let move=true;
      function edge(a,b,u,v,dx,dy){
        if((a<h)===(b<h))return;
        const t=(h-a)/(b-a);
        if(move)c.moveTo(i+u+dx*t,j+v+dy*t);
        else c.lineTo(i+u+dx*t,j+v+dy*t);
        move=!move;
      }
      edge(v,w,0,0,1,0);edge(w,x,1,0,0,1);edge(x,y,1,1,-1,0);edge(y,v,0,1,0,-1);
    }
  }
  c.stroke();c.restore();
}
