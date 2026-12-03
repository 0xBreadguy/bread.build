import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {initPhysics,GlyphWorld} from '../site/explore/physics-core.mjs';
import {PileCache,PILE_CACHE_VERSION,pileCacheKey,validPile,sourceCanvas} from '../site/explore/pile-cache.mjs';
import {GlyphPile} from '../site/explore/glyph-pile.mjs';
await initPhysics();
const cells=Array.from({length:32},(_,i)=>({x:40+i%8*8,y:20+Math.floor(i/8)*12,w:5,h:7,hull:[-2.5,-3.5,2.5,-3.5,2.5,3.5,-2.5,3.5]}));

test('a full pile snapshot preserves contacts, identity and subsequent physical interaction',()=>{
  const original=new GlyphWorld(cells,160,200);let restored;
  try{
    for(let i=0;i<180;i++)original.step(1/60);
    const saved=original.save();restored=GlyphWorld.restore(saved,cells);
    assert.deepEqual(restored.snapshot(),original.snapshot());
    for(const world of [original,restored]){
      world.take([0]);world.put([{index:0,x:45,y:170,angle:.2}]);
      world.brush({x:50,y:190,dx:20,dy:0});
      for(let i=0;i<120;i++)world.step(1/60);
    }
    assert.deepEqual(restored.snapshot(),original.snapshot(),'restored contacts must evolve exactly as uninterrupted physics');
    restored.resize(180,230);assert.equal(restored.world.colliders.len(),cells.length+3);
    original.take([0]);assert.throws(()=>original.save(),/in use/);
  }finally{original.destroy();restored?.destroy();}
});

test('the actual worker saves and restores an exact pile without replaying settle',async()=>{
  const module=new URL('../site/explore/physics-worker.mjs',import.meta.url).href;
  const worker=new Worker(`const {parentPort}=require('node:worker_threads');global.self=globalThis;self.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);import(${JSON.stringify(module)}).then(()=>{parentPort.on('message',data=>self.onmessage({data}));parentPort.postMessage({ready:true});});`,{eval:true,execArgv:[]});
  let next=0;const pending=new Map();
  const ready=new Promise((resolve,reject)=>{worker.once('error',reject);worker.once('message',resolve);});
  worker.on('message',message=>{if(message.id)pending.get(message.id)?.(message);});
  const request=(type,args={})=>new Promise((resolve,reject)=>{const id=++next,timer=setTimeout(()=>reject(Error('Worker timeout')),5000);pending.set(id,message=>{clearTimeout(timer);pending.delete(id);message.error?reject(Error(message.error)):resolve(message);});worker.postMessage({id,type,...args});});
  try{
    await ready;await request('create',{cells,width:160,height:200});const before=await request('settle');const {saved}=await request('save');
    await request('destroy');const after=await request('restore',{cells,saved});
    for(const key of ['values','awake','elapsed','speed','maxSpeed','maxSpin'])assert.deepEqual(after[key],before[key]);
    await assert.rejects(request('restore',{cells,saved:{...saved,version:0}}),/Invalid/);
    const still=await request('step',{seconds:0});assert.deepEqual(still.values,after.values,'rejected restore retains the last good world');
  }finally{await worker.terminate();}
});

const record=()=>({version:PILE_CACHE_VERSION,key:'test',created:1,width:160,height:200,source:new Blob(['pixels']),opacity:.7,
  home:new Float32Array([40,20,0]),values:new Float32Array([40,190,0]),cells:[{...cells[0],sx:0,sy:0,sw:12,sh:12,cx:6,cy:6,scaleX:1,scaleY:1}]});
test('cache keys invalidate geometry, renderer settings, browser and motion mode; malformed data is rejected',async()=>{
  const input={width:390,height:844,dpr:2,settings:{cellSize:12},agent:'browser-1'},key=pileCacheKey(input);
  for(const changed of [{width:391},{height:800},{dpr:3},{settings:{cellSize:14}},{agent:'browser-2'},{reduced:true}])assert.notEqual(pileCacheKey({...input,...changed}),key);
  assert.equal(validPile(record(),'test'),true);
  for(const changed of [{version:'old'},{width:Infinity},{values:new Float32Array([NaN,0,0])},{home:new Float32Array(0)},{source:null},{physics:{bytes:new Uint8Array(1),bodies:[]}}])assert.equal(validPile({...record(),...changed},'test'),false);
  const unavailable=new PileCache({indexedDB:null});assert.equal(await unavailable.read('test'),null);assert.equal(await unavailable.write(record()),false);
  const blocked=new PileCache({indexedDB:{open(){throw Error('Storage blocked');}}});assert.equal(await blocked.read('test'),null);
});

function fixture(){
  const canvas={width:160,height:200,dataset:{},hidden:true,setAttribute(){},remove(){},getContext:()=>({drawImage(){}})};
  const ground={querySelector:()=>null},timers=new Map(),draws=[];let observerCallback,next=0;
  const win=Object.assign(new EventTarget(),{innerWidth:160,innerHeight:200,navigator:{userAgent:'test'},matchMedia:()=>({matches:false}),
    createImageBitmap:async()=>({width:160,height:200,close(){}}),
    getComputedStyle:()=>({getPropertyValue:()=> '#123456'}),MutationObserver:class{constructor(fn){observerCallback=fn;}observe(){}disconnect(){}},
    setTimeout(fn){timers.set(++next,fn);return next;},clearTimeout(id){timers.delete(id);}});
  const doc=Object.assign(new EventTarget(),{body:{append(){},dataset:{explore:'open'}},querySelector:()=>ground,createElement:tag=>tag==='div'?{dataset:{},setAttribute(){},remove(){}}:canvas});
  const controller={getState:()=> 'idle',getField:()=>({canvas}),getCharacterSettings:()=>({}),prepare(){}};
  const pile=new GlyphPile({win,doc,controller});pile.renderer={async init(){},setMaterial(){},retheme(){},resize(){},draw(values){draws.push([...values]);},destroy(){}};
  return {pile,win,doc,ground,canvas,controller,timers,draws,notify:()=>observerCallback?.()};
}
test('cached cutouts are visible before physics initializes, and late restores cannot paint over navigation',async()=>{
  const f=fixture(),saved={...record(),key:f.pile.cacheKey()};let complete;
  const world=new GlyphWorld(saved.cells,saved.width,saved.height);
  try{for(let i=0;i<240;i++)world.step(1/60);saved.values=world.snapshot().values;saved.physics=world.save();}finally{world.destroy();}
  assert.equal(validPile(saved,saved.key),true);f.pile.upgradeRenderer=async()=>{};
  saved.hasPhysics=true;saved.revision='saved';
  let physicalReads=0;
  f.pile.cache={read:async()=>saved,readPhysics:async()=>{physicalReads++;return saved.physics;},touch:async()=>{},remove:async()=>{}};
  f.pile.physics={warm:async()=>{},request:()=>new Promise(resolve=>{complete=resolve;}),destroy(){}};
  await f.pile.show();assert.equal(f.pile.visible,true);assert.equal(f.canvas.hidden,false);assert.equal(f.pile.worldReady,false);assert.equal(complete,undefined);assert.ok(f.draws.length>0);assert.deepEqual(f.draws.at(-1),[...saved.values],'cached positions must actually be drawn before physics starts');
  assert.equal(physicalReads,0,'the physics snapshot must not be read before the first cutout draw');
  for(const timer of [...f.timers.values()])timer();
  for(let i=0;i<8&&!complete;i++)await Promise.resolve();
  const before=f.pile.values.slice(),leaving=f.pile.reconstruct(true);
  complete({values:saved.values.slice(),awake:0,elapsed:4,speed:0,maxSpeed:0,maxSpin:0});await leaving;
  assert.deepEqual(f.pile.values,before);assert.equal(f.pile.worldReady,false);assert.equal(f.pile.visible,false);f.pile.destroy();
});
test('resize or destruction invalidates a pending cache read without installing stale material',async()=>{
  for(const action of ['resize','destroy']){
    const f=fixture(),saved={...record(),key:f.pile.cacheKey()};let complete,reads=0,captures=0;
    f.pile.cache={read:()=>++reads===1?new Promise(resolve=>{complete=resolve;}):Promise.resolve(null)};
    f.pile.capture=async()=>{captures++;return false;};
    const showing=f.pile.show();let resizing;
    if(action==='destroy')f.pile.destroy();else{f.win.innerWidth=320;resizing=f.pile.resize();}
    complete(saved);await Promise.all([showing,resizing]);if(f.pile.showing)await f.pile.showing;
    assert.equal(f.pile.visible,false,action);assert.equal(f.pile.cells.length,0,action);
    assert.equal(captures,action==='resize'?1:0,'resize must prepare fresh material; destruction must not');
    if(action==='resize')f.pile.destroy();
  }
});
test('a missing physical record preserves the visible pile and invalidates only its own revision',async()=>{
  const f=fixture(),saved={...record(),key:f.pile.cacheKey(),hasPhysics:true,revision:'old'};let removed,upgraded=false,warmed=0;
  f.pile.cache={read:async()=>saved,readPhysics:async()=>null,touch:async()=>{},remove:async(...args)=>{removed=args;}};
  f.pile.physics={warm:async()=>{warmed++;},request(){throw Error('No snapshot should be sent');},destroy(){}};
  f.pile.upgradeRenderer=async()=>{upgraded=true;};
  await f.pile.show();assert.equal(warmed,0);
  for(const timer of [...f.timers.values()])timer();await f.pile.restoring;
  assert.equal(f.pile.visible,true);assert.equal(f.canvas.hidden,false);assert.equal(f.canvas.dataset.physics,'unavailable');
  assert.deepEqual(removed,[saved.key,'old']);assert.equal(upgraded,false);assert.equal(f.pile.worldReady,false);f.pile.destroy();
});
test('destruction cancels the paint wait without loading a physical snapshot',async()=>{
  const f=fixture(),saved={...record(),key:f.pile.cacheKey(),hasPhysics:true,revision:'saved'};
  f.pile.cache={read:async()=>saved,readPhysics(){throw Error('Destroyed pile must not read physics');},touch(){throw Error('Destroyed pile must not touch storage');}};
  await f.pile.show();const restoring=f.pile.restoring;assert.ok(restoring);f.pile.destroy();await restoring;
  assert.equal(f.timers.size,0);assert.equal(f.pile.worldReady,false);
});
test('capture accepts idle native frames and waits for a painted software fallback',async()=>{
  const f=fixture();assert.equal(await f.pile.portraitCanvas(),f.canvas);assert.equal(f.timers.size,0);
  f.controller.getState=()=> 'fallback';const waiting=f.pile.portraitCanvas();assert.equal(f.timers.size,1);
  f.ground.querySelector=()=>f.canvas;f.notify();assert.equal(await waiting,f.canvas);assert.equal(f.timers.size,0);f.pile.destroy();
});


test('a slow storage open can miss first paint and still populate the cache in the background',async()=>{
  const request={};const stored=new Map();let opens=0;
  const cache=new PileCache({indexedDB:{open(){opens++;return request;}},readTimeout:5,writeTimeout:1000});
  assert.equal(await cache.read('test'),null,'first paint must not wait indefinitely for storage');
  const writing=cache.write(record());
  request.result={transaction(){
    const transaction={};
    transaction.objectStore=name=>({
      put(value){stored.set(name,value);},delete(){},
      getAll(){const result={};queueMicrotask(()=>{result.result=[stored.get(name)];result.onsuccess();queueMicrotask(()=>transaction.oncomplete());});return result;},
    });return transaction;
  }};
  request.onsuccess();assert.equal(await writing,true);assert.equal(stored.get('visuals').key,'test');assert.equal(opens,1,'the original pending connection must be reused');
});


test('cached material decodes bytes directly and releases its bitmap even when drawing fails',async()=>{
  const blob=new Blob(['material']);let closed=false,drawn;
  const bitmap={width:48,height:64,close(){closed=true;}},canvas={getContext:()=>({drawImage(value){drawn=value;}})};
  const result=await sourceCanvas({createImageBitmap:async value=>{assert.equal(value,blob);return bitmap;}},{createElement:()=>canvas},blob);
  assert.equal(result.width,48);assert.equal(result.height,64);assert.equal(drawn,bitmap);assert.equal(closed,true);
  closed=false;await assert.rejects(sourceCanvas({createImageBitmap:async()=>bitmap},{createElement:()=>({getContext:()=>null})},blob),/material unavailable/);assert.equal(closed,true);
});
