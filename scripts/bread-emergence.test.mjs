import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {breadSilhouette,breadPlacement,breadRise,breadPeekPose,clipBreadHull,BREAD_PEEK,BREAD_PEEK_SECONDS,BREAD_WIDTH,BREAD_HEIGHT} from '../site/explore/bread-emergence.mjs';
import {initPhysics,GlyphWorld,PHYSICS_STEP} from '../site/explore/physics-core.mjs';
import {GlyphPile} from '../site/explore/glyph-pile.mjs';

await initPhysics();
const pixels=new Uint8ClampedArray(48*48*4);
const alpha=JSON.parse(readFileSync(new URL('./fixtures/bread-peek-alpha.json',import.meta.url)));
alpha.rows.forEach((row,y)=>[...row].forEach((value,x)=>{if(value==='#')pixels[(y*48+x)*4+3]=255;}));
const hulls=breadSilhouette(pixels,48,48);
const cellsFor=(width,height,count)=>Array.from({length:count},(_,i)=>({
  x:12+i%Math.floor((width-24)/10)*10,y:height-16-Math.floor(i/Math.floor((width-24)/10))*11,w:5,h:7,
  hull:[-2.5,-2,0,-3.5,2.5,-2,2,3.5,-2,3.5],
}));

test('the head silhouette can be clipped to just the exposed cap without a degenerate collider',()=>{
  assert.equal(createHash('sha256').update(readFileSync(new URL('../'+alpha.source,import.meta.url))).digest('hex'),alpha.sha256,'solver fixture tracks the actual runtime atlas');
  assert.equal(hulls.length,1);assert.ok(hulls[0].every(Number.isFinite));
  assert.deepEqual(breadSilhouette(new Uint8ClampedArray(48*48*4),48,48),[]);
  assert.deepEqual(clipBreadHull(hulls[0],0),[]);assert.deepEqual(clipBreadHull([0,0,10,0,10,10,0,10],0),[]);
  const cap=clipBreadHull(hulls[0],40);assert.ok(cap.length>=6);
  assert.ok(cap.filter((_,i)=>i%2).every(y=>y<=40));
});

test('placement follows a real dense patch of the visible heap and excludes borrowed headings',()=>{
  for(const [width,height,offset] of [[390,844,180],[1440,900,260],[320,568,80]]){
    const cells=Array.from({length:40},()=>({w:6,h:8})),values=new Float32Array(cells.flatMap((_,i)=>[width-130+i%10*8,height-offset-70+Math.floor(i/10)*8,0]));
    const layout=breadPlacement(width,height,offset,{cells,values});
    assert.ok(layout.startY+offset<height-30,'first pixels come from inside the heap, not below the screen');
    assert.ok(layout.endY+offset>height-230);assert.ok(layout.x>=0&&layout.x+BREAD_WIDTH<=width);
    assert.ok(layout.endY+BREAD_HEIGHT>layout.surfaceY,'the chin remains buried');
    const shifted=values.map((v,i)=>i%3===1?v-25:v),higher=breadPlacement(width,height,offset,{cells,values:shifted});
    assert.ok(higher.surfaceY<layout.surfaceY-15,'moving the heap moves the peek anchor');
    const empty=breadPlacement(width,height,offset,{cells,values,overrides:new Map(cells.map((_,i)=>[i,{}]))});
    assert.equal(empty.surfaceY+offset,height-46,'reserved glyphs cannot become the anchor');
  }
});

test('one finite sequence rises, visibly looks both ways, returns front and retreats through the same opening',()=>{
  assert.equal(breadRise(0),0);assert.equal(breadRise(1),1);
  const states=Array.from({length:600},(_,i)=>breadPeekPose(i/120));
  assert.deepEqual([...new Set(states.map(p=>p.phase))],['waiting','rising','looking','retreating','hidden']);
  assert.ok(states.some(p=>p.yaw===-1));assert.ok(states.some(p=>p.yaw===1));assert.ok(states.every(p=>Math.abs(p.angle)<=.035));
  assert.deepEqual(breadPeekPose(BREAD_PEEK_SECONDS),{phase:'hidden',reveal:0,yaw:0,angle:0});
  const retreat=breadPeekPose(BREAD_PEEK_SECONDS-BREAD_PEEK.retreat/2);assert.ok(Math.abs(retreat.reveal-.5)<.001);assert.equal(retreat.yaw,0);
});

for(const config of [{width:390,height:844,count:180},{width:1280,height:900,count:512}]){
  test(`a real ${config.width}px heap contacts the emerging head, then retains no body after it ducks away`,()=>{
    const {width,height,count}=config,cells=cellsFor(width,height,count),world=new GlyphWorld(cells,width,height),control=new GlyphWorld(cells,width,height);
    try{
      for(let i=0;i<360;i++){world.step(1/60);control.step(1/60);}
      world.take([0]);control.take([0]);const initial=world.snapshot(),held=initial.values.slice(0,3);
      const layout=breadPlacement(width,height,0,{cells,values:initial.values,overrides:new Map([[0,{}]])});world.addBread({...layout,token:1,hulls});
      assert.equal(world.bread.collider,undefined,'a buried head begins without an overlapping solid body');
      let contacts=0,maxSpeed=0,displaced=0;const phases=new Set();
      for(let i=0;i<Math.ceil((BREAD_PEEK_SECONDS+4)/PHYSICS_STEP);i++){
        world.step(PHYSICS_STEP);control.step(PHYSICS_STEP);
        if(i%8===0){
          const state=world.snapshot(),baseline=control.snapshot();maxSpeed=Math.max(maxSpeed,state.maxSpeed);phases.add(state.bread?.phase);
          if(world.bread?.collider)world.world.contactPairsWith(world.bread.collider,()=>contacts++);
          displaced=Math.max(displaced,cells.filter((_,j)=>Math.hypot(state.values[j*3]-baseline.values[j*3],state.values[j*3+1]-baseline.values[j*3+1])>2).length);
          assert.ok([...state.values].every(Number.isFinite));
        }
      }
      const state=world.snapshot();assert.ok(contacts>4,`contacts: ${contacts}`);assert.ok(displaced>8,`displaced: ${displaced}`);assert.ok(maxSpeed<400,`contact speed stays bounded: ${maxSpeed}`);
      assert.deepEqual(state.values.slice(0,3),held);assert.equal(state.values.length,count*3);
      assert.equal(state.bread.phase,'hidden');assert.equal(world.bread,null);assert.equal(world.world.bodies.len(),count);
      assert.ok(phases.has('looking')&&phases.has('retreating'));assert.ok(state.maxSpeed<2,'the heap settles after the support is gone');
      world.removeBread(1);assert.equal(world.snapshot().bread,null);
    }finally{world.destroy();control.destroy();}
  });
}

test('replacement, stale-token removal and resize never retain an old head or hidden completion',()=>{
  const cells=cellsFor(390,844,72),world=new GlyphWorld(cells,390,844),layout=breadPlacement(390,844);
  try{
    world.addBread({...layout,token:1,hulls});for(let i=0;i<30;i++)world.step(1/60);
    world.addBread({...layout,token:2,hulls});world.removeBread(1);assert.equal(world.snapshot().bread.token,2);
    assert.equal(world.world.bodies.len(),73);world.resize(320,740);assert.equal(world.snapshot().bread,null);assert.equal(world.world.bodies.len(),72);
  }finally{world.destroy();}
});

test('the actual worker returns head turns and hidden completion, then honors token-scoped removal',async()=>{
  const module=new URL('../site/explore/physics-worker.mjs',import.meta.url).href;
  const worker=new Worker(`const {parentPort}=require('node:worker_threads');global.self=globalThis;self.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);import(${JSON.stringify(module)}).then(()=>{parentPort.on('message',data=>self.onmessage({data}));parentPort.postMessage({ready:true});});`,{eval:true,execArgv:[]});
  let next=0;const pending=new Map(),ready=new Promise((resolve,reject)=>{worker.once('error',reject);worker.once('message',resolve);});
  worker.on('message',message=>{if(message.id)pending.get(message.id)?.(message);});
  const request=(type,args={})=>new Promise((resolve,reject)=>{const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(Error('Worker protocol timeout'));},5000);pending.set(id,message=>{clearTimeout(timer);pending.delete(id);if(message.error)reject(Error(message.error));else resolve(message);});worker.postMessage({id,type,...args});});
  try{
    await ready;await request('create',{cells:cellsFor(390,844,12),width:390,height:844});
    let state=await request('bread-add',{...breadPlacement(390,844),token:4,hulls});assert.equal(state.bread.phase,'waiting');const start=state.bread.y;let left=false,right=false,minY=start;
    for(let i=0;i<110;i++){state=await request('step',{seconds:.05});assert.ok(Number.isFinite(state.bread.y));minY=Math.min(minY,state.bread.y);left ||=state.bread.yaw<-.5;right ||=state.bread.yaw>.5;}
    assert.ok(start-minY>10,'the worker must report an actual upward body movement, not just changing phase labels');
    assert.ok(left&&right);assert.equal(state.bread.phase,'hidden');
    state=await request('bread-remove',{token:3});assert.equal(state.bread.token,4);
    state=await request('bread-remove',{token:4});assert.equal(state.bread,null);assert.equal(state.values.length,36);
  }finally{await worker.terminate();}
});
function pileFixture(){
  const frames=new Map(),requests=[];let next=0;
  const canvas={dataset:{},setAttribute(){},remove(){}},win=Object.assign(new EventTarget(),{innerWidth:390,innerHeight:844,
    performance:{now:()=>0},matchMedia:()=>({matches:false}),requestAnimationFrame(fn){frames.set(++next,fn);return next;},cancelAnimationFrame(id){frames.delete(id);}});
  const doc=Object.assign(new EventTarget(),{hidden:false,body:{dataset:{explore:'open'},append(){}},createElement:tag=>tag==='div'?{dataset:{},setAttribute(){},remove(){}}:canvas});
  const pile=new GlyphPile({win,doc,controller:{}});pile.visible=pile.worldReady=true;pile.cells=[{w:6,h:8}];pile.values=new Float32Array([100,800,0]);
  pile.renderer={draw(){},destroy(){}};pile.physics={request:async(type,args)=>{requests.push([type,args]);return {values:pile.values,awake:0,elapsed:.1,speed:0,maxSpeed:0,maxSpin:0,bread:{token:7,x:100,y:800,phase:requests.length>1?'hidden':'rising'}};},destroy(){}};
  return {pile,frames,requests};
}

test('a sleeping heap still advances Bread, pins the reading camera, and stops after the finite worker state',async()=>{
  const {pile,frames}=pileFixture();pile.breadToken=7;pile.viewOffset=180;pile.runSimulation();
  const tick=[...frames.values()][0];frames.clear();await tick(16);assert.equal(frames.size,1,'an initially sleeping heap cannot end the rise early');
  await pile.setReading(true,true);assert.equal(pile.viewOffset,180,'crust-riding pieces must not shift the camera and hide Bread');
  const end=[...frames.values()][0];frames.clear();await end(32);assert.equal(frames.size,0);assert.equal(pile.simRunning,false);pile.destroy();
});

test('cancelling a pending worker add removes its body and cannot paint or restart an obsolete cameo',async()=>{
  const {pile,frames,requests}=pileFixture();let complete;
  const gate=new Promise(resolve=>{complete=resolve;});
  pile.physics.request=async(type,args)=>{requests.push([type,args]);if(type==='bread-add')await gate;
    return {values:pile.values,awake:0,elapsed:.1,speed:0,maxSpeed:0,maxSpin:0,bread:type==='bread-add'?{token:args.token,phase:'rising'}:null};};
  let paints=0;pile.onBreadPose=()=>paints++;
  const adding=pile.emergeBread({...breadPlacement(390,844),hulls,token:8});await Promise.resolve();await Promise.resolve();
  const clearing=pile.clearBread(8);complete();await Promise.all([adding,clearing]);
  assert.equal(paints,0);assert.equal(pile.breadPose,null);assert.equal(pile.cameoActive,false);
  assert.ok(requests.some(([type,args])=>type==='bread-remove'&&args.token===8));
  pile.destroy();assert.equal(frames.size,0);
});

test('starting the body cancels an in-flight reading camera before the asynchronous worker reply',async()=>{
  const {pile,frames}=pileFixture();pile.viewOffset=150;
  const reading=pile.setReading(true);assert.equal(frames.size,1);
  let finish;const gate=new Promise(resolve=>{finish=resolve;});
  pile.physics.request=async(type,args)=>{if(type==='bread-add')await gate;return {values:pile.values,awake:0,elapsed:.1,speed:0,maxSpeed:0,maxSpin:0,
    bread:{token:args.token,x:100,y:800,phase:'rising'}};};
  const add=pile.emergeBread({...breadPlacement(390,844,150),hulls,token:9});
  await reading;assert.equal(frames.size,0,'the prior camera tick cannot change the coordinate mapping');
  await pile.setReading(true,true);assert.equal(pile.viewOffset,150,'the camera is pinned while the body request is still pending');
  finish();await add;assert.equal(pile.viewOffset,150);pile.destroy();
});
