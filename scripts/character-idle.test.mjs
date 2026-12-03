import test from 'node:test';
import assert from 'node:assert/strict';
import {startCharacterIdle} from '../site/character-idle.mjs';
import {breathAt,breathingRow} from '../site/character-breathing.mjs';

const settle=async()=>{for(let i=0;i<10;i++)await Promise.resolve();};
function fixture(){
  const win=new EventTarget(),doc=new EventTarget(),reduced=new EventTarget(),ground={dataset:{}};
  let state='loading',id=0,now=0,mutation;
  const frames=new Map(),breaths=[],uploads=[];
  doc.hidden=false;doc.querySelector=()=>ground;reduced.matches=false;
  Object.assign(win,{matchMedia:()=>reduced,requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},
    cancelAnimationFrame:key=>frames.delete(key),MutationObserver:class{constructor(fn){mutation=fn;}observe(){}disconnect(){}}});
  const field={setSource:source=>{uploads.push(source);return Promise.resolve();}};
  const artwork={paintPose:pose=>{breaths.push(pose.breath);return 'breathing-source';}};
  const idle=startCharacterIdle({win,doc,artwork,controller:{getState:()=>state,getField:()=>field}});
  const tick=async time=>{now=time;const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(time));await settle();};
  const advance=async duration=>{const end=now+duration;while(now<end)await tick(Math.min(end,now+20));};
  return {win,doc,reduced,ground,frames,breaths,uploads,field,idle,tick,advance,
    setState(value){state=value;mutation();}};
}

test('a relaxed breath has a longer exhale and rests between cycles',()=>{
  assert.equal(breathAt(0),0);assert.equal(breathAt(2720),1);
  assert.equal(breathAt(6120),0);assert.equal(breathAt(6600),0);
  for(let t=0;t<6800;t+=31){assert.ok(breathAt(t)>=0&&breathAt(t)<=1);assert.equal(breathAt(t),breathAt(t+6800));}
  assert.ok(Math.abs(breathAt(2719)-breathAt(2721))<.00001);
});

test('breathing moves fabric while anchoring the toast, glasses and hem',()=>{
  for(const row of [0,100,242,286,350,400,566,608])assert.deepEqual(breathingRow(row,1),{expand:0,lift:0});
  assert.deepEqual(breathingRow(460,0),{expand:0,lift:0});
  const chest=breathingRow(460,1);assert.ok(chest.expand>0&&chest.expand<=.018);assert.ok(chest.lift>0&&chest.lift<=.006);
  for(let row=0;row<608;row++){
    const a=breathingRow(row,1),b=breathingRow(row+1,1);
    assert.ok(Math.abs(a.expand-b.expand)<.0006);assert.ok(Math.abs(a.lift-b.lift)<.0002);
  }
});

test('source breathing waits for readiness and uploads at a bounded cadence',async()=>{
  const f=fixture();assert.equal(f.frames.size,0);f.setState('ready');await f.tick(0);await f.advance(1000);
  assert.ok(f.uploads.length>=16&&f.uploads.length<=25);assert.ok(f.breaths.at(-1)>f.breaths[0]);
  f.setState('idle');assert.equal(f.frames.size,0);const count=f.uploads.length;await f.tick(3000);assert.equal(f.uploads.length,count);f.idle.destroy();
});

test('hidden pages, reduced motion and page-cache suspension stop source updates',async()=>{
  const f=fixture();f.setState('ready');await f.tick(0);
  f.doc.hidden=true;f.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(f.frames.size,0);
  f.doc.hidden=false;f.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(f.frames.size,1);
  f.reduced.matches=true;f.reduced.dispatchEvent(new Event('change'));assert.equal(f.frames.size,0);
  f.reduced.matches=false;f.reduced.dispatchEvent(new Event('change'));assert.equal(f.frames.size,1);
  f.win.dispatchEvent(new Event('pagehide'));assert.equal(f.frames.size,0);
  f.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(f.frames.size,0);
  f.win.dispatchEvent(new Event('pageshow'));assert.equal(f.frames.size,1);
  f.idle.destroy();f.win.dispatchEvent(new Event('pageshow'));assert.equal(f.frames.size,0);
});

test('breath duration stays consistent when browser frames arrive slowly',async()=>{
  const f=fixture();f.setState('ready');await f.tick(0);await f.tick(2720);
  assert.equal(f.breaths.at(-1),1);
  await f.tick(6120);assert.equal(f.breaths.at(-1),0);f.idle.destroy();
});

test('an explicit portfolio hold survives visibility changes until released',async()=>{
  const f=fixture();f.setState('ready');await f.tick(0);f.idle.setPaused(true);
  f.doc.dispatchEvent(new Event('visibilitychange'));f.win.dispatchEvent(new Event('pageshow'));
  assert.equal(f.frames.size,0);f.idle.setPaused(false);assert.equal(f.frames.size,1);f.idle.destroy();
});

test('an in-flight GPU upload prevents overlapping source rewrites',async()=>{
  const f=fixture();let finish;
  f.field.setSource=()=>new Promise(resolve=>{finish=resolve;});
  f.setState('ready');await f.tick(0);await f.advance(400);assert.equal(f.breaths.length,1);
  finish();await settle();await f.advance(60);assert.equal(f.breaths.length,2);
  finish();await settle();f.idle.destroy();
});
