import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
import {queryFor,endpoint,validate} from './osm.mjs';
const extracts=new Map();
const script=fileURLToPath(new URL('../tools/estonia.py',import.meta.url));
const cache=new URL('../Builds/fieldwork/region.db',import.meta.url);
const venv=fileURLToPath(new URL(process.platform==='win32'?'../.venv/Scripts/python.exe':'../.venv/bin/python',import.meta.url));
let running=false;
async function extract(query){
  const res=await fetch(endpoint+encodeURIComponent(query),{headers:{
    'User-Agent':'FieldworkOrienteering/0.1 (https://github.com/laurioma/digiorienteering_ai)',
    Accept:'application/json'
  },redirect:'error',signal:AbortSignal.timeout(25000)});
  if(!res.ok)throw Error('Overpass unavailable');
  const data=await res.json();
  validate(data);
  return JSON.stringify(data);
}
createServer(async(req,res)=>{
  function fail(code){res.writeHead(code);res.end()}
  if(req.method!=='GET'||req.headers.host!=='127.0.0.1:5181'||req.headers['sec-fetch-site']==='cross-site')return fail(403);
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  const path=req.url.split('?')[0];
  if(path==='/studio/nomme-keskus.gz'){
    try {return res.end(await readFile(new URL('./nomme-keskus.gz',import.meta.url)))}
    catch{return fail(404)}
  }
  const page={'/':'../Builds/Home.html','/studio/':'../Fieldwork.html','/admin/':'../Builds/Admin.html'}[path];
  if(page){
    try{
      const studio=await readFile(new URL(page,import.meta.url));
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
      return res.end(studio);
    }catch{return fail(500)}
  }
  const regional=req.url.startsWith('/survey?');
  if(!regional&&!req.url.startsWith('/osm?'))return fail(404);
  const params=new URLSearchParams(req.url.slice(regional?8:5));
  const coords=['lat','lon','metres'].map(k=>Number(params.get(k)??NaN));
  let query;
  try{
    query=queryFor(...coords);
  }catch{return fail(400)}
  if(regional){
    if(!existsSync(cache)||coords[0]<59.366||coords[0]>59.4||coords[1]<24.56||coords[1]>24.706)return fail(204);
    if(running)return fail(503);
    running=true;
    try{
      const python=process.env.FIELDWORK_PYTHON||(existsSync(venv)?venv:'python');
      const {stdout}=await promisify(execFile)(python,[script,...coords.map(String)],{
        encoding:'buffer',timeout:28000,maxBuffer:32*1024*1024,windowsHide:true
      });
      res.writeHead(200,{'Content-Type':'application/json','Content-Encoding':'gzip','Cache-Control':'private, max-age=3600'});
      return res.end(stdout);
    }catch(e){console.warn('Survey query failed:',e.message);return fail(503)}
    finally{running=false}
  }
  try{
    if(!extracts.has(query)){
      if(extracts.size>=8)extracts.delete(extracts.keys().next().value);
      extracts.set(query,extract(query));
    }
    const json=await extracts.get(query);
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'private, max-age=3600'});
    res.end(json);
  }catch{extracts.delete(query);fail(502)}
}).listen(5181,'127.0.0.1',()=>console.log('Open http://127.0.0.1:5181/ for Fieldwork'));
