import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {GlyphWorld,initPhysics} from '../site/explore/physics-core.mjs';
import {GlyphPile} from '../site/explore/glyph-pile.mjs';

await initPhysics();
const steps=(world,count=120)=>{for(let i=0;i<count;i++)world.step(1/60);};

test('a handful follows a physical spring, throws with bounded momentum, collides and rests',()=>{
  const world=new GlyphWorld([{x:60,y:280,w:8,h:8},{x:70,y:280,w:8,h:8},{x:250,y:280,w:8,h:8}],300,300);
  try{
    steps(world);world.take([1]);const distant=world.bodies[2].translation();
    world.startDrag({token:1,indices:[0,0,1,999],x:60,y:293});
    assert.deepEqual(world.drag.entries.map(p=>p.index),[0]);assert.throws(()=>world.save(),/in use/);
    world.moveDrag({token:1,x:140,y:100});steps(world);
    const held=world.snapshot();assert.ok(Math.abs(held.values[0]-140)<1);assert.ok(Math.abs(held.values[1]-100)<1);
    assert.equal(world.bodies[0].isEnabled(),true);assert.equal(world.bodies[1].isEnabled(),false);
    assert.deepEqual(world.bodies[2].translation(),distant);
    world.endDrag({token:1,vx:900,vy:-900});
    world.step(1/60);assert.ok(world.snapshot().values[0]>held.values[0]+10);assert.ok(world.snapshot().values[1]<held.values[1]-10);
    steps(world,600);const rest=world.snapshot();assert.equal(rest.awake,0);
    assert.ok(rest.values[0]>=3.9&&rest.values[0]<=296.1);assert.ok(rest.values[1]>292&&rest.values[1]<294);
  }finally{world.destroy();}
});

test('drag bounds, selection cap and stale tokens protect the current physical gesture',()=>{
  const cells=Array.from({length:20},(_,i)=>({x:80+i%5*9,y:180-Math.floor(i/5)*10,w:8,h:8}));
  const world=new GlyphWorld(cells,240,240);
  try{
    world.startDrag({token:2,indices:cells.map((_,i)=>i),x:100,y:170});assert.equal(world.drag.entries.length,12);
    world.moveDrag({token:1,x:NaN,y:0});world.endDrag({token:1,vx:900,vy:900});assert.equal(world.drag.token,2);
    world.moveDrag({token:2,x:-10000,y:10000});steps(world,180);
    assert.ok(world.snapshot().values.every(Number.isFinite));
    for(const {index} of world.drag.entries){const p=world.bodies[index].translation();assert.ok(p.x>-1&&p.y<241);}
    world.endDrag({token:2,vx:1e9,vy:-1e9});assert.ok(Math.hypot(...Object.values(world.bodies[0].linvel()))<=1400.01);
    world.startDrag({token:3,indices:[0],x:40,y:100});world.take([0]);assert.equal(world.drag,null);
    world.release([0]);world.startDrag({token:4,indices:[0],x:40,y:100});world.resize(280,260);assert.equal(world.drag,null);
    world.startDrag({token:5,indices:[0],x:40,y:100});world.endDrag();assert.equal(Math.hypot(world.bodies[0].linvel().x,world.bodies[0].linvel().y),0);
  }finally{world.destroy();}
});

test('the actual worker transports drag targets and token-scoped release through a restored pile',async()=>{
  const module=new URL('../site/explore/physics-worker.mjs',import.meta.url).href;
  const worker=new Worker(`const {parentPort}=require('node:worker_threads');global.self=globalThis;self.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);import(${JSON.stringify(module)}).then(()=>{parentPort.on('message',data=>self.onmessage({data}));parentPort.postMessage({ready:true});});`,{eval:true,execArgv:[]});
  let next=0;const pending=new Map();
  const ready=new Promise((resolve,reject)=>{worker.once('error',reject);worker.once('message',resolve);});
  worker.on('message',message=>{if(message.id)pending.get(message.id)?.(message);});
  const request=(type,args={})=>new Promise((resolve,reject)=>{
    const id=++next,timer=setTimeout(()=>reject(Error('Worker timeout')),5000);
    pending.set(id,message=>{clearTimeout(timer);pending.delete(id);message.error?reject(Error(message.error)):resolve(message);});worker.postMessage({id,type,...args});
  });
  try{
    await ready;const cells=[{x:50,y:180,w:8,h:8}];await request('create',{cells,width:300,height:300});await request('settle');
    const {saved}=await request('save');await request('restore',{saved,cells});
    await request('drag-start',{token:10,indices:[0],x:50,y:293});
    let state;for(let i=0;i<90;i++)state=await request('step',{seconds:1/60,drag:{token:10,x:150,y:130}});
    assert.ok(Math.abs(state.values[0]-150)<1&&Math.abs(state.values[1]-130)<1);
    await request('drag-end',{token:9});await assert.rejects(request('save'),/in use/);
    await request('drag-end',{token:10,vx:700,vy:-500});const thrown=await request('step',{seconds:1/60});assert.ok(thrown.values[0]>state.values[0]+8);
    await request('settle');await request('save');
  }finally{await worker.terminate();}
});

function fixture(){
  const frames=new Map(),requests=[];let next=0,elapsed=0;
  const element=()=>Object.assign(new EventTarget(),{dataset:{},style:{setProperty(name,value){this[name]=value;}},setAttribute(){},remove(){this.removed=true;},closest:()=>false,
    setPointerCapture(id){this.captured=id;},releasePointerCapture(){this.captured=null;}});
  const win=Object.assign(new EventTarget(),{innerWidth:600,innerHeight:700,performance:{now:()=>0},
    matchMedia:()=>Object.assign(new EventTarget(),{matches:false}),requestAnimationFrame(fn){const id=++next;frames.set(id,fn);return id;},cancelAnimationFrame(id){frames.delete(id);}});
  const doc=Object.assign(new EventTarget(),{hidden:false,body:{dataset:{explore:'open'},append(){}},createElement:element});
  const pile=new GlyphPile({win,doc,controller:{}});pile.visible=pile.worldReady=true;pile.cacheSaved=true;
  pile.cells=Array.from({length:20},(_,i)=>({x:100+i%5*4,y:650+Math.floor(i/5)*4,w:3,h:3}));
  pile.values=new Float32Array(pile.cells.flatMap(c=>[c.x,c.y,0]));pile.renderer={draw(){},destroy(){},resize(){}};
  pile.physics={async request(type,args){requests.push({type,...args});elapsed+=args?.seconds??0;return {values:pile.values,awake:0,elapsed,speed:0,maxSpeed:0,maxSpin:0};},destroy(){}};
  const event=(type,extra={})=>{
    const {timeStamp=0,...properties}=extra;const event=new Event(type,{cancelable:true});Object.assign(event,{pointerId:1,pointerType:'mouse',isPrimary:true,button:0,buttons:1,clientX:108,clientY:658,...properties});
    Object.defineProperty(event,'timeStamp',{value:timeStamp});return event;
  };
  const fire=(type,extra={})=>{const e=event(type,extra);doc.dispatchEvent(e);return e;};
  const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
  let time=0;const tick=async()=>{time+=17;const callbacks=[...frames.values()];frames.clear();await Promise.all(callbacks.map(fn=>fn(time)));await flush();};
  pile.grab.sync();return {pile,doc,win,requests,frames,event,fire,flush,tick};
}

test('pointer gestures pick a bounded handful, coalesce movement and account for the reading camera',async()=>{
  const f=fixture(),{pile,requests,fire,flush,tick,frames}=f;pile.viewOffset=30;
  pile.overrides.set(0,{});pile.borrowed=[{index:1}];
  const down=fire('pointerdown',{clientY:688});await flush();assert.equal(down.defaultPrevented,true);
  const start=requests.find(r=>r.type==='drag-start');assert.equal(start.indices.length,12);assert.ok(!start.indices.includes(0)&&!start.indices.includes(1));assert.equal(start.y,658);
  fire('pointermove',{clientX:140,clientY:640,timeStamp:20});fire('pointermove',{clientX:170,clientY:610,timeStamp:40});await tick();
  assert.deepEqual(requests.find(r=>r.type==='step').drag,{token:start.token,x:170,y:580});
  for(let i=0;i<740;i++)await tick();assert.equal(pile.simRunning,true,'a held gesture outlives the normal 12-second settle budget');
  fire('pointerup',{clientX:190,clientY:590,timeStamp:60});await flush();
  const end=requests.find(r=>r.type==='drag-end');assert.ok(end.vx>1000&&end.vy<0);assert.equal(pile.grab.active,null);assert.equal(pile.grab.zone.captured,null);
  await tick();assert.equal(frames.size,0,'the resting pile has no permanent animation loop');pile.destroy();
});

test('a stationary release drops gently and pointer cancellation never flings',async()=>{
  for(const type of ['pointerup','pointercancel']){
    const f=fixture();f.fire('pointerdown');await f.flush();f.fire('pointermove',{clientX:200,timeStamp:20});
    f.fire(type,{clientX:200,timeStamp:type==='pointerup'?250:30});await f.flush();
    const end=f.requests.find(r=>r.type==='drag-end');assert.equal(end.vx,0);assert.equal(end.vy,0);f.pile.destroy();
  }
});

test('controls, empty space, secondary pointers and unavailable motion cannot grab material',async()=>{
  const f=fixture();
  f.fire('pointerdown',{clientX:400});f.fire('pointerdown',{button:2});f.fire('pointerdown',{isPrimary:false});f.fire('pointerdown',{pointerType:'touch'});
  for(const field of ['crumbMode','frame','readingFrame','cameoActive','destroyed']){f.pile[field]=true;f.fire('pointerdown');f.pile[field]=false;}
  f.pile.reduced.matches=true;f.fire('pointerdown');f.pile.reduced.matches=false;
  const e=f.event('pointerdown');Object.defineProperty(e,'target',{value:{closest:()=>true}});f.pile.grab.start(e);
  await f.flush();assert.equal(f.requests.length,0);f.pile.destroy();
});

test('touch starts only on the heap surface and captures one pointer while leaving other touches alone',async()=>{
  const f=fixture(),e=f.event('pointerdown',{pointerType:'touch'});f.pile.grab.zone.dispatchEvent(e);f.pile.grab.start(e);await f.flush();
  assert.ok(f.pile.grab.active);f.fire('pointercancel',{pointerId:2});assert.ok(f.pile.grab.active);
  f.fire('pointercancel');await f.flush();assert.equal(f.pile.grab.active,null);f.pile.destroy();
});

test('ending a grab during deferred hydration cannot create a late physical hold',async()=>{
  const f=fixture();let hydrated;f.pile.worldReady=false;f.pile.ensurePhysics=()=>new Promise(resolve=>{hydrated=()=>{f.pile.worldReady=true;resolve(true);};});
  f.fire('pointerdown');f.fire('pointermove',{clientX:200,timeStamp:20});f.fire('pointerup',{clientX:220,timeStamp:40});hydrated();await f.flush();
  assert.equal(f.requests.length,0);assert.equal(f.frames.size,0);f.pile.destroy();
});

test('a held first grab hydrates once and preserves its original anchor while the hand moves',async()=>{
  const f=fixture();let hydrated;f.pile.worldReady=false;f.pile.ensurePhysics=()=>new Promise(resolve=>{hydrated=()=>{f.pile.worldReady=true;resolve(true);};});
  f.fire('pointerdown');f.fire('pointermove',{clientX:250,timeStamp:150});hydrated();await f.flush();await f.tick();
  assert.equal(f.requests[0].x,108);assert.equal(f.requests.find(r=>r.type==='step').drag.x,250);f.pile.destroy();
});

test('lifecycle interruptions release holds and stale start responses never restart simulation',async()=>{
  for(const interrupt of [f=>f.win.dispatchEvent(new Event('blur')),f=>{f.doc.hidden=true;f.doc.dispatchEvent(new Event('visibilitychange'));},
    f=>f.pile.stop(),f=>f.pile.setReading(true,true),f=>{f.doc.body.dataset.explore='leaving';f.pile.grab.sync();},
    f=>{f.pile.reduced.matches=true;f.pile.reduced.dispatchEvent(new Event('change'));},f=>f.pile.destroy()]){
    const f=fixture();let complete;
    const request=f.pile.physics.request;f.pile.physics.request=async(type,args)=>{if(type==='drag-start'){f.requests.push({type,...args});await new Promise(resolve=>{complete=resolve;});}else return request(type,args);};
    f.fire('pointerdown');await f.flush();interrupt(f);complete();await f.flush();
    assert.equal(f.pile.grab.active,null);assert.equal(f.requests.filter(r=>r.type==='drag-end').length,1);assert.ok(f.frames.size<=1);await f.tick();assert.ok(f.requests.filter(r=>r.type==='step').every(r=>!r.drag));
    if(!f.pile.destroyed)f.pile.destroy();
  }
});

test('worker step failure drops the gesture and hides the grab surface without retrying an idle loop',async()=>{
  const f=fixture();f.fire('pointerdown');await f.flush();
  const request=f.pile.physics.request;f.pile.physics.request=(type,args)=>type==='step'?Promise.reject(Error('Worker unavailable')):request(type,args);
  await f.tick();assert.equal(f.pile.grab.active,null);assert.equal(f.pile.grab.zone.hidden,true);assert.equal(f.frames.size,0);
  assert.equal(f.requests.filter(r=>r.type==='drag-end').length,1);f.pile.destroy();
});
