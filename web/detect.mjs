// Interpret print colours as a rough land-cover mask. Never infer heights from ink.
const defaults = ['#ffffff','#ffcb50','#bfe4af','#4db348','#00aeef','#231f20'];

// Zhang-Suen parallel thinning. Encode the two deletion rules for all possible
// neighbourhoods once, then visit only the candidate ink pixels.
const thinning = new Uint8Array(256);
for (let key=0; key<256; key++) {
  let neighbours=0, rises=0;
  for (let k=0;k<8;k++) {
    if (key & (1<<k)) {
      neighbours++;
      if (!(key & (1<<((k+1)%8)))) rises++;
    }
  }
  if (neighbours<2 || neighbours>6 || rises!==1) continue;
  const n=key&1,e=key&4,s=key&16,w=key&64;
  if (!(n&&e&&s) && !(e&&s&&w)) thinning[key]|=1;
  if (!(n&&e&&w) && !(n&&s&&w)) thinning[key]|=2;
}

function trails(mask,w,h,labels,inkCount) {
  // A photograph or a dark image can have millions of black speckles.
  if (!inkCount || inkCount > w*h*0.2) return [];
  const ink=new Int32Array(inkCount), drop=new Int32Array(inkCount);
  let count=0;
  for (let i=0;i<mask.length;i++) if (mask[i]) ink[count++]=i;
  for (let round=0;round<4;round++) {
    let changes=0;
    for (let step=1;step<=2;step++) {
      let nd=0;
      for (let k=0;k<count;k++) {
        const i=ink[k];
        if (!mask[i]) continue;
        const key=mask[i-w]|mask[i-w+1]<<1|mask[i+1]<<2|mask[i+w+1]<<3|
          mask[i+w]<<4|mask[i+w-1]<<5|mask[i-1]<<6|mask[i-w-1]<<7;
        if (thinning[key]&step) drop[nd++]=i;
      }
      changes+=nd;
      for (let k=0;k<nd;k++) mask[drop[k]]=0;
    }
    if (!changes) break;
  }
  const offsets=[-w,1,w,-1,1-w,w+1,w-1,-w-1];
  const maxGap=Math.max(9,Math.round(Math.max(w,h)/140));
  const minRun=Math.max(12,Math.ceil(Math.max(w,h)/70));
  const lines=[];
  let budget=1800000;
  // Follow each pixel once, starting at an endpoint when possible. At a break
  // search a narrow cone along the last dash for another collinear dash.
  for (let pass=0;pass<2;pass++) {
    for (let k=0;k<count && budget>0;k++) {
      let i=ink[k];
      if (!mask[i]) continue;
      if (!pass) {
        let n=0;
        for (const d of offsets) n+=mask[i+d];
        if (n>1) continue;
      }
      const line=[];
      let hits=0;
      while (i>=0 && budget>0) {
        mask[i]=0;
        const x=i%w,y=(i/w)|0;
        line.push(i);
        hits++;
        const last=line[Math.max(0,line.length-6)];
        const dx=x-last%w,dy=y-((last/w)|0),len=Math.hypot(dx,dy);
        let next=-1,score=-1;
        for (const d of offsets) {
          if (!mask[i+d]) continue;
          const vx=(i+d)%w-x,vy=(((i+d)/w)|0)-y;
          const dot=(vx*dx+vy*dy)/Math.hypot(vx,vy);
          if (dot>score) { next=i+d; score=dot; }
        }
        if (next<0 && len>=1.8) {
          search: for (let step=2;step<=maxGap;step++) {
            for (const lateral of [0,1,-1,2,-2]) {
              if (Math.abs(lateral)>step*.42) continue;
              const a=x+Math.round((step*dx-lateral*dy)/len);
              const b=y+Math.round((step*dy+lateral*dx)/len);
              budget--;
              if (a<1||b<1||a>=w-1||b>=h-1||!mask[a+b*w]) continue;
              next=a+b*w;
              const travel=Math.max(Math.abs(a-x),Math.abs(b-y));
              for (let t=1;t<travel;t++)
                line.push(Math.round(x+(a-x)*t/travel)+Math.round(y+(b-y)*t/travel)*w);
              break search;
            }
          }
        }
        i=next;
      }
      if (line.length<minRun || hits<line.length*.38) continue;
      // Reject small loops and letter-like strokes that curl up on themselves.
      let reach=0;
      const start=line[0];
      for (const p of line)
        reach=Math.max(reach,Math.hypot(p%w-start%w,((p/w)|0)-((start/w)|0)));
      if (reach<minRun*.8 || (line.length<minRun*3 && reach<line.length*.55)) continue;
      lines.push(line);
    }
  }
  lines.sort((a,b)=>b.length-a.length);
  const result=[];
  let remaining=24000;
  for (const line of lines.slice(0,800)) {
    if (remaining < Math.ceil(line.length/3)+1) break;
    const points=[];
    for (let n=0;n<line.length;n++) {
      const i=line[n];
      labels[i]=5;
      if (!(n%3) || n===line.length-1) {
        points.push({x:i%w,y:(i/w)|0});
        remaining--;
      }
    }
    result.push(points);
  }
  return result;
}

export function detect({width:w,height:h,data}) {
  const size=w*h;
  if (![w,h].every(n=>Number.isInteger(n)&&n>=1&&n<=1600) || data.length!==size*4)
    throw new RangeError('Expected RGBA pixels up to 1600 × 1600');
  // Estimate scanner tint from bright paper and the strength of the green ink.
  let sr=0,sg=0,sb=0,paper=0,greens=0;
  const histogram=new Uint32Array(256);
  for (let i=0;i<data.length;i+=4) {
    if (data[i+3]<180) continue;
    const r=data[i],g=data[i+1],b=data[i+2];
    if (Math.min(r,g,b)>208 && Math.max(r,g,b)-Math.min(r,g,b)<26) {
      sr+=r; sg+=g; sb+=b; paper++;
    }
    if (g-r>20 && g-b>12) { histogram[g-r]++; greens++; }
  }
  let peak=0;
  for (let n=0;n<greens*.95;peak++) n+=histogram[peak];
  const dense=Math.max(53,Math.min(89,peak*.65));
  const red=paper ? (sg-sr)/paper : 0, blue=paper ? (sg-sb)/paper : 0;
  const raw=new Uint8Array(size),mask=new Uint8Array(size),labels=new Uint8Array(size);
  const bins=new Uint32Array(6*4096), samples=new Uint32Array(6*4096);
  let ink=0;
  for (let i=0;i<size;i++) {
    const j=i*4;
    if (data[j+3]<100) continue;
    const r=data[j]+red,g=data[j+1],b=data[j+2]+blue;
    let c=6; // obscured terrain, including brown contours and purple course ink
    if (g-r>17 && g-b>10 && g>55) c=g-r>=dense ? 3 : 2;
    else if (g-r>20 && b-r>31 && b>=g-8 && g>93 && b-g<1.6*(g-r)) c=4;
    else if (r>180 && g>146 && g-b>30 && (r-g)<.82*(g-b)) c=1;
    else if (Math.max(r,g,b)-Math.min(r,g,b)<30 && g<172) {
      c=5;
      if (i>w && i<size-w && i%w>0 && i%w<w-1) {mask[i]=1;ink++;}
    } else if (Math.min(r,g,b)>190) c=0;
    raw[i]=c;
    if (c<6) {
      const bin=c*4096+(data[j]>>4)*256+(g>>4)*16+(data[j+2]>>4);
      bins[bin]++;
      samples[bin]=(data[j]<<16)+(g<<8)+data[j+2];
    }
  }
  const palette=defaults.map((fallback,c)=>{
    let best=c*4096;
    for (let n=best+1;n<(c+1)*4096;n++) if (bins[n]>bins[best]) best=n;
    return bins[best] ? '#'+samples[best].toString(16).padStart(6,'0') : fallback;
  });
  // Suppress isolated colour noise and fill narrow overprinted lines from
  // neighbouring land cover. Keep narrow blue streams when connected.
  const votes=new Uint8Array(7);
  for (let i=0;i<size;i++) {
    const c=raw[i];
    if (c===0) continue;
    const x=i%w,y=(i/w)|0,radius=c>=5 ? 2 : 1;
    votes.fill(0);
    for(let b=Math.max(0,y-radius);b<=Math.min(h-1,y+radius);b++)
      for(let a=Math.max(0,x-radius);a<=Math.min(w-1,x+radius);a++) votes[raw[b*w+a]]++;
    let winner=0;
    for(let j=1;j<=4;j++) if(votes[j]>votes[winner]) winner=j;
    if (c===4 && votes[4]>=2) labels[i]=4;
    else if (votes[winner]>=2) labels[i]=winner;
  }
  const paths=trails(mask,w,h,labels,ink);
  return {labels,paths,palette};
}
