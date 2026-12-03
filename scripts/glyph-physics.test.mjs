import test from 'node:test';
import assert from 'node:assert/strict';
import {extractGlyphs,convexHull} from '../site/explore/glyph-capture.mjs';
import {initPhysics,GlyphWorld} from '../site/explore/physics-core.mjs';
import {GlyphPile} from '../site/explore/glyph-pile.mjs';

await initPhysics();

test('glyph extraction retains occupied cell rectangles, centers and original input bytes',()=>{
  const pixels=new Uint8ClampedArray(24*12*4);
  const mark=(x,y,alpha)=>{pixels.set([113,125,119,alpha],(y*24+x)*4);};
  mark(3,4,255);mark(4,4,90);mark(15,9,80);
  const original=pixels.slice();
  const cells=extractGlyphs(pixels,24,12,{cellWidth:12,cellHeight:12,scaleX:.5,scaleY:.5,left:7,top:11});
  assert.equal(cells.length,2);
  assert.deepEqual(cells.map(({sx,sy,sw,sh})=>({sx,sy,sw,sh})),[{sx:0,sy:0,sw:12,sh:12},{sx:12,sy:0,sw:12,sh:12}]);
  assert.equal(cells[0].x,9);assert.equal(cells[0].y,13.25);
  assert.deepEqual(pixels,original,'extracting geometry must preserve all source pixels');
});

test('collision hulls follow ink instead of the full character cell and handle a single dot',()=>{
  const pixels=new Uint8ClampedArray(12*12*4);pixels[(5*12+5)*4+3]=255;
  const [cell]=extractGlyphs(pixels,12,12);
  assert.equal(cell.w,1);assert.equal(cell.h,1);assert.equal(cell.hull.length,8);
  assert.deepEqual(convexHull([[0,0],[1,1],[2,0],[2,2],[0,2],[0,0]]),[[0,0],[2,0],[2,2],[0,2]]);
  assert.deepEqual(extractGlyphs(new Uint8ClampedArray(144*4),12,12),[]);
});

test('a released glyph falls vertically under gravity before its first collision',()=>{
  const world=new GlyphWorld([{x:60,y:20,w:8,h:9}],120,400);
  try{for(let i=0;i<18;i++)world.step(1/60);const state=world.snapshot();assert.ok(Math.abs(state.values[0]-60)<.0001);assert.ok(state.values[1]>55&&state.values[1]<80);assert.equal(state.values[2],0);}finally{world.destroy();}
});

test('glyphs collide with each other and the floor, stack without passing through, and sleep',()=>{
  const world=new GlyphWorld([{x:60,y:15,w:10,h:10},{x:60,y:45,w:10,h:10}],120,120);
  try{
    for(let i=0;i<600;i++)world.step(1/60);
    const {values,awake}=world.snapshot();assert.ok(values[1]<values[4]);assert.ok(values[4]-values[1]>9.5);
    assert.ok(values[4]<=112.1&&values[4]>=111.5);assert.equal(awake,0);
  }finally{world.destroy();}
});

test('taking and returning a glyph changes collision participation without losing its identity',()=>{
  const world=new GlyphWorld([{x:40,y:20,w:7,h:7}],100,100);
  try{
    world.take([0]);for(let i=0;i<30;i++)world.step(1/60);assert.equal(world.snapshot().values[1],20);
    world.put([{index:0,x:55,y:30,angle:.2}]);for(let i=0;i<10;i++)world.step(1/60);
    const state=world.snapshot();assert.equal(state.values.length,3);assert.ok(Math.abs(state.values[0]-55)<.01);assert.ok(state.values[1]>30);
  }finally{world.destroy();}
});

test('resizing moves the physical floor and retains every glyph',()=>{
  const world=new GlyphWorld([{x:80,y:70,w:8,h:8}],100,100);
  try{for(let i=0;i<120;i++)world.step(1/60);world.resize(200,160);for(let i=0;i<240;i++)world.step(1/60);const {values}=world.snapshot();assert.equal(values.length,3);assert.ok(values[0]>150&&values[0]<170);assert.ok(values[1]>152&&values[1]<154);}finally{world.destroy();}
});

test('held glyphs stay in the portrait while released clusters fall without a sideways launch',()=>{
  const world=new GlyphWorld([{x:40,y:20,w:7,h:7},{x:70,y:30,w:7,h:7},{x:100,y:40,w:7,h:7}],140,300,{held:true});
  try{
    for(let i=0;i<30;i++)world.step(1/60);
    assert.equal(world.snapshot().awake,0);assert.equal(world.snapshot().values[1],20);
    world.release([0,1]);for(let i=0;i<18;i++)world.step(1/60);
    const partial=world.snapshot();assert.ok(partial.values[1]>50);assert.ok(partial.values[4]>60);assert.equal(partial.values[7],40);
    assert.equal(partial.values[0],40);assert.equal(partial.values[3],70);
    world.release([0,1,2]);assert.deepEqual(world.snapshot().values,partial.values,'releasing the remainder must not teleport existing crumbs');
    world.step(1/60);const full=world.snapshot();
    assert.ok(full.values[1]-partial.values[1]>full.values[7]-partial.values[7],'the first crumbs must retain their falling velocity');
  }finally{world.destroy();}
});

test('a gentle brush wakes nearby physical glyphs, leaves held/distant bodies alone and settles through collisions',()=>{
  const world=new GlyphWorld([{x:60,y:180,w:8,h:8},{x:200,y:180,w:8,h:8},{x:75,y:180,w:8,h:8}],260,200);
  try{
    for(let i=0;i<360;i++)world.step(1/60);world.take([2]);
    const before=world.snapshot();assert.equal(before.awake,0);
    world.brush({x:65,y:before.values[1],dx:20,dy:0});
    assert.ok(world.bodies[0].linvel().x>0);assert.ok(world.bodies[0].linvel().x<=55);
    assert.equal(world.bodies[1].isSleeping(),true);assert.equal(world.bodies[2].isEnabled(),false);
    assert.ok(world.snapshot().pushCount>0);
    for(let i=0;i<360;i++)world.step(1/60);
    const after=world.snapshot();assert.ok(after.values[0]>before.values[0]);assert.equal(after.values[6],before.values[6]);
    assert.ok(after.values[1]<=193.1,'the pushed material must still collide with the floor');assert.equal(after.awake,0);
    const pushes=after.pushCount;world.brush({x:NaN,y:100,dx:4,dy:0});world.brush({x:60,y:190,dx:0,dy:0});assert.equal(world.snapshot().pushCount,pushes);
  }finally{world.destroy();}
});

test('pile hover coalesces into one worker step and ignores controls, reduced motion and touch',async()=>{
  const frames=new Map(),requests=[];let next=0;
  const canvas={dataset:{},setAttribute(){},remove(){}},reduced=Object.assign(new EventTarget(),{matches:false});
  const win=Object.assign(new EventTarget(),{innerWidth:600,innerHeight:700,performance:{now:()=>0},matchMedia:query=>query.includes('reduced')?reduced:{matches:true},
    requestAnimationFrame(fn){const id=++next;frames.set(id,fn);return id;},cancelAnimationFrame(id){frames.delete(id);}});
  const doc=Object.assign(new EventTarget(),{hidden:false,body:{dataset:{explore:'open'},append(){}},createElement:tag=>tag==='div'?{dataset:{},setAttribute(){},remove(){}}:canvas});
  const pile=new GlyphPile({win,doc,controller:{}});pile.visible=pile.worldReady=true;pile.interactionTop=640;
  pile.cells=[{x:100,y:660,w:8,h:8}];pile.values=new Float32Array([100,660,0]);pile.renderer={draw(){},destroy(){}};
  pile.physics={async request(type,args){requests.push({type,...args});return {values:pile.values,awake:0,elapsed:.1,speed:0,maxSpeed:0,maxSpin:0,pushCount:1};},destroy(){}};
  const move=(x,extra={})=>pile.trackBrush({clientX:x,clientY:660,pointerType:'mouse',buttons:0,target:{closest:()=>false},...extra});
  move(80);move(90);move(110);assert.equal(frames.size,1);
  const tick=[...frames.values()][0];frames.clear();await tick(16);
  assert.deepEqual(requests[0].brush,{x:110,y:660,dx:30,dy:0});assert.equal(frames.size,0,'a sleeping pile must not leave an idle animation loop');
  pile.viewOffset=30;move(115,{clientY:690});move(120,{clientY:690});
  const readingTick=[...frames.values()][0];frames.clear();await readingTick(32);
  assert.equal(requests.at(-1).brush.y,660,'reading-view hover must map back to the physical pile');
  move(120,{target:{closest:()=>true}});assert.equal(pile.pendingBrush,null);
  reduced.matches=true;move(130);move(140);assert.equal(frames.size,0);assert.equal(pile.pointer,null);
  reduced.matches=false;move(130,{pointerType:'touch'});assert.equal(pile.pointer,null);
  doc.body.dataset.explore='leaving';move(140);move(150);assert.equal(frames.size,0);assert.equal(pile.pointer,null);
  pile.destroy();
});

test('reduced-motion operations expose the normal headings without starting an animation loop',async()=>{
  const canvas={className:'',dataset:{},setAttribute(){},remove(){}};
  const win={innerWidth:390,innerHeight:844,requestAnimationFrame(){throw Error('unexpected motion');},cancelAnimationFrame(){},clearTimeout(){}};
  const doc={createElement:tag=>tag==='div'?{dataset:{},setAttribute(){},remove(){}}:canvas,body:{append(){}},querySelector:()=>null};
  const pile=new GlyphPile({win,doc,controller:{}});pile.available=false;pile.cells=[{x:80,y:40,w:8,h:10},{x:80,y:55,w:8,h:10}];pile.home=new Float32Array([80,40,0,80,55,0]);pile.values=pile.home.slice();
  pile.renderer={draw(){},destroy(){canvas.remove();}};
  pile.crumbMode=true;pile.loose=new Set();pile.renderer.visibleIndices=pile.loose;
  await pile.loosen([0,1],true);assert.equal(pile.values[1],835);assert.equal(pile.values[4],824);assert.equal(pile.loose.size,2);
  const row={dataset:{material:'gathering'}},heading={closest:()=>row};
  let settled=0;pile.onSettled=()=>{settled++;assert.equal(pile.canvas.hidden,false);assert.ok(pile.floorTop>800,'direct-route layout must be notified after the heap reaches the floor');};
  await pile.show();assert.equal(settled,1);await pile.assemble([heading],true);assert.equal(row.dataset.material,undefined);
  await pile.reconstruct(true);assert.equal(canvas.hidden,true);pile.destroy();
});
