// The one place for map symbols: colours, sizes and drawing order.
// ISSprOM 2019-2 applies to 500 m sheets, ISOM 2017-2 to wider ones, both in
// Revision 6 (January 2024). Colours follow the IOF colour definitions, Revision 4.
export const palette={
  white:'#ffffff',black:'#1d1d1b',grey:'#9d9d9c',
  yellow:'#fcc246',paleYellow:'#ffe0a9',green:'#31aa47',midGreen:'#9bcb90',paleGreen:'#d1e6ca',olive:'#b1a61b',
  brown:'#b95920',midBrown:'#e1a57a',paleBrown:'#eec19e',blue:'#009fe3',purple:'#b10076'
};
const {white,black,grey,yellow,paleYellow,green,midGreen,paleGreen,olive,brown,midBrown,paleBrown,blue}=palette;

// Print scale and pixels per specification millimetre on the 1024 pixel sheet.
// ISOM sizes are defined at 1:15 000 and grow with the map at 1:10 000.
export function sheet(metres){
  const sprint=metres<=500,scale=sprint?4000:metres<=1000?10000:15000;
  return {sprint,scale,mm:1024/metres*(sprint?4:15),interval:metres>1000?5:2.5};
}

// Sizes are specification millimetres. A pair is [ISSprOM, ISOM]. `min` is the
// thinnest line that stays legible on the sheet, in pixels.
// area: colour, screen (dots or lines on top), outline.
// line: width, dash, edge (a casing inside the width; toScale widens it to the
//   real width), tags and beads along the line. Tags are on the right-hand side.
// point: a path in ISOM millimetres, enlarged by `size`, filled unless `pen` is set.
const thin=1.2,passable=1.5,blocking=2.2,full=2*Math.PI;
const enlarged=[1.5,1];
export const symbols={
  // Land cover
  401:{area:yellow},
  402:{screen:{colour:white,dots:[.6,.4],spacing:[.75,.7]}},
  403:{area:paleYellow},
  404:{area:paleYellow,screen:{colour:white,dots:[.7,.5],spacing:[1,.8]}},
  405:{area:white},
  406:{area:paleGreen},
  408:{area:midGreen},
  412:{area:yellow,screen:{colour:black,dots:.2,spacing:.8}},
  213:{area:paleYellow,screen:{colour:black,dots:[.18,.16],spacing:[.5,.45]}},
  308:{screen:{colour:blue,lines:[.12,.1],spacing:[.38,.3]}},
  520:{area:olive,outline:{colour:black,width:[.1,0]}},
  501:{area:[paleBrown,midBrown],outline:{colour:black,width:.1}},
  301:{area:blue,outline:{colour:black,width:[.18,.12]}},
  // Water lines
  '301.line':{width:[.8,.6],toScale:true,colour:blue,edge:{colour:black,width:[.18,.12]}},
  304:{width:.3,colour:blue,min:passable},
  305:{width:[.21,.18],colour:blue,min:passable},
  312:{colour:blue,size:enlarged,pen:.2,point:c=>c.arc(0,.1,.38,Math.PI,full)},
  // Landforms
  101:{width:[.21,.14],colour:brown,min:thin},
  '101.1':{width:[.21,.14],colour:brown,min:thin,length:[.75,.4]},
  102:{width:[.3,.25],colour:brown,min:thin},
  103:{width:[.15,.1],colour:brown,min:thin,dash:[[3,.3],[2,.2]]},
  104:{width:[.27,.25],colour:brown,min:thin,tags:{length:[.75,.4],width:[.21,.14],spacing:[.75,.5]}},
  105:{width:[.27,.18],colour:brown,min:thin,beads:{size:[.7,.45],spacing:[3.75,2]}},
  107:{width:[.37,.25],colour:brown,min:thin,taper:.75},
  108:{colour:brown,beads:{size:[.37,.25],spacing:[.6,.45]}},
  109:{colour:brown,size:enlarged,point:c=>c.arc(0,0,.25,0,full)},
  110:{colour:brown,size:enlarged,point:c=>c.ellipse(0,0,.4,.2,0,0,full)},
  111:{colour:brown,size:enlarged,pen:.18,point:c=>c.ellipse(0,-.2,.4,.4,0,0,Math.PI)},
  // Rock
  201:{width:[.5,.35],colour:black,min:blocking,tags:{length:[.75,.4],width:[.18,.12],spacing:[.75,.5]}},
  202:{width:[.3,.25],colour:black,min:passable,tags:{length:[.75,.4],width:[.18,.12],spacing:[.75,.5]}},
  204:{colour:black,size:enlarged,point:c=>c.arc(0,0,.2,0,full)},
  205:{colour:black,size:enlarged,point:c=>c.arc(0,0,.3,0,full)},
  210:{colour:black,size:enlarged,point:c=>c.arc(0,0,.1,0,full)},
  207:{colour:black,size:enlarged,point:c=>{c.moveTo(-.4,.35);c.lineTo(.4,.35);c.lineTo(0,-.35)}},
  // Vegetation
  410:{width:.25,colour:green,min:blocking},
  418:{colour:green,size:[1.33,1],point:c=>{c.arc(0,0,.3,0,full);c.moveTo(.1,0);c.arc(0,0,.1,0,full,true)}},
  // Roads and paths. The .s variants are ISSprOM only, where width is to scale.
  502:{width:.58,toScale:true,colour:midBrown,min:4.5,edge:{colour:black,width:.14}},
  '501.wide.s':{width:.6,toScale:true,colour:midBrown,edge:{colour:black,width:.1}},
  '501.s':{width:.55,toScale:true,colour:paleBrown,edge:{colour:black,width:.1}},
  '505.s':{width:.55,toScale:true,colour:paleBrown,edge:{colour:black,width:.12,dash:[2,.25]}},
  503:{width:.35,colour:black,min:passable},
  504:{width:.35,colour:black,min:passable,dash:[3,.25]},
  505:{width:.25,colour:black,min:passable,dash:[2,.25]},
  506:{width:[.27,.18],colour:black,min:1.4,dash:[[1.5,.37],[1,.25]]},
  507:{width:[.27,.18],colour:black,min:1.4,dash:[[1.5,.37,1.5,1.5],[1,.25,1,.8]]},
  508:{width:[.21,.14],colour:black,min:thin,dash:[[4.5,.75],[2,.25]]},
  509:{width:.55,colour:white,edge:{colour:black,width:.1},rungs:{colour:black,dash:[1.5,1]}},
  512:{width:[.18,.14],colour:black,min:thin,brackets:[.6,.45]},
  532:{width:[.8,.6],colour:white,edge:{colour:black,width:.1},steps:{width:.1,spacing:.35}},
  // Man-made
  510:{width:.14,colour:black,min:thin},
  '510.pole':{colour:black,size:enlarged,pen:.14,point:c=>{c.moveTo(-.4,0);c.lineTo(.4,0)}},
  511:{width:.14,colour:black,min:thin,twin:.4},
  513:{width:[.21,.14],colour:black,min:passable,beads:{size:[.6,.4],spacing:[3.75,2]}},
  515:{width:[.4,.25],colour:black,min:blocking,beads:[null,{size:.6,spacing:3,pair:.9}]},
  516:{width:[.21,.14],colour:black,min:passable,tags:{length:[.75,.4],width:[.21,.14],spacing:[3.75,2],angle:Math.PI/3}},
  518:{width:[.4,.25],colour:black,min:blocking,tags:{length:[.75,.4],width:[.21,.14],spacing:[3.75,2.5],angle:Math.PI/3,pair:[.9,.6]}},
  519:{colour:black,size:[1.5,1],pen:.18,opening:.6,point:c=>{for(const x of [-.3,.3]){c.moveTo(x,-.5);c.lineTo(x,.5)}}},
  521:{area:[grey,black],outline:{colour:black,width:.14}},
  '521.large':{area:grey,outline:{colour:black,width:[.14,.2]}},
  524:{colour:black,size:enlarged,point:c=>{c.arc(0,0,.4,0,full);c.rect(-.7,-.07,1.4,.14);c.rect(-.07,-.7,.14,1.4)}},
  601:{width:[.14,.1],colour:blue,min:1}
};
// Bottom to top. Land cover keeps the order in which it is listed, because the
// source decides what lies on top. Roads in one group share their casing, so
// junctions stay open. The course goes between the two lists.
export const baseOrder=['cover','402','308','521.large','301.line',['505.s','501.s','501.wide.s','502']];
export const inkOrder=['101','101.1','102','103','105','104','107','108','305','304','601',
  '410','418','312','109','110','111',
  '508','507','506','505','504','503','532','512','509','510','511','510.pole','521',
  '202','201','513','516','515','518','519','210','204','205','207','524'];

const cache=new Map();
// Resolve a symbol for one sheet: every pair becomes a single value.
export function symbol(id,metres){
  const column=metres<=500?0:1,key=id+'/'+column;
  const resolve=(v,name)=>{
    if(Array.isArray(v))return name==='dash'?Array.isArray(v[0])?v[column]:v:resolve(v[column]);
    return v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,resolve(x,k)])):v;
  };
  if(!cache.has(key))cache.set(key,resolve(symbols[id]));
  return cache.get(key);
}
// Line width in sheet pixels.
export function lineWidth(id,metres){
  const s=symbol(id,metres);
  return Math.max(s.min||0,s.width*sheet(metres).mm);
}
