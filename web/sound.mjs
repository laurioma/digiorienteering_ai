// Everything is synthesised, so sound adds no downloads. Nothing plays before a tap or click.
// Filter, sharpness, strength and length in seconds of one step on each ground class:
// forest, grass, rough, sand, water, paved, gravel, dirt, yard, bog.
const steps=[[900,.7,.5,.11],[620,.6,.4,.12],[1300,.6,.55,.14],[1700,.5,.4,.13],[800,.9,.9,.2],[1900,1.3,.42,.05],[2600,.7,.6,.12],[760,.9,.5,.09],[900,.8,.45,.09],[520,.8,.75,.19]];
const snowStep=[3100,1.1,.5,.17];
// Snow covers natural ground. Paths are trodden and sound as in summer.
export const stepSound=(ground,snow)=>snow&&(ground<4||ground>=8)?snowStep:steps[ground]||steps[0];
// Distance covered since the last step. Runners take longer strides when they are faster.
export function pacer(){
 let run=0;
 return (metres,kmh)=>{
  run+=metres;
  const stride=1+Math.min(60,kmh)*.045;
  if(run<stride)return false;
  run%=stride;return true;
 };
}
export function soundscape(){
 let ctx,out,noise,wind,on=false,next=0,left=false;
 function begin(){
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)return;
  ctx=new Audio();out=ctx.createGain();out.gain.value=0;
  const limit=ctx.createDynamicsCompressor();out.connect(limit).connect(ctx.destination);
  noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);
  const data=noise.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  // Wind: filtered noise whose strength two slow waves change.
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
  source.buffer=noise;source.loop=true;filter.type='lowpass';filter.frequency.value=420;filter.Q.value=.4;
  wind=ctx.createGain();wind.gain.value=.05;
  for(const [rate,depth] of [[.07,.022],[.19,.012]]){
   const wave=ctx.createOscillator(),amount=ctx.createGain();
   wave.frequency.value=rate;amount.gain.value=depth;wave.connect(amount).connect(wind.gain);wave.start();
  }
  source.connect(filter).connect(wind).connect(out);source.start();
 }
 function set(value){
  on=value;
  if(on&&!ctx)begin();
  if(!ctx)return;
  if(on)ctx.resume?.();
  out.gain.setTargetAtTime(on?.4:0,ctx.currentTime,.15);
  if(!on)setTimeout(()=>{if(!on)ctx.suspend?.()},900);
 }
 function burst([frequency,q,gain,length],pan=0,when=ctx.currentTime){
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),level=ctx.createGain(),dull=ctx.createBiquadFilter();
  // The second filter and the slow start take the hiss and the click out of a step.
  dull.type='lowpass';dull.frequency.value=1700;
  source.buffer=noise;filter.type='bandpass';filter.frequency.value=frequency*(.85+.3*Math.random());filter.Q.value=q;
  level.gain.setValueAtTime(0,when);level.gain.linearRampToValueAtTime(gain*(.45+.25*Math.random()),when+.028);level.gain.exponentialRampToValueAtTime(.001,when+length);
  let end=source.connect(filter).connect(dull).connect(level);
  if(ctx.createStereoPanner){const side=ctx.createStereoPanner();side.pan.value=pan;end=end.connect(side)}
  end.connect(out);source.start(when,Math.random()*3,length+.05);
 }
 function tone(from,to,start,length,gain,pan){
  const voice=ctx.createOscillator(),level=ctx.createGain();
  voice.type='sine';voice.frequency.setValueAtTime(from,start);voice.frequency.exponentialRampToValueAtTime(to,start+length);
  level.gain.setValueAtTime(0,start);level.gain.linearRampToValueAtTime(gain,start+length*.25);level.gain.exponentialRampToValueAtTime(.0008,start+length);
  let end=voice.connect(level);
  if(ctx.createStereoPanner){const side=ctx.createStereoPanner();side.pan.value=pan;end=end.connect(side)}
  end.connect(out);voice.start(start);voice.stop(start+length+.05);
 }
 // A short phrase of whistles by day, or an owl at night.
 function bird(night){
  const pan=Math.random()*1.6-.8,far=.012+.03*Math.random(),t=ctx.currentTime+.05;
  if(night){for(const [at,length] of [[0,.45],[.9,.18],[1.15,.75]])tone(395,370,t+at,length,far*1.7,pan);return}
  const base=2300+2300*Math.random(),notes=2+Math.floor(Math.random()*5),gap=.09+.12*Math.random(),slide=.75+.6*Math.random();
  for(let i=0;i<notes;i++)tone(base*(1+.12*(i%2)),base*slide*(1+.12*(i%2)),t+i*gap,gap*.8,far,pan);
 }
 return {set,get on(){return on},
  step(ground,snow){
   if(!on||!ctx)return;
   left=!left;burst(stepSound(ground,snow),left?-.18:.18);
   if(ground!==4)burst([95,.8,.5,.07]);
  },
  bump(){
   if(!on||!ctx)return;
   burst([150,.7,1,.13]);burst([900,.8,.35,.07]);
  },
  punch(last){
   if(!on||!ctx)return;
   const t=ctx.currentTime;
   for(const [at,f] of last?[[0,880],[.14,1175],[.28,1568]]:[[0,1320],[.09,1760]])tone(f,f,t+at,last?.32:.13,.11,0);
  },
  update(t,{night,winter}){
   if(!on||!ctx||t<next)return;
   if(next)if(night||!winter||Math.random()<.35)bird(night);
   next=t+(night?14000:winter?9000:2600)+Math.random()*(night?20000:9000);
  }};
}
