import test from 'node:test';
import assert from 'node:assert/strict';
import {clearBuildings,inEstonia,liveSurvey,readTiff,standRoom,toGps,toGrid} from './live.mjs';
import {projection} from './osm.mjs';
import {surveyLayer} from './survey.mjs';

const area={lat:59.3870368,lon:24.652462,metres:500},{dx,dy}=projection(area);
const gps=(x,z)=>[area.lon+(x-250)/dx,area.lat+(z-250)/dy];
const feature=(id,type,coordinates,props={})=>({type:'Feature',geometry:{type,coordinates},properties:{etak_id:id,...props}});
const collection=(...features)=>({type:'FeatureCollection',features,numberMatched:features.length});
const square=(x,z,u,v)=>[[x,z],[u,z],[u,v],[x,v],[x,z]].map(p=>gps(...p));

// Strips of three rows, as the service sends them; those with only zeros are left out.
function tiff(width,height,west,north,pixel,at){
  const strips=Math.ceil(height/3),tags=[[256,3,[width]],[257,3,[height]],[258,3,[32]],[259,3,[1]],[277,3,[1]],
    [273,4,Array(strips).fill(0)],[278,3,[3]],[279,4,Array(strips).fill(0)],[339,3,[3]],
    [33550,12,[pixel,pixel,0]],[33922,12,[0,0,0,west,north,0]]];
  const size={3:2,4:4,12:8},head=10+12*tags.length;
  const start=head+tags.reduce((n,[,type,v])=>n+size[type]*v.length,0),out=new DataView(new ArrayBuffer(start+4*width*height));
  let end=start;
  for(let k=0;k<strips;k++){
    const rows=Math.min(3,height-3*k),values=Array.from({length:width*rows},(_,i)=>at(i%width,3*k+Math.floor(i/width)));
    if(!values.some(v=>v))continue;
    tags[5][2][k]=end;tags[7][2][k]=4*values.length;
    for(const v of values){out.setFloat32(end,v,true);end+=4}
  }
  out.setUint32(0,0x2a4949,true);out.setUint32(4,8,true);out.setUint16(8,tags.length,true);
  let free=head;
  tags.forEach(([key,type,values],i)=>{
    const p=10+12*i,bytes=size[type]*values.length;
    out.setUint16(p,key,true);out.setUint16(p+2,type,true);out.setUint32(p+4,values.length,true);
    let q=p+8;
    if(bytes>4){out.setUint32(p+8,free,true);q=free;free+=bytes}
    values.forEach((v,j)=>type===3?out.setUint16(q+2*j,v,true):type===4?out.setUint32(q+4*j,v,true):out.setFloat64(q+8*j,v,true));
  });
  return out.buffer.slice(0,end);
}
// Stands in for both services. A layer may be a collection or a function that answers itself.
async function offline(t,{height=()=>20,layers={},terrain,trees=()=>0,nature={}}={},options,where=area){
  const urls=[];
  let running=0,most=0;
  t.mock.method(console,'warn',()=>{});
  t.mock.method(globalThis,'fetch',async(url,{signal})=>{
    const shared=url.includes('gsavalik');
    urls.push(url);if(shared)most=Math.max(most,++running);
    await new Promise(done=>setTimeout(done,1));
    if(shared)running--;
    signal.throwIfAborted();
    const query=new URL(url).searchParams;
    if(query.has('coverage')){
      if(query.get('coverage')==='ndsm-5'){
        if(!trees)return new Response('',{status:500});
      }else if(terrain)return terrain(urls.length);
      const [w,s,e,n]=query.get('bbox').split(',').map(Number),cols=+query.get('width'),rows=+query.get('height'),p=(e-w)/cols;
      assert.equal((n-s)/rows,p);
      return new Response(tiff(cols,rows,w,n,p,(i,j)=>(query.get('coverage')==='ndsm-5'?trees:height)(w+(i+.5)*p,n-(j+.5)*p)));
    }
    const answer=(query.get('typeName').startsWith('etak:')?layers[query.get('typeName').slice(7)]:nature[query.get('typeName')])??collection();
    return typeof answer==='function'?answer(url):Response.json(answer);
  });
  const pack=await liveSurvey(where,options);
  return {pack,urls,most};
}

test('the national grid agrees with pyproj to a centimetre',()=>{
  for(const [lon,lat,east,north] of [[24,58.5,500000,6484423.7947],[21.75,58.3,368096.5926,6464360.5618],
    [28.2,59.37,738647.2398,6588805.8149],[27,57.7,678833.3632,6399321.0109],[24.652462,59.3870368,537078.5839,6583410.2802],
    [25.5,59.65,584582.2471,6613472.1704]]){
    const [x,y]=toGrid(lon,lat),[u,v]=toGps(x,y);
    assert.ok(Math.hypot(x-east,y-north)<.001,x+' '+y);
    assert.ok(Math.abs(u-lon)<1e-9&&Math.abs(v-lat)<1e-9);
  }
});
test('the terrain reader takes empty and padded strips and refuses anything else than whole float32 files',()=>{
  const file=tiff(4,7,100,200,2,(i,j)=>j>2&&j<6?0:i+10*j+.5),grid=readTiff(file);
  assert.deepEqual([grid.width,grid.height,grid.west,grid.north,grid.pixel],[4,7,100,200,2]);
  assert.deepEqual([...grid.values.slice(8,14)],[20.5,21.5,22.5,23.5,0,0]);
  assert.equal(grid.values[27],63.5);
  const padded=file.slice(0),view=new DataView(padded);
  view.setUint32(view.getUint32(10+12*7+8,true)+8,48,true);
  assert.deepEqual(readTiff(padded).values,grid.values);
  const change=(at,value)=>{const copy=file.slice(0);new DataView(copy).setUint16(at,value,true);return copy};
  for(const bad of [new TextEncoder().encode('<?xml version="1.0"?><ServiceException/>').buffer,new ArrayBuffer(4),
    file.slice(0,file.byteLength-1),file.slice(0,60),change(0,0x4d4d),change(10+12*2+8,16),change(10+12*3+8,5),change(4,60000)])
    assert.throws(()=>readTiff(bad));
});
test('heights follow the studio grid from the south-west and survive the survey adapter',async t=>{
  const plane=(e,n)=>40+(e-537078)*.02-(n-6583410)*.03;
  for(const metres of [500,2000]){
    const where={...area,metres},{pack}=await offline(t,{height:plane},undefined,where),n=metres===2000?1001:501;
    assert.equal(pack.cm.length,n*n);
    for(const [i,j] of [[0,0],[n-1,0],[0,n-1],[(n-1)/2,(n-1)/2],[7,n-20]]){
      const p=toGrid(area.lon+(i/(n-1)-.5)*metres/dx,area.lat+(j/(n-1)-.5)*metres/dy);
      assert.ok(Math.abs(pack.cm[j*n+i]-100*plane(...p))<=.51);
    }
    const {terrain}=pack,[x,z]=terrain.local(...toGrid(area.lon,area.lat));
    assert.equal(terrain.pixel,metres===2000?2:1);
    assert.ok(terrain.values instanceof Float32Array&&terrain.values.length===terrain.width*terrain.height);
    assert.ok(Math.hypot(x-metres/2,z-metres/2)<1e-3);
    assert.equal(structuredClone(pack).terrain??JSON.parse(JSON.stringify(pack)).terrain??{...pack}.terrain,undefined);
    const layer=surveyLayer(where,pack,{buildings:[],trees:[],rocks:[],landmarks:[],fences:[],lines:[]});
    assert.equal(layer.elevation.cols,n);
    t.mock.restoreAll();
  }
});
test('unsurveyed ground is sea next to low shores and level ground elsewhere',async t=>{
  const [east]=toGrid(area.lon,area.lat),shore=level=>e=>e<east?level:0;
  const edge=pack=>pack.cm[250*501+500];
  assert.equal(edge((await offline(t,{height:shore(.5)})).pack),0);
  t.mock.restoreAll();
  const {pack}=await offline(t,{height:shore(41)});
  assert.equal(edge(pack),4100);
  assert.ok(pack.terrain.filled>.4&&pack.terrain.filled<.6);
  t.mock.restoreAll();
  assert.equal((await offline(t,{height:()=>0})).pack,null);
});
test('map layers get the kinds, sizes and values of the prepared survey',async t=>{
  // Ground falls to the east at one in ten, with an earth wall along x = 300.
  const [east]=toGrid(...gps(300,250)),height=e=>30-(e-east)*.1+(Math.abs(e-east)<2?1.5:0);
  const text=(tyyp_tekst,more)=>({tyyp_tekst,...more}),line=(...points)=>points.map(p=>gps(...p));
  const {pack,urls,most}=await offline(t,{height,layers:{
    '401_hoone_ka':collection(feature(1,'Polygon',[square(-10,10,20,30),square(0,15,5,20)],text('Elu- või ühiskondlik hoone',{korgus_m:7})),
      feature(2,'Polygon',[square(40,10,50,30)],text('Vare',{korgus_m:null})),feature(3,'Polygon',[square(-40,10,-20,30)],text('Vare'))),
    '405_piire_j':collection(feature(4,'LineString',line([400,100],[600,100]),text('Aed'))),
    '101_kivi_p':collection(feature(5,'Point',gps(100,120),text('Üksik kivi',{korgus:2})),feature(6,'Point',gps(600,120),text('Üksik kivi'))),
    '402_korgrajatis_p':collection(feature(7,'Point',gps(200,220),text('Torn',{korgus:35}))),
    '304_lage_a':collection(feature(8,'Polygon',[square(100,100,300,300),square(150,150,200,200)],text('Muu lage')),
      feature(9,'Polygon',[square(300,100,900,300)],text('Rohumaa')),feature(10,'Polygon',[square(10,10,20,20)],text('Tundmatu')),
      feature(11,'MultiPolygon',[[square(499,0,501,1)],[square(480,400,520,410)]],text('Liivane ala'))),
    '305_puittaimestik_p':collection(...[[110,110],[120,290],[290,110],[290,290],[400,200],[850,150]].map((p,i)=>
      feature(20+i,'Point',gps(...p),text('Harvik'))),feature(29,'Point',gps(700,200),text('Puittaim'))),
    '203_vooluveekogu_a':collection(feature(30,'Polygon',[square(0,400,50,450)])),
    '501_tee_j':collection(feature(31,'LineString',line([-50,50],[50,50],[50,-50],[90,-50],[90,60]),text('Rada',{laius:1})),
      feature(32,'LineString',line([10,60],[60,60]),text('Tänav',{laius:6}))),
    '203_vooluveekogu_j':collection(...[['Oja','Mõtteline telg','1-2 m'],['Kraav','Maa-alune telg','1-2 m'],['Kraav','Maa-pealne telg','2-4 m'],
      ['Jõgi','Maa-pealne telg','x']].map(([kind,telje_tyyp_tekst,laius_tekst],i)=>
      feature(40+i,'LineString',line([10,70+i],[60,70+i]),text(kind,{telje_tyyp_tekst,laius_tekst})))),
    '102_nolv_j':collection(feature(50,'LineString',line([200,100],[200,200])),feature(51,'LineString',line([200,300],[200,220]))),
    '103_pinnavorm_j':collection(feature(52,'LineString',line([300,100],[300,200]),text('Vall')),
      feature(53,'LineString',line([320,100],[320,200]),text('Kaitsekraav')))
  }});
  assert.deepEqual(pack.missing,[]);
  assert.match(pack.credits,/^ETAK, DTM, DSM \d\d\.\d\d\.\d{4}$/);
  assert.deepEqual([pack.trees,pack.landforms,pack.canopy.cols],[[],[],100]);
  assert.deepEqual(pack.buildings.map(b=>[b[0],b[2],b[3][0],b[4]]),[[1,7,[-10,10],[]],[2,null,[40,10],[]]]);
  assert.deepEqual(pack.fences,[['Aed',[[400,100],[500,100]]]]);
  assert.deepEqual(pack.marks,[['Üksik kivi',2,[100,120]],['Torn',35,[200,220]]]);
  // Both open areas are judged as a whole: 4 trees on 3.75 ha, and 2 on 12 ha.
  assert.deepEqual(pack.areas.map(a=>[a[0],a[1].length,a[1][0][2]]),
    [['rough',2,[300,300]],['open',1,[500,300]],['sand',1,[500,410]],['water',1,[50,450]]]);
  const scatter=urls.find(u=>u.includes('305_puittaimestik_p')).match(/bbox=([^E]+),/)[1].split(',').map(Number);
  assert.ok(Math.abs(scatter[2]-gps(900,0)[0])<1e-6);
  const of=kind=>pack.lines.filter(l=>l[0]===kind).map(l=>l.slice(1));
  assert.deepEqual(of('path'),[[[[0,50],[50,50],[50,0]],null],[[[90,0],[90,60]],null]]);
  assert.deepEqual(of('road'),[[[[10,60],[60,60]],6]]);
  assert.deepEqual([of('culvert'),of('ditch'),of('stream')].map(l=>l.map(a=>[a[0][0][1],a[1]])),[[[71,1.5]],[[72,3]],[[73,null]]]);
  // Lower ground is on the right when walking north, so the second line turns round.
  assert.deepEqual(of('slope').map(a=>[a[0][0][1],a[1]]),[[100,1.4],[220,1.4]]);
  assert.equal(of('bank').length,1);
  assert.ok(Math.abs(of('bank')[0][1]-1.4)<.3,of('bank')[0][1]);
  assert.deepEqual(of('gully').map(a=>a[1]),[null]);
  assert.ok(most<=4);
  const layer=surveyLayer(area,pack,{buildings:[],trees:[],rocks:[],landmarks:[],fences:[],lines:[]});
  assert.equal(layer.landmarks.length,1);
});
test('failed, cut off and malformed layers are named, never half used',async t=>{
  const road=feature(1,'LineString',[gps(10,10),gps(90,10)],{tyyp_tekst:'Tänav',laius:5}),calls={};
  const count=(key,answer)=>()=>{calls[key]=(calls[key]||0)+1;return answer(calls[key])};
  const steps=[];
  const {pack}=await offline(t,{layers:{
    '501_tee_j':count('road',n=>n===1?new Response('',{status:503}):Response.json(collection(road))),
    '401_hoone_ka':count('cut',()=>Response.json({...collection(road),numberMatched:2})),
    '405_piire_j':count('full',()=>Response.json(collection(...Array(5000).fill(road)))),
    '102_nolv_j':()=>new Response('<ServiceExceptionReport/>'),
    '304_lage_a':()=>Response.json(collection(feature(2,'Polygon',[square(0,0,9,9)],{tyyp_tekst:'Muu lage'}),feature(3,'Polygon',[[[24,null]]])))
  }},{progress:(...step)=>steps.push(step)});
  assert.deepEqual(pack.missing,['buildings','open land','fences','slopes']);
  assert.deepEqual([pack.lines.length,pack.buildings,pack.fences,pack.areas],[1,[],[],[]]);
  assert.deepEqual(calls,{road:2,cut:1,full:1});
  assert.deepEqual(steps[0].slice(0,2),['heights',0]);
  const map=steps.filter(s=>s[0]==='map'),heights=steps.filter(s=>s[0]==='heights');
  assert.deepEqual(map.map(s=>s[1]),Array.from({length:map[0][2]+1},(_,i)=>i));
  assert.deepEqual(heights.at(-1)[1],heights.at(-1)[2]);
});
test('heights are required, and an answer outside the coverage means no survey',async t=>{
  await assert.rejects(offline(t,{terrain:()=>new Response('<ServiceException>busy</ServiceException>')}),/^Error: Ground heights could not/);
  assert.equal(fetch.mock.callCount(),2);
  t.mock.restoreAll();
  assert.equal((await offline(t,{terrain:()=>new Response('<e>Requested BBOX is outside requested coverage BBOX</e>')})).pack,null);
  t.mock.restoreAll();
  const bounds=[[60.17,24.94,1000],[59.4,28.24,2000],[56.95,24.1,500],[NaN,25,500]].map(([lat,lon,metres])=>({lat,lon,metres}));
  for(const where of bounds)assert.equal(inEstonia(where),false);
  for(const [lat,lon] of [[59.39,24.65],[57.52,26.59],[58.25,22.05],[59.376,28.19]])assert.ok(inEstonia({lat,lon,metres:2000}));
  const {pack,urls}=await offline(t,{},undefined,bounds[0]);
  assert.deepEqual([pack,urls],[null,[]]);
});
test('cancelling stops both steps with the reason of the caller',async t=>{
  for(const at of ['heights','map']){
    const stop=new AbortController(),reason=Error('stopped');
    await assert.rejects(offline(t,{},{signal:stop.signal,progress:step=>{if(step===at)stop.abort(reason)}}),e=>e===reason);
    assert.ok(fetch.mock.callCount()<=(at==='heights'?0:1));
    t.mock.restoreAll();
  }
});
test('tree heights follow the map from the south-west and leave buildings out',async t=>{
  const [east]=toGrid(area.lon,area.lat);
  const {pack}=await offline(t,{trees:e=>e>east?17.6:0,layers:{'401_hoone_ka':collection(
    feature(1,'Polygon',[square(400,100,420,120)],{tyyp_tekst:'Muu hoone',korgus_m:9}))}});
  const {cell,cols,rows,values}=pack.canopy,at=(x,z)=>values[Math.floor(z/cell)*cols+Math.floor(x/cell)];
  assert.deepEqual([cell,cols,rows,values.length],[5,100,100,10000]);
  assert.deepEqual([at(100,250),at(450,250),at(410,110),at(397,110),at(390,110)],[0,32,0,0,32]);
  t.mock.restoreAll();
  const failed=(await offline(t,{trees:null})).pack;
  assert.equal(failed.canopy,undefined);
  assert.deepEqual(failed.missing,['tree heights']);
  assert.match(failed.credits,/^ETAK, DTM \d\d/);
});
test('forest stands and springs come from the environment registers with their credit',async t=>{
  const own=(id,type,coordinates,props)=>({type:'Feature',geometry:{type,coordinates},properties:{id,...props}});
  const {pack}=await offline(t,{nature:{
    'metsaregister:eraldis':collection(own(1,'MultiPolygon',[[square(-50,100,200,300)]],{peapuuliik_kood:'MA',keskm_vanus:104,korgus:20,rpindala_1:20,rpindala_2:3}),
      own(2,'Polygon',[square(300,100,400,200)],{peapuuliik_kood:null,keskm_vanus:null})),
    'eelis:kr_allikas':collection(own(3,'Point',gps(120,130)),own(4,'Point',gps(600,130)))}});
  assert.deepEqual(pack.stands.map(s=>[s[0],s[1]]),[['MA',104]]);
  assert.ok(pack.stands[0][2][0].every(([x])=>x>=0&&x<=200));
  assert.deepEqual(pack.marks,[['Allikas',null,[120,130]]]);
  assert.match(pack.credits,/ · Kliimaministeerium · metsaregister, EELIS CC BY 4\.0$/);
  const layer=surveyLayer(area,pack,{buildings:[],trees:[],rocks:[],landmarks:[],fences:[],lines:[]});
  assert.deepEqual([layer.stands[0].species,layer.fixtures[0].kind],['MA','spring']);
  // Trunks of 23 cm that fill 20 m² of a hectare leave 21 m² for each tree.
  assert.deepEqual([layer.stands[0].room,layer.stands[0].layered],[20.8,true]);
  assert.deepEqual([standRoom(0,20),standRoom(20,0),standRoom(null,null)],[0,0,0]);
  t.mock.restoreAll();
  const failed=(await offline(t,{nature:{'metsaregister:eraldis':()=>new Response('',{status:500})}})).pack;
  assert.deepEqual([failed.missing,failed.stands],[['forest register'],undefined]);
});
test('the sea, bogs and stony ground reach the map',async t=>{
  const {pack}=await offline(t,{layers:{
    '201_meri_a':collection(feature(1,'Polygon',[square(400,0,900,500)])),
    '306_margala_a':collection(feature(2,'Polygon',[square(50,50,150,150)],{tyyp_tekst:'Raba'})),
    '306_margala_ka':collection(feature(3,'Polygon',[square(350,50,400,150)],{tyyp_tekst:'Roostik'})),
    '101_kivi_p':collection(feature(4,'Point',gps(250,300),{tyyp_tekst:'Kivine ala',korgus:0}))}});
  assert.deepEqual(pack.areas.map(a=>a[0]).sort(),['marsh','marsh','water']);
  const layer=surveyLayer(area,pack,{buildings:[],trees:[],rocks:[],landmarks:[],fences:[],lines:[]});
  assert.deepEqual([layer.rocks,layer.stony.length],[[],1]);
  assert.ok(Math.abs(layer.stony[0].x-512)<.1&&Math.abs(layer.stony[0].y-(1024-300*1024/500))<.1);
});
