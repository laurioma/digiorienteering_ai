import {along,draw} from './relief.mjs';

export const surfaces={trail:0xa78054,gravel:0xbdb29d,paved:0x626568,steps:0x94897b};
const ground=new Set(['water','rail','clearing','steep','bank','gully','culvert']);
// Drawn before the roads, so that crossings stay readable.
export function groundSymbols(c,lines,s){
  c.save();c.lineCap='butt';c.lineJoin='round';
  for(const {points,kind} of lines){
    if(kind==='clearing'){
      c.strokeStyle='#262825';c.lineWidth=.8;c.setLineDash([13,3]);
      c.beginPath();draw(c,points);c.stroke();
    }else if(kind==='rail'){
      c.strokeStyle='#201e1e';c.lineWidth=3.4*s;c.setLineDash([]);c.beginPath();draw(c,points);c.stroke();
      c.strokeStyle='#fff';c.lineWidth=1.5*s;c.setLineDash([6*s,6*s]);c.beginPath();draw(c,points);c.stroke();
    }
    c.setLineDash([]);
  }
  c.restore();
}
export function culvertSymbols(c,lines,s){
  c.save();c.strokeStyle='#1b2a33';c.lineWidth=1.3*s;c.beginPath();
  for(const {points,kind} of lines){
    if(kind!=='culvert')continue;
    for(const [p,q] of [[points[0],points[1]],[points.at(-1),points.at(-2)]]){
      const d=Math.hypot(q.x-p.x,q.y-p.y)||1,dx=(q.x-p.x)/d*s,dy=(q.y-p.y)/d*s;
      c.moveTo(p.x-dy*3-dx*1.5,p.y+dx*3-dy*1.5);c.lineTo(p.x-dy*1.7,p.y+dx*1.7);
      c.lineTo(p.x+dy*1.7,p.y-dx*1.7);c.lineTo(p.x+dy*3-dx*1.5,p.y-dx*3-dy*1.5);
    }
  }
  c.stroke();c.restore();
}
export function symbols(c,lines,fixtures){
  c.save();
  for(const {points,kind,surface,bridge} of lines){
    if(ground.has(kind))continue;
    c.strokeStyle=kind==='hedge'||kind==='tree_row'?'#34894a':'#262825';
    c.lineWidth=kind==='hedge'?5:1.6;
    c.setLineDash(kind==='tree_row'?[2,7]:kind==='cliff'?[5,2]:[]);
    if(kind==='road'){
      if(surface==='trail')c.setLineDash([6,5]);
      else if(surface==='gravel')c.setLineDash([10,4]);
      else if(surface!=='steps'&&!bridge)continue;
      c.strokeStyle=bridge?'#fff':surface==='steps'?'#eee':'#faf2dd';
      if(surface==='steps')c.setLineDash([2,4]);
    }
    c.beginPath();for(const p of points)c.lineTo(p.x,p.y);c.stroke();
  }
  c.setLineDash([]);
  for(const {x,y,kind} of fixtures){
    c.fillStyle='#242824';
    if(kind==='gate'||kind==='lift_gate'||kind==='kissing_gate'){
      c.fillStyle='white';c.fillRect(x-4,y-4,8,8);c.strokeStyle='#222';c.strokeRect(x-3,y-3,6,6);
    }else if(kind==='pole'||kind==='pylon'){
      c.fillRect(x-5,y-1,10,2);c.fillRect(x-1,y-4,2,8);
    }else if(kind==='bench'||kind==='picnic_table'){
      c.fillRect(x-4,y-2,8,2);c.fillRect(x-4,y+1,8,1);
    }else{c.beginPath();c.arc(x,y,2,0,Math.PI*2);c.fill()}
  }
  c.restore();
}

export function detailModels({world,add,box,log,crown,at,tree,obstacle,surface,rand}){
 const {width:W,height:H}=world;
 const iron=0x48525a,wood=0x975e37;
 for(const {kind,x,z} of world.fixtures||[]){
   const ground=at(x,z);
   const part=(dx,y,dz,w,h,d,color=iron,geo=box)=>add('fixture'+geo.id,geo,x+dx,ground+y,z+dz,w,h,d,color);
   const post=(h,r=.06)=>part(0,h/2,0,r,h,r,iron,log);
   switch(kind){
    case 'bench':case 'picnic_table':{
      const table=kind==='picnic_table';
      for(const side of [-1,1]){
        part(side*.72,.24,0,.09,.48,.42);
        if(table)part(0,.45,side*.73,2,.1,.3,wood);
      }
      for(let j=-1;j<=1;j++)part(0,table?.83:.48,j*(table?.26:.15),2,.08,table?.24:.13,wood);
      if(!table)part(0,.77,-.23,2,.34,.07,wood);
      break;
    }
    case 'street_lamp':
      post(5.2,.09);part(.48,5.1,0,1,.08,.08);part(1,5,0,.65,.16,.34,0xffefbf);break;
    case 'waste_basket':
      part(0,.42,0,.28,.84,.28,0x28534a,log);part(0,.86,0,.31,.06,.31,iron,log);break;
    case 'bollard':post(.86,.11);part(0,.69,0,.12,.12,.12,0xffd553,log);obstacle(x,z,.12);break;
    case 'gate':case 'kissing_gate':case 'lift_gate':
      for(const side of [-1,1])part(side*1.35,.68,0,.14,1.36,.14,0xb64932);
      break;
    case 'shelter':
      for(const side of [-1,1])part(side*1.4,1.2,-.55,.09,2.4,.09);
      part(0,2.4,0,3.2,.14,1.7);part(0,.5,-.35,2.8,.12,.42,wood);break;
    case 'pylon':case 'pole':{
      const large=kind==='pylon',h=large?18:8;
      post(h,large?.32:.14);
      part(0,h-.3,0,large?7:2.5,.23,.22);
      if(large){
        for(const side of [-1,1])for(const depth of [-1,1])
          part(side*1.15,h/2,depth*.75,.16,h,.16);
        for(let y=0;y<18;y+=3){
          part(0,y,0,2.5,.14,1.6);
          for(const side of [-1,1])for(const depth of [-1,1])
            add('brace',box,x,ground+y+1.5,z+depth*.75,.1,3.78,.1,iron,0,side*.654);
        }
      }
      obstacle(x,z,.28);break;
    }
    case 'stop':case 'sign':case 'bus_stop':case 'guidepost':
      post(2.4);part(0,2.12,0,kind==='guidepost'?1.25:.58,.51,.08,
        kind==='stop'?0xbd3024:kind==='guidepost'?wood:0x215b9c);
      part(0,2.12,.05,.38,.1,.04,0xffffff);break;
   }
 }
 const wires=[];
 for(const {kind,points} of world.details||[]){
   for(let i=1;i<points.length;i++){
     const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz);
     if(!L)continue;
     if(kind==='line'||kind==='minor_line'){
       const h=kind==='line'?17.7:7.7;
       for(const offset of [-1,0,1]){
         let prev;
         for(let j=0;j<=12;j++){
           const t=j/12;
           const p=[a.x+t*dx+offset,at(a.x,a.z)*(1-t)+at(b.x,b.z)*t+h-Math.min(L*.025,3)*4*t*(1-t),-a.z-t*dz];
           if(prev)wires.push(...prev,...p);
           prev=p;
         }
       }
     }else if(kind==='rail')track(a,b,dx,dz,L);
     else if(kind==='hedge'||kind==='tree_row'){
       const n=Math.ceil(L/(kind==='hedge'?1:6));
       for(let j=0;j<n;j++){
         const x=a.x+dx*j/n,z=a.z+dz*j/n;
         if(kind==='hedge')add('hedge',crown,x,at(x,z)+.72,z,.82,1,.82,0x446235);
         else if(!world.elevation)tree({x,z,height:8,crown:4});
       }
     }
   }
   if(kind==='culvert'&&points.length>1)for(const [p,q] of [[points[0],points[1]],[points.at(-1),points.at(-2)]]){
     // A short pipe end facing out of the bank. It never blocks the runner.
     const angle=Math.atan2(q.z-p.z,q.x-p.x),y=at(p.x,p.z)+.12;
     add('pipe',log,p.x,y,p.z,.36,.7,.36,0x8d8b84,angle,Math.PI/2);
     add('pipeMouth',log,p.x,y,p.z,.28,.72,.28,0x1d2220,angle,Math.PI/2);
   }
 }
 // Track on ballast, following the terrain in short lengths.
 function track(a,b,dx,dz,L){
   const angle=Math.atan2(dz,dx),n=Math.ceil(L/3),step=L/n,ties=Math.max(1,Math.round(step/.75));
   for(let j=0;j<n;j++){
     const place=t=>[a.x+dx*t,a.z+dz*t];
     const [u,v]=place(j/n),[p,q]=place((j+1)/n),[x,z]=place((j+.5)/n);
     const low=at(u,v),high=at(p,q),y=(low+high)/2,tilt=Math.atan2(high-low,step),length=Math.hypot(step,high-low)+.04;
     add('ballast',box,x,y+.02,z,length,.2,2.9,0x8b8780,angle,tilt);
     for(let i=0;i<ties;i++){
       const t=(j+(i+.5)/ties)/n,[s,w]=place(t);
       add('sleeper',box,s,low+(high-low)*(i+.5)/ties+.14,w,.24,.12,2.6,0x6d6459,angle,tilt);
     }
     for(const side of [-1,1])
       add('track',box,x+side*.76*dz/L,y+.27,z-side*.76*dx/L,length,.14,.07,0x7a6a60,angle,tilt);
   }
 }
 // Decorative growth only on mapped vegetation, outside road and water cells.
 // Where a canopy model exists it decides how much light reaches the ground:
 // thickets and gaps are lush, tall closed stands are nearly bare.
 const {canopy,ground:floor}=world;
 const cover=(x,z)=>{
   const u=Math.min(canopy.cols-1,Math.floor(x/canopy.cell)),v=Math.min(canopy.rows-1,Math.floor(z/canopy.cell));
   const h=canopy.values[v*canopy.cols+u];
   return h<2?.13:h<=6?.34:h<=12?.12:h<=18?.06:.035;
 };
 const bare=(x,z)=>{
   const type=floor.values[Math.min(floor.rows-1,Math.floor(z/H*floor.rows))*floor.cols+Math.min(floor.cols-1,Math.floor(x/W*floor.cols))];
   return type>=3;
 };
 for(let i=0;i<Math.min(28000,W*H/12);i++){
   const x=rand()*W,z=rand()*H,type=surface(x,z);
   if(type!==2&&type!==3&&!(type===0&&rand()<(canopy?cover(x,z):.08)))continue;
   if(floor&&bare(x,z))continue;
   const h=(type===3?1.2:.46)*(.5+rand());
   add('growth',crown,x,at(x,z)+h*.35,z,h*.78,h*.68,h*.71,rand()<.5?0x537838:0x698844);
 }
 return wires;
}
