import {gzipSync,gunzipSync,strToU8,strFromU8} from 'fflate';

export function track(){
 let points,splits,spacing,distance,here;
 // Call for every step: the distance covers movement that the thinned points leave out.
 function add(x,z,t,force=false){
  distance+=Math.hypot(x-here.x,z-here.z);here={x,z};
  const last=points.at(-1);
  if(!force&&Math.hypot(x-last.x,z-last.z)<spacing)return;
  if(points.length===8192){
   points=points.filter((_,i)=>i%2===0);spacing*=2;
  }
  points.push({x,z,t});
 }
 function finish(elapsed){
  points.at(-1).t=elapsed;splits.push(elapsed);
  // One slow frame can punch several controls at the same clock time.
  for(let i=splits.length-2;i>=0&&splits[i]>=splits[i+1];i--)splits[i]=splits[i+1]-1;
 }
 function reset(x,z){points=[{x,z,t:0}];splits=[];spacing=.5;distance=0;here={x,z}}
 reset(0,0);
 return {add,finish,reset,split(t){splits.push(t)},
  get points(){return points},get splits(){return splits},get distance(){return distance}};
}

export function trackPath(points,height){
 return points.map(({x,z},i)=>(i?'L':'M')+x+' '+(height-z)).join(' ');
}

// Byte 0 is the format version. Then x, z and time of each point, in decimetres and
// tenths of a second, as zigzag varint differences from the point before.
export function encodeTrack(points){
 const bytes=[1];
 let last=[0,0,0];
 for(const {x,z,t} of points){
  const next=[x*10,z*10,t/100].map(Math.round);
  next.forEach((v,i)=>{
   let d=v-last[i];
   for(d=d<0?-2*d-1:2*d;d>127;d>>>=7)bytes.push(d&127|128);
   bytes.push(d);
  });
  last=next;
 }
 return btoa(strFromU8(gzipSync(Uint8Array.from(bytes),{mtime:0}),true));
}
export function decodeTrack(text){
 const packed=strToU8(atob(text),true);
 // The last four bytes give the unpacked size, which fflate never exceeds. A real
 // track of 8192 points stays far below this. A forged one could fill the memory.
 if(packed.length<18||new DataView(packed.buffer,packed.byteOffset+packed.length-4).getUint32(0,true)>200000)throw Error('Unusable track');
 const bytes=gunzipSync(packed),points=[],last=[0,0,0];
 if(bytes[0]!==1)throw Error('Unknown track format');
 for(let at=1;at<bytes.length;){
  for(let i=0;i<3;i++){
   let d=0,shift=0,byte;
   do{
    byte=bytes[at++];
    if(byte===undefined||shift>28)throw Error('Damaged track');
    d|=(byte&127)<<shift;shift+=7;
   }while(byte>127);
   d>>>=0;last[i]+=d%2?-(d+1)/2:d/2;
  }
  points.push({x:last[0]/10,z:last[1]/10,t:last[2]*100});
 }
 return points;
}
// A stored track that belongs on this map, or undefined. Stored values are rounded.
export function readTrack(text,{width,height},elapsed){
 let points;
 try{points=decodeTrack(text)}catch{return}
 const inside=(v,size)=>v>=-1&&v<=size+1;
 if(points.length&&points.length<=8192&&points.every((p,i)=>inside(p.x,width)&&inside(p.z,height)
  &&p.t>=(points[i-1]?.t??0)&&p.t<=elapsed+100))return points;
}
