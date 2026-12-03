import test from 'node:test';
import assert from 'node:assert/strict';
import {createCharacterArrival} from '../site/character-arrival.mjs';

function fixture(){
  const win=new EventTarget(),doc=new EventTarget(),ground={dataset:{state:'loading'}},calls=[],timers=new Map(),frames=new Map();
  let mutation,id=0;
  doc.querySelector=()=>ground;doc.hidden=false;
  win.matchMedia=()=>({matches:false});
  win.MutationObserver=class{constructor(fn){mutation=fn;}observe(){}disconnect(){}};
  win.setTimeout=fn=>{timers.set(++id,fn);return id;};win.clearTimeout=key=>timers.delete(key);
  win.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};win.cancelAnimationFrame=key=>frames.delete(key);
  const handle={field:{canvas:{}},pause(){calls.push(['pause']);},play(){calls.push(['play']);},update(value){calls.push(['update',value]);},destroy(){calls.push(['destroy']);}};
  const arrival=createCharacterArrival({win,doc,load:async()=>({background(_stage,options){calls.push(['mount',options]);return handle;}})});
  const state=value=>{ground.dataset.state=value;mutation();};
  const flush=(jobs,time)=>{const pending=[...jobs.values()];jobs.clear();pending.forEach(fn=>fn(time));};
  return {win,doc,ground,calls,timers,frames,arrival,handle,state,reveal:()=>flush(timers),tick:time=>flush(frames,time)};
}

test('the initial still is the same native canvas held at rest throughout the reveal',async()=>{
  const f=fixture(),engine=await f.arrival.load(),bg=engine.background({}, {speed:.65,look:{drift:.32,contrast:1.18}});
  assert.equal(bg.field.canvas,f.handle.field.canvas);
  const options=f.calls[0][1];assert.equal(options.speed,0);assert.equal(options.look.drift,0);assert.equal(options.look.contrast,1.18);
  bg.play();assert.deepEqual(f.calls.at(-1),['pause']);
  f.state('ready');assert.equal(f.ground.dataset.arrival,'still');assert.equal(f.timers.size,1);
  assert.equal(f.calls.some(([call])=>call==='play'),false);
  f.reveal();assert.equal(f.ground.dataset.arrival,'live');assert.ok(f.calls.some(([call])=>call==='play'));
  f.tick(0);assert.deepEqual(f.calls.at(-1),['update',{look:{drift:0}}]);
  f.tick(600);assert.deepEqual(f.calls.at(-1),['update',{look:{drift:.16}}]);
  f.tick(1200);assert.deepEqual(f.calls.at(-1),['update',{look:{drift:.32}}]);
  assert.equal(f.frames.size,0);f.arrival.destroy();
});

test('destroying the scene or changing to fallback cancels a pending motion handoff',async()=>{
  for(const dispose of [false,true]){
    const f=fixture(),engine=await f.arrival.load(),bg=engine.background({}, {speed:.65,look:{drift:.32}});
    f.state('ready');if(dispose)bg.destroy();else f.state('fallback');
    f.reveal();f.tick(1500);assert.equal(f.calls.some(([call])=>call==='play'),false);
    assert.equal(f.frames.size,0);f.arrival.destroy();
  }
});

test('a hidden first frame stays frozen until the page becomes visible again',async()=>{
  const f=fixture(),engine=await f.arrival.load();engine.background({}, {speed:.65,look:{drift:.32}});
  f.state('ready');f.doc.hidden=true;f.reveal();assert.equal(f.calls.some(([call])=>call==='play'),false);
  f.doc.hidden=false;f.doc.dispatchEvent(new Event('visibilitychange'));f.reveal();
  assert.equal(f.ground.dataset.arrival,'live');f.arrival.destroy();
});
