// Survey packs use local metres from the southwest corner, like the game.
// Paper coordinates increase southwards. Heights stay in EH2000 throughout.
export function surveyLayer(area,data,osm){
  const m=area.metres,k=1024/m,n=m===2000&&data.cm.length===1001**2?1001:501;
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
  const {landforms,lines}=terrainDetail(data,{check,validPoint,paper});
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
    elevation,trees,rocks,landmarks,fences,buildings,landforms,lines};
}

// Optional keys. Packs and sessions saved before they existed simply lack them.
function terrainDetail(data,{check,validPoint,paper}){
  const list=key=>{const v=data[key]??[];check(Array.isArray(v)&&v.every(Array.isArray));return v};
  const validRing=r=>Array.isArray(r)&&r.length>=4&&r.every(validPoint);
  const landforms=[];
  for(const [kind,ring,size] of list('landforms')){
    check(validRing(ring)&&size>0&&size<100);
    if(kind==='knoll'||kind==='depression')landforms.push({kind,points:ring.map(paper),size});
  }
  const lines=[];
  for(const [type,raw,value=null] of list('lines')){
    check(Array.isArray(raw)&&raw.length>=2&&raw.every(validPoint)&&(value===null||value>=0&&value<1000));
    const height=Math.min(40,Math.max(.3,value||1));
    if(type==='steep'||type==='gully')lines.push({type,kind:type,height,points:raw.map(paper)});
  }
  return {landforms,lines};
}
