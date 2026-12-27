import {gzipSync,strToU8,gunzipSync,strFromU8} from 'fflate';

export async function record(id,name,image,world){
  world.name=name;
  const thumbnail=document.createElement('canvas');
  thumbnail.width=thumbnail.height=440;
  const source=new Image();
  source.src='data:image/png;base64,'+image;
  await source.decode();
  thumbnail.getContext('2d').drawImage(source,0,0,440,440);
  const route=[world.spawn,...world.controls];
  const distance=Math.round(world.controls.reduce((d,p,i)=>d+Math.hypot(p.x-route[i].x,p.z-route[i].z),0));
  return {id,name,distance,controls:world.controls.length-1,thumb:thumbnail.toDataURL('image/jpeg',.82).split(',')[1],
    payload:pack({image,world})};
}
export const pack=content=>strFromU8(gzipSync(strToU8(JSON.stringify(content))),true);
export function unpack(payload){
  return JSON.parse(strFromU8(gunzipSync(strToU8(payload,true))));
}
// The path of the map browser, also seen from Fieldwork one folder below.
export const homePath=()=>new URL(location.pathname.endsWith('/studio/')?'../':'./',location.href).pathname;
// What Fieldwork needs to make a new version of a published course.
export const updateKey=()=>'update:'+homePath();
async function access(method,...args){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('orienteering:'+homePath(),1);
    req.onupgradeneeded=()=>req.result.createObjectStore('maps',{keyPath:'id'});
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(req.result);
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('maps',method==='getAll'?'readonly':'readwrite');
      const req=tx.objectStore('maps')[method](...args);
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close()}
}
export const saveMap=map=>access('put',{...map,created:Date.now()});
export const listMaps=()=>access('getAll');
export const removeMap=id=>access('delete',id);
