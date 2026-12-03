import test from 'node:test';
import assert from 'node:assert/strict';
import {startCharacterStill} from '../site/character-still.mjs';

function fixture({initial='reduced',pending=false,settings=null}={}){
  const win=new EventTarget(),doc=new EventTarget(),frames=new Map(),nodes=[],observers=[];
  let id=0,state=initial,tuning=settings,variant=0,resolve,loads=0,paints=0,width=390,height=844;const glyphs=[];
  const pen={drawImage(){},fillRect(){},clearRect(){glyphs.length=0;},fillText(text,x,y,maxWidth){glyphs.push({text,x,y,maxWidth,font:this.font,ink:this.fillStyle});},
    getImageData(_x,_y,width,height){const data=new Uint8ClampedArray(width*height*4);data.set([0,0,0,255,128,128,128,255]);return {data};}};
  const ground={dataset:{},append(node){node.parentNode=this;},getBoundingClientRect:()=>({width,height,top:0})};
  doc.querySelector=()=>ground;doc.documentElement={};doc.hidden=false;
  doc.createElement=()=>{const node={style:{},hidden:false,setAttribute(){},getContext:()=>pen,remove(){this.parentNode=null;}};nodes.push(node);return node;};
  Object.assign(win,{getComputedStyle:()=>({color:'#8f958b'}),requestAnimationFrame:fn=>{frames.set(++id,fn);return id;},cancelAnimationFrame:key=>frames.delete(key)});
  win.MutationObserver=class{constructor(fn){observers.push(fn);}observe(){}disconnect(){}};
  win.ResizeObserver=class{observe(){}disconnect(){}};
  const gate=new Promise(r=>{resolve=r;});
  const artwork={load(){loads++;return pending?gate:Promise.resolve();},frame(){return {source:{width:390,height:844}};},paintPose(){paints++;}};
  const instance=startCharacterStill({win,doc,artwork,controller:{getState:()=>state,getCharacterSettings:()=>tuning,getWordVariant:()=>variant}});
  const flush=()=>{const jobs=[...frames.values()];frames.clear();jobs.forEach(fn=>fn());};
  return {win,doc,ground,frames,glyphs,canvas:nodes[0],sample:nodes[1],instance,flush,resolve,get loads(){return loads;},get paints(){return paints;},resize(w,h){width=w;height=h;win.dispatchEvent(new Event('resize'));},setState(value){state=value;observers[0]();},setVariant(value){variant=value;doc.dispatchEvent(new Event('bread-character-settings-change'));},setSettings(value){tuning=value;doc.dispatchEvent(new Event('bread-character-settings-change'));}};
}
const settle=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};

test('reduced motion paints glyphs once, and GPU fallback produces the same still',async()=>{
  const reduced=fixture();await settle();assert.equal(reduced.loads,1);reduced.flush();
  assert.equal(reduced.paints,1);assert.equal(reduced.canvas.hidden,false);assert.equal(reduced.frames.size,0);
  assert.equal(reduced.glyphs.length,2,'opaque source samples must become actual glyph draw calls');
  assert.equal(reduced.glyphs[0].text,'B');assert.notEqual(reduced.glyphs[1].text,reduced.glyphs[0].text);
  assert.deepEqual(reduced.glyphs.map(({x,y,maxWidth})=>({x,y,maxWidth})),[{x:6,y:6,maxWidth:12},{x:18,y:6,maxWidth:12}]);
  const fallback=fixture({initial:'ready'});assert.equal(fallback.loads,0);assert.equal(fallback.canvas.hidden,true);
  fallback.setState('fallback');await settle();fallback.flush();assert.equal(fallback.canvas.hidden,false);
  assert.deepEqual(fallback.glyphs,reduced.glyphs,'fallback must draw the same glyphs, positions, type and ink');
  reduced.win.dispatchEvent(new Event('resize'));reduced.flush();assert.equal(reduced.paints,2);assert.equal(reduced.frames.size,0);
  for(const f of [reduced,fallback]){f.setState('ready');assert.equal(f.canvas.hidden,true);assert.equal(f.frames.size,0);f.instance.destroy();}
});
test('still portrait switches between BREAD letters and the original ramp',async()=>{
  const f=fixture();await settle();f.flush();
  assert.deepEqual(f.glyphs.map(g=>g.text),['B','R']);
  f.setVariant(1);f.flush();
  assert.equal(f.glyphs[0].text,'@');
  f.setVariant(0);f.flush();
  assert.deepEqual(f.glyphs.map(g=>g.text),['B','R']);
  f.instance.destroy();
});
test('hidden and disposed fallback canvases cannot be repainted by late loads',async()=>{
  const f=fixture({pending:true});f.instance.destroy();f.resolve();await settle();assert.equal(f.paints,0);assert.equal(f.frames.size,0);assert.equal(f.canvas.parentNode,null);
  const hidden=fixture();await settle();hidden.doc.hidden=true;hidden.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(hidden.frames.size,0);assert.equal(hidden.canvas.hidden,true);hidden.instance.destroy();
});
