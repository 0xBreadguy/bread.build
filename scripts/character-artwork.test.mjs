import test from 'node:test';
import assert from 'node:assert/strict';
import {characterComposition,createCharacterArtwork} from '../site/character-artwork.mjs';
import {startFieldBackground} from '../site/field-background.mjs';
import {FIELD_CONFIG} from '../site/field-config.mjs';

const completePen=pen=>Object.assign(Object.fromEntries(['setTransform','transform','translate','scale','rotate','save','restore','beginPath','closePath','moveTo','lineTo','bezierCurveTo','quadraticCurveTo','arc','ellipse','clip','fill','stroke','clearRect','fillRect','drawImage'].map(name=>[name,()=>{}])),pen);

const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};

test('the resting landing loads only the original base sheet',async()=>{
  const decoded=[];
  const win={Image:class{decode(){decoded.push(this.src);return Promise.resolve();}}};
  const doc={createElement:()=>({}),body:{dataset:{}}};
  const art=createCharacterArtwork({win,doc});
  await art.load();await art.load();
  assert.equal(decoded.length,1);
  assert.ok(decoded[0].endsWith('/assets/character/v2/base.webp'));
});

test('breathing repaints the hoodie on the original source without translating the whole portrait',async()=>{
  const draws=[],wholeTransforms=[];
  const pen=completePen({drawImage:(...args)=>draws.push(args),translate:(...args)=>wholeTransforms.push(args)});
  const source={getContext:()=>pen};let created=0;
  const doc={createElement:()=>created++?{getContext:()=>completePen({})}:source,
    body:{dataset:{},scrollHeight:900},documentElement:{scrollHeight:900}};
  const win={scrollY:0,Image:class{decode(){return Promise.resolve();}}};
  const art=createCharacterArtwork({win,doc});await art.load();art.frame({width:1440,height:900});
  draws.length=0;art.paintPose({breath:0});const rest=draws[0];
  draws.length=0;art.paintPose({breath:1});
  const head=draws[0];assert.equal(head[0],rest[0],'both states use the same original portrait');
  assert.deepEqual(head.slice(1,5),[0,0,704,400]);
  assert.deepEqual(head.slice(5,8),rest.slice(1,4),'head position and width remain fixed');
  assert.ok(draws.slice(1).some(row=>row[7]>head[7]),'fabric expands before glyph conversion');
  assert.equal(wholeTransforms.length,0,'no whole-character translation');
});

test('responsive crops retain identifying features, bounded parallax and texture, and the phone bottom bleed',()=>{
  for(const [width,height] of [[320,900],[390,900],[768,900],[2560,900],[320,568],[390,844],[390,1366],[600,390],[600,568],[768,1024],[801,1600],[1440,600],[1440,900],[2560,1440]]){
    const c=characterComposition(width,height,6200);
    assert.ok(c.size>width*.8);assert.ok(c.x+c.size>width*(width<=600?.85:1));
    for(const lensX of width<=600?[.73]:[.50,.73]){
      const x=c.x+c.size*lensX;
      assert.ok(x>0&&x<width,`lens ${lensX} is in view at ${width}px`);
    }
    const eyeY=c.y+c.size*.41;
    assert.ok(eyeY>c.height-height&&eyeY<height,'eyes stay visible throughout the parallax range');
    assert.ok(c.height<=height*1.15);
    assert.ok(c.textureWidth<=1536);assert.ok(c.textureHeight<=3072);
    assert.ok(Math.abs(c.textureWidth/c.textureHeight-width/c.height)<.002);
    assert.equal(c.focus.y,0);
    const travel=6200-height;
    assert.equal(characterComposition(width,height,6200,travel/2).focus.y,.5);
    assert.equal(characterComposition(width,height,6200,travel).focus.y,1);
    assert.equal(characterComposition(width,height,6200,9000).focus.y,1);
    assert.equal(characterComposition(width,height,6200,-100).focus.y,0);
    if(width<=600){
      assert.ok(eyeY<height*.5,'phone face stays in the upper half');
      assert.ok(c.size>=height*.9&&c.x<width*.05,'phone character remains large and left-biased');
      assert.equal(c.y+c.size,height+24,'bottom bleed keeps the cut edge at the page boundary');
      assert.equal(c.height,height,'phone source has no moving cover crop at its bottom');
    }
  }
});

test('scroll and document length reuse source pixels; viewport resizing repaints once',async()=>{
  const draws=[],source={getContext:()=>completePen({setTransform(){},fillRect(){},drawImage:(...args)=>draws.push(args)})};
  let decodes=0;
  const win={scrollY:0,Image:class{decode(){decodes++;return Promise.resolve();}}};
  let created=0;
  const doc={createElement:()=>created++?{getContext:()=>completePen({fillRect(){},drawImage(){}})}:source,documentElement:{scrollHeight:4000},body:{scrollHeight:4000}};
  const art=createCharacterArtwork({win,doc,animated:true});
  assert.equal(decodes,0);await art.load();const loaded=decodes;await art.load();assert.equal(decodes,loaded,'loaded sheets are reused');
  const first=art.frame({width:1440,height:900});
  const initialDraws=draws.length;assert.ok(initialDraws>0);win.scrollY=1550;
  const middle=art.frame({width:1440,height:900});
  assert.equal(first.source,middle.source);assert.equal(first.key,middle.key);
  assert.equal(middle.focus.y,.5);assert.equal(draws.length,initialDraws);
  doc.body.scrollHeight=5000;const resized=art.frame({width:1440,height:900});
  assert.equal(first.key,resized.key);assert.equal(draws.length,initialDraws);
  assert.notEqual(middle.focus.y,resized.focus.y);
  const viewportResized=art.frame({width:1440,height:800});
  assert.notEqual(first.key,viewportResized.key);assert.equal(draws.length,initialDraws+1);
  art.frame({width:1440,height:800});assert.equal(draws.length,initialDraws+1,'the same resized viewport must reuse its repaint');
  assert.equal(art.look.drift,.32);assert.equal(art.look.fit,'cover');
});

test('hero crop follows its local scroll position rather than document length',async()=>{
  const source={getContext:()=>completePen({setTransform(){},fillRect(){},drawImage(){}})};
  const win={scrollY:4500,Image:class{decode(){return Promise.resolve();}}};
  const doc={createElement:()=>source,body:{dataset:{fieldScope:'hero'},scrollHeight:9000},documentElement:{scrollHeight:9000}};
  const art=createCharacterArtwork({win,doc,animated:true});await art.load();
  assert.equal(art.frame({width:1440,height:800,top:112}).focus.y,0);
  assert.equal(art.frame({width:1440,height:800,top:-400}).focus.y,.5);
  assert.equal(art.frame({width:1440,height:800,top:-800}).focus.y,1);
});

function fixture({defer=false,reduced=false,imageGate=null,sourceGate=null,badImage=false,stored=null}={}){
  const calls=[],win=new EventTarget(),doc=new EventTarget(),motion=new EventTarget();
  const timers=new Map(),frames=new Map();let id=0;
  const pen={clearRect(){},drawImage:()=>calls.push(['copy']),getImageData:()=>({data:new Uint8ClampedArray(96*64*4).fill(255)}),setTransform(){},fillRect(){}};
  const canvas=()=>({width:1440,height:900,style:{},isConnected:true,className:'',setAttribute(){},getContext:()=>completePen(pen)});
  const ground={dataset:{},append(){}};
  const stage={getBoundingClientRect:()=>({left:0,top:0,width:1440,height:900}),replaceChildren:()=>calls.push(['clear'])};
  const copy={getBoundingClientRect:()=>({left:144,top:250-win.scrollY,width:700,height:200})};
  doc.documentElement={scrollHeight:4000};doc.body={scrollHeight:4000};doc.hidden=false;
  doc.createElement=canvas;doc.querySelector=s=>({'.ascii-ground':ground,'.ascii-stage':stage,'#intro-title':copy})[s];
  win.scrollY=0;win.navigator={};win.localStorage={getItem:()=>stored,setItem(){}};
  win.getComputedStyle=()=>({getPropertyValue:name=>name==='--muted'?'#555f52':'#f7f6f1'});
  win.setTimeout=win.setInterval=fn=>{timers.set(++id,fn);return id;};
  win.clearTimeout=win.clearInterval=key=>timers.delete(key);
  win.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};win.cancelAnimationFrame=key=>frames.delete(key);
  win.MutationObserver=class{constructor(fn){this.callback=fn;win.themeObserver=this;}observe(){}disconnect(){calls.push(['theme-disconnect']);}};
  win.ResizeObserver=class{constructor(fn){this.callback=fn;win.layoutObserver=this;}observe(){}disconnect(){calls.push(['layout-disconnect']);}};
  win.IntersectionObserver=class{constructor(fn){this.callback=fn;win.visibilityObserver=this;}observe(){}disconnect(){calls.push(['visibility-disconnect']);}};
  motion.matches=reduced;win.matchMedia=()=>motion;
  win.Image=class{decode(){calls.push(['image']);return badImage?Promise.reject(Error('bad image')):imageGate?.promise??Promise.resolve();}};
  const art=createCharacterArtwork({win,doc,animated:true});
  const field={settings:{},canvas:canvas(),ready:Promise.resolve(),setSource:source=>{calls.push(['source',source]);return sourceGate?.promise??Promise.resolve();},
    update:options=>{Object.assign(field.settings,options);calls.push(['update',options]);},resize:()=>calls.push(['resize']),redraw:()=>calls.push(['redraw']),pointer:(...xy)=>calls.push(['pointer',...xy])};
  const engine={wordField:{},glyphFieldTier:()=> 'gpu',background:(_stage,options)=>{
    let cachedLook={...options.look};win.retheme=()=>field.update(cachedLook);
    calls.push(['mount',options]);return {supported:true,field,update:next=>{cachedLook={...cachedLook,...next.look};field.update({...cachedLook,...('ink'in next?{ink:next.ink}:{})});},play:()=>calls.push(['play']),pause:()=>calls.push(['pause']),destroy:()=>calls.push(['destroy'])};
  }};
  const controller=startFieldBackground({win,doc,artwork:art,defer,motionQuery:motion,load:async()=>engine});
  const flush=()=>{const jobs=[...frames.values()];frames.clear();for(const job of jobs)job();};
  return {win,doc,motion,ground,calls,field,controller,flush};
}

test('theme recoloring preserves the live portrait crop without rebuilding its source',async()=>{
  const f=fixture();await settle();
  const focus={...f.field.settings.focus},sources=f.calls.filter(x=>x[0]==='source').length;
  f.win.getComputedStyle=()=>({getPropertyValue:name=>name==='--muted'?'#123456':'#f7f6f1'});
  f.win.themeObserver.callback();
  f.win.retheme();
  assert.equal(f.field.settings.ink,'#647a8e','a theme change must actually update the rendered ink');
  assert.deepEqual(f.field.settings.focus,focus);
  assert.equal(f.calls.filter(x=>x[0]==='source').length,sources);
  assert.equal(f.calls.filter(x=>x[0]==='mount').length,1);
});

test('one native field owns the portrait source and scrolling updates only its crop',async()=>{
  const f=fixture();await settle();
  assert.equal(f.ground.dataset.state,'ready');assert.equal(f.ground.dataset.artwork,'oversized-character');
  assert.equal(f.calls.filter(x=>x[0]==='mount').length,1);
  const options=f.calls.find(x=>x[0]==='mount')[1];
  assert.equal(options.cellSize,12);assert.equal(options.charset,' BREAD');
  assert.equal(options.clear,false);assert.equal(options.look.clear,false);
  assert.equal(f.calls.filter(x=>x[0]==='source').length,1);
  f.win.scrollY=1550;f.win.dispatchEvent(new Event('scroll'));f.flush();
  assert.ok(f.calls.some(x=>x[0]==='update'&&x[1].focus?.y===.5));
  assert.equal(f.calls.filter(x=>x[0]==='source').length,1);
  f.doc.body.scrollHeight=5000;f.win.layoutObserver.callback();f.flush();await settle();
  assert.equal(f.calls.filter(x=>x[0]==='source').length,1);
  f.controller.destroy();
});

test('the lettering toggle switches between the original ASCII ramp and BREAD without remounting',async()=>{
  const f=fixture();await settle();
  f.controller.setWordVariant(1);
  assert.equal(f.controller.getCharacterSettings().wordVariant,1);
  assert.equal(f.field.settings.charset,FIELD_CONFIG.charset);
  assert.equal(f.calls.filter(x=>x[0]==='mount').length,1);
  f.controller.setWordVariant(0);
  assert.equal(f.field.settings.charset,' BREAD');
  f.controller.destroy();
});

test('reduced motion skips both the image and renderer, then can resume',async()=>{
  const f=fixture({reduced:true});await settle();assert.equal(f.ground.dataset.state,'reduced');
  assert.equal(f.calls.some(x=>x[0]==='image'||x[0]==='mount'),false);
  f.motion.matches=false;f.motion.dispatchEvent(new Event('change'));await settle();
  assert.equal(f.ground.dataset.state,'ready');
  f.motion.matches=true;f.motion.dispatchEvent(new Event('change'));
  assert.equal(f.ground.dataset.state,'reduced');assert.ok(f.calls.some(x=>x[0]==='destroy'));
  f.controller.destroy();
});

test('late image or source loads cannot restore a destroyed controller',async()=>{
  for(const kind of ['imageGate','sourceGate']){
    const gate=deferred(),f=fixture({[kind]:gate});await settle();
    f.controller.destroy();const count=f.calls.length;gate.resolve();await settle();
    assert.equal(f.ground.dataset.state,'disposed');assert.equal(f.calls.length,count);
  }
});

test('failed portrait loads enter fallback without mounting the native field',async()=>{
  const f=fixture({badImage:true});await settle();
  assert.equal(f.ground.dataset.state,'fallback');
  assert.equal(f.calls.some(x=>x[0]==='mount'),false);f.controller.destroy();
});

test('hidden tabs and page cache transitions retain lifecycle control',async()=>{
  const f=fixture();await settle();f.doc.hidden=true;f.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.ground.dataset.state,'idle');
  f.doc.hidden=false;f.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(f.ground.dataset.state,'ready');
  f.win.dispatchEvent(new Event('pagehide'));assert.equal(f.ground.dataset.state,'suspended');
  f.win.dispatchEvent(new Event('pageshow'));await settle();assert.equal(f.ground.dataset.state,'ready');
  assert.equal(f.calls.filter(x=>x[0]==='source').length,2);f.controller.destroy();
});

test('a legacy stored pause does not disable autoplay or override reduced motion',async()=>{
  const f=fixture({stored:'off'});await settle();
  assert.equal(f.ground.dataset.state,'ready');
  assert.equal(f.calls.filter(x=>x[0]==='mount').length,1);
  f.controller.destroy();
  const reduced=fixture({stored:'off',reduced:true});await settle();
  assert.equal(reduced.ground.dataset.state,'reduced');
  assert.equal(reduced.calls.some(x=>x[0]==='mount'),false);reduced.controller.destroy();
});

test('leaving the hero pauses work and returning refreshes the same field',async()=>{
  const f=fixture();await settle();
  f.win.visibilityObserver.callback([{isIntersecting:false}]);
  assert.equal(f.ground.dataset.state,'idle');
  const count=f.calls.length;
  f.win.scrollY=1400;f.win.dispatchEvent(new Event('scroll'));f.flush();
  assert.equal(f.calls.length,count);
  f.win.visibilityObserver.callback([{isIntersecting:true}]);
  assert.equal(f.ground.dataset.state,'ready');
  assert.equal(f.calls.filter(x=>x[0]==='mount').length,1);
  assert.ok(f.calls.slice(count).some(x=>x[0]==='resize'));
  f.controller.destroy();assert.ok(f.calls.some(x=>x[0]==='visibility-disconnect'));
});

test('the landing ignores cursor movement and keeps native pointer effects disabled',async()=>{
  const f=fixture();await settle();
  const event=new Event('pointermove');Object.assign(event,{clientX:200,clientY:200,pointerType:'mouse'});
  f.win.dispatchEvent(event);assert.equal(f.calls.some(call=>call[0]==='pointer'),false);
  const options=f.calls.find(call=>call[0]==='mount')[1];
  assert.equal(options.cursor,false);assert.equal(options.look.hover,'none');assert.equal(options.look.fluid,false);
  assert.equal(options.look.trail.strength,0);
  f.controller.destroy();
});


test('direct Explore can defer the portrait until capture or returning home needs it',async()=>{
  const f=fixture({defer:true});await settle();
  assert.equal(f.controller.getState(),'deferred');assert.equal(f.calls.some(row=>row[0]==='image'||row[0]==='mount'),false);
  assert.equal(f.controller.prepare(),true);await settle();assert.equal(f.controller.getState(),'ready');
  assert.equal(f.controller.prepare(),false);assert.equal(f.calls.filter(row=>row[0]==='mount').length,1);f.controller.destroy();
});
