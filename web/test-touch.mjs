import {test} from 'node:test';
import assert from 'node:assert/strict';
import {touchControls} from './touch.mjs';

function fixture(coarse=true,touchPoints=0){
 function element(){
  const handlers=new Map();
  return {style:{},attributes:{},
   addEventListener(name,fn){
    if(!handlers.has(name))handlers.set(name,[]);
    handlers.get(name).push(fn);
   },
   emit(name,data={}){
    for(const fn of handlers.get(name)||[])fn({pointerId:1,pointerType:'touch',
     clientX:50,clientY:50,preventDefault(){},...data});
   },
   setPointerCapture(){},
   setAttribute(name,value){this.attributes[name]=value},
   getBoundingClientRect(){return {left:0,top:0,width:100,height:100}}};
 }
 const win=element(),doc=element(),walk=element(),pad=element(),knob=element(),field=element(),button=element();
 win.matchMedia=()=>({matches:coarse});
 win.navigator={maxTouchPoints:touchPoints};
 const classes=new Set();
 doc.body={classList:{add:name=>classes.add(name)}};
 doc.defaultView=win;doc.getElementById=()=>walk;pad.ownerDocument=doc;
 const turns=[];let actions=0;
 const input=touchControls({field,pad,knob,buttons:[[button,()=>actions++]],
  look:(dx,dy)=>turns.push([dx,dy])});
 return {input,pad,field,knob,doc,win,walk,button,turns,classes,get actions(){return actions}};
}

test('thumb pad and look drag work independently and normalize diagonal movement',()=>{
 const f=fixture();
 f.pad.emit('pointerdown',{clientX:100,clientY:0});
 assert.ok(Math.abs(Math.hypot(f.input.forward,f.input.side)-1)<1e-10);
 assert.ok(f.input.forward>0&&f.input.side>0);
 f.field.emit('pointerdown',{pointerId:2,clientX:150,clientY:50});
 f.field.emit('pointermove',{pointerId:3,clientX:180});
 f.field.emit('pointermove',{pointerId:2,clientX:170,clientY:45});
 assert.deepEqual(f.turns,[[20,-5]]);
 f.field.emit('pointerup',{pointerId:2});
 assert.ok(f.input.forward>0);
 f.pad.emit('pointerup');
 assert.equal(f.input.forward,0);
 assert.equal(f.input.side,0);
 assert.equal(f.knob.style.transform,'');
});

test('cancel, lost capture, reset and backgrounding release held movement',()=>{
 for(const event of ['pointercancel','lostpointercapture','reset','blur','visibilitychange']){
  const f=fixture();
  f.pad.emit('pointerdown',{clientY:0});
  f.field.emit('pointerdown',{pointerId:2});
  if(event==='reset')f.input.reset();
  else if(event==='blur')f.win.emit(event);
  else if(event==='visibilitychange'){f.doc.hidden=true;f.doc.emit(event)}
  else {f.pad.emit(event);f.field.emit(event,{pointerId:2})}
  assert.equal(f.input.forward,0,event);
  f.field.emit('pointermove',{pointerId:2,clientX:90});
  assert.deepEqual(f.turns,[],event);
 }
});

test('a touchscreen laptop keeps mouse input until first touch; walk toggles',()=>{
 const f=fixture(false,10);
 f.pad.emit('pointerdown',{pointerType:'mouse',clientY:0});
 assert.equal(f.input.enabled,false);
 assert.equal(f.input.forward,0);
 f.pad.emit('pointerdown',{clientY:0});
 assert.equal(f.input.enabled,true);
 assert.ok(f.classes.has('touch'));
 f.walk.emit('pointerup');
 assert.equal(f.input.walking,true);
 assert.equal(f.walk.attributes['aria-pressed'],'true');
 f.walk.emit('pointerup');
 assert.equal(f.input.walking,false);
 f.button.emit('pointerup');
 assert.equal(f.actions,1);
 f.button.emit('click');
 assert.equal(f.actions,1);
 f.button.emit('pointerup',{clientX:120});
 assert.equal(f.actions,1);
 f.button.emit('click',{pointerType:'mouse'});
 assert.equal(f.actions,2);
});

test('centred stick has a dead zone and ignores a second movement finger',()=>{
 const f=fixture();
 f.pad.emit('pointerdown',{clientX:52});
 assert.equal(f.input.side,0);
 f.pad.emit('pointerdown',{pointerId:2,clientY:0});
 assert.equal(f.input.forward,0);
 f.pad.emit('pointermove',{pointerId:1,clientY:34});
 assert.equal(f.input.forward,.5);
});
