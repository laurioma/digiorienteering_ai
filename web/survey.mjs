import {mergeLines} from './merge.mjs';

// Survey packs use local metres from the southwest corner, like the game.
// Paper coordinates increase southwards. Heights stay in EH2000 throughout.
export function surveyLayer(area,data,osm){
  const m=area.metres,k=1024/m,n=m===2000&&data.cm.length===1001**2?1001:501;
  const validPoint=p=>Array.isArray(p)&&p.length>=2&&p.every(v=>Number.isFinite(v)&&Math.abs(v)<10000);
  const check=ok=>{if(!ok)throw Error('Invalid regional survey data.')};
  check(data.area[0]===area.lat&&data.area[1]===area.lon&&data.area[2]===m);
  check(data.cm.length===n*n&&data.cm.every(v=>Number.isInteger(v)&&v>=-2000&&v<=35000));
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
  const rocks=[],landmarks=[],fixtures=[],stony=[];
  for(const [kind,h,pt] of data.marks){
    check(validPoint(pt));
    const mark={...paper(pt),kind,height:h>0&&h<300?h:null};
    if(kind==='Üksik kivi'||kind==='Kivihunnik')rocks.push(mark);
    else if(['Torn','Korsten','Sidemast'].includes(kind))landmarks.push(mark);
    else if(kind==='Kivine ala')stony.push({x:mark.x,y:mark.y});
    else if(kind==='Allikas')fixtures.push({x:mark.x,y:mark.y,kind:'spring'});
  }
  const stands=(data.stands??[]).map(([species,age,rings,room=0,layered=false])=>{
    check(/^[A-Z]{2}$/.test(species)&&age>=0&&age<=400&&rings.length>0&&rings.every(r=>r.length>=4&&r.every(validPoint))&&room>=0&&room<=100);
    return {species,age,room,layered:!!layered,rings:rings.map(r=>r.map(paper))};
  });
  const {landforms,lines,areas,canopy}=terrainDetail(data,{check,validPoint,paper,elevation,m});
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
  const merged=mergeLines(osm.lines||[],lines,k);
  // Packs downloaded live hold no Geo3D data and name their own sources with the date.
  const live=/DTM/.test(data.credits||'');
  return {source:live?'DTM · ETAK'+(canopy?' · DSM':''):'Geo3D · DTM · ETAK',
    credit:'Maa- ja Ruumiamet · '+(live?data.credits:'Geo3D, DTM, ETAK'+(data.credits?', '+data.credits:'')),
    elevation,trees,rocks,landmarks,fixtures,stony,stands,fences,buildings,landforms,areas,canopy,lines:merged.lines,merged:merged.report};
}

// Optional keys. Packs and sessions saved before they existed simply lack them.
const cover={forest:0,open:1,rough:1,sand:1,green:1,yard:1,parking:1,sport:1,marsh:2,water:4};
function terrainDetail(data,{check,validPoint,paper,elevation,m}){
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
    let points=raw.map(paper);
    const width=(low,high,usual)=>Math.min(high,Math.max(low,value||usual));
    switch(type){
      case 'path':lines.push({type,kind:'road',width:1.4,surface:'trail',points});break;
      case 'road':{
        const w=width(1.4,20,2.5);
        lines.push({type,kind:'road',width:w,surface:w>=4?'paved':'gravel',points});break;
      }
      case 'ditch':case 'stream':
        lines.push({type,kind:'water',deep:false,width:width(.5,10,type==='ditch'?1:2),channel:type,points});break;
      case 'culvert':case 'rail':case 'tree_row':case 'clearing':lines.push({type,kind:type,points});break;
      case 'bank':case 'gully':case 'steep':lines.push({type,kind:type,height:width(.3,40,1),points});break;
      case 'slope':
        points=downhillRight(points,elevation,m);
        if(points)lines.push({type,kind:'steep',height:width(.3,40,1),points});
    }
  }
  const areas=[];
  for(const [name,rings] of list('areas')){
    check(Array.isArray(rings)&&rings.length>0&&rings.every(validRing));
    if(Object.hasOwn(cover,name))areas.push({type:cover[name],cover:name,rings:rings.map(r=>r.map(paper))});
  }
  const canopy=data.canopy??undefined;
  if(canopy!==undefined){
    const {cell,cols,rows,values}=canopy;
    check(cell>=1&&cell<=50&&[cols,rows].every(v=>Number.isInteger(v)&&v*cell>=m&&(v-2)*cell<m)&&
      Array.isArray(values)&&values.length===cols*rows&&values.every(v=>Number.isInteger(v)&&v>=0&&v<=60));
  }
  check(data.credits==null||typeof data.credits==='string'&&data.credits.length<=200);
  return {landforms,lines,areas,canopy};
}
// National slope lines have no recorded direction. Orient them by the terrain
// and leave out those the elevation model does not confirm.
function downhillRight(points,g,metres){
  const k=(g.cols-1)/1024,reach=4*1024/metres;
  const at=(x,y)=>{
    const i=Math.max(0,Math.min(g.cols-1,Math.round(x*k))),j=Math.max(0,Math.min(g.rows-1,Math.round((1024-y)*k)));
    return g.values[j*g.cols+i];
  };
  let fall=0,length=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],d=Math.hypot(b.x-a.x,b.y-a.y);
    if(!d)continue;
    const x=(a.x+b.x)/2,y=(a.y+b.y)/2,dx=(b.x-a.x)/d*reach,dy=(b.y-a.y)/d*reach;
    fall+=(at(x+dy,y-dx)-at(x-dy,y+dx))*d;length+=d;
  }
  if(!length||Math.abs(fall/length)<.4)return null;
  return fall>0?points:points.slice().reverse();
}
