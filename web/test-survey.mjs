import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {osmLayer} from './osm.mjs';
import {surveyLayer} from './survey.mjs';

const read=file=>readFileSync(new URL(file,import.meta.url));
test('Nõmme uses ground heights, surveyed trees and matched structures',()=>{
    const pack=JSON.parse(gunzipSync(read('nomme.gz')));
    const [lat,lon,metres]=pack.area,area={lat,lon,metres};
    const osm=osmLayer(area,JSON.parse(read('nomme.json')));
    const layer=surveyLayer(area,pack,osm);
    assert.equal(layer.elevation.values.length,501*501);
    assert.equal(layer.elevation.values[0],pack.cm[0]/100);
    assert.ok(layer.trees.length>2000);
    assert.ok(layer.trees.some(t=>t.conifer)&&layer.trees.some(t=>!t.conifer));
    assert.ok(layer.trees.every(p=>p.x>=0&&p.x<=1024&&p.y>=0&&p.y<=1024&&p.crown>0));
    assert.ok(layer.fences.length);
    assert.ok(layer.buildings.some(b=>b.faces.length));
    assert.equal(osm.buildings.length,0);
    assert.throws(()=>surveyLayer({...area,lat:lat+.01},pack,osm));
});
test('fences, walls and towers are available even without national data',()=>{
  const area={lat:59,lon:24,metres:500};
  const geometry=[{lat:59,lon:23.999},{lat:59,lon:24.001}];
  const layer=osmLayer(area,{elements:[
    {type:'way',geometry,tags:{barrier:'fence'}},
    {type:'way',geometry,tags:{barrier:'wall'}},
    {type:'node',lat:59,lon:24,tags:{man_made:'tower',height:'22'}}
  ]});
  assert.equal(layer.fences.length,2);
  assert.equal(layer.landmarks[0].height,22);
});

test('Nõmme keskus custom areas retain real relief and surveyed trees',async()=>{
    const {cropSurvey}=await import('./keskus.mjs');
    const data=JSON.parse(gunzipSync(read('nomme-keskus.gz')));
    for(const metres of [500,1000,2000]){
        const area={lat:59.39038,lon:24.67894,metres};
        const pack=cropSurvey(area,data);
        const layer=surveyLayer(area,pack,{buildings:[],trees:[],rocks:[],landmarks:[],fences:[]});
        const n=Math.sqrt(pack.cm.length),half=(n-1)/2;
        assert.equal(n,metres===2000?1001:501);
        assert.equal(pack.cm[half*n+half],data.cm[525*1051+525]);
        assert.ok(layer.trees.length>500);
        assert.ok(Math.max(...pack.cm.slice(0,50000))>0);
        const relief=pack.cm.reduce((a,b)=>Math.max(a,b))-pack.cm.reduce((a,b)=>Math.min(a,b));
        assert.ok(relief>1000);
        console.log(metres,relief/100,layer.trees.length);
    }
    assert.equal(cropSurvey({lat:59.40,lon:24.68,metres:1000},data),null);
});
