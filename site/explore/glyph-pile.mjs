import {PileCache,PILE_CACHE_VERSION,pileCacheKey,canvasBlob,sourceCanvas} from './pile-cache.mjs';
import {extractGlyphs} from './glyph-capture.mjs';
import {GlyphPhysics} from './physics-client.mjs';
import {GlyphGrab} from './glyph-grab.mjs';
import {GlyphRenderer,warmGlyphRenderer} from './glyph-renderer.mjs';
import {revealEntry} from './motion.mjs';
import {measureAssembly,assemblyStreams,textRevealClip,graphFlight,graphRevealClip} from './glyph-assembly.mjs';

const clamp=value=>Math.max(0,Math.min(1,value));
const ease=value=>{const t=clamp(value);return t*t*(3-2*t);};
const easeOut=value=>1-(1-clamp(value))**3;

export class GlyphPile{
  constructor({win=window,doc=document,controller}){
    this.win=win;this.doc=doc;this.controller=controller;this.canvas=doc.createElement('canvas');
    this.canvas.className='explore-pile';this.canvas.setAttribute('aria-hidden','true');this.canvas.hidden=true;doc.body.append(this.canvas);
    this.renderer=new GlyphRenderer({win,doc,canvas:this.canvas});this.physics=new GlyphPhysics({win});
    this.cells=[];this.home=null;this.values=null;this.borrowed=[];this.overrides=new Map();this.headings=[];this.textGroups=[];
    this.visible=false;this.frame=0;this.simFrame=0;this.simRunning=false;this.simSerial=0;this.serial=0;this.destroyed=false;this.available=true;
    this.width=win.innerWidth;this.height=win.innerHeight;this.timing={frames:0,workerMs:0,maxWorkerMs:0};
    this.viewOffset=0;this.reading=false;this.readingFrame=0;this.cache=new PileCache({indexedDB:win.indexedDB});this.preparation=0;
    this.lifecycle=new AbortController();
    this.reduced=win.matchMedia?.('(prefers-reduced-motion: reduce)');this.finePointer=win.matchMedia?.('(hover: hover) and (pointer: fine)');
    this.grab=new GlyphGrab(this);
    const suspend=()=>{this.resetBrush();this.resumePhysics=this.simRunning;void this.pauseSimulation();};
    const resume=()=>{if(this.resumePhysics&&this.visible&&!this.doc.hidden){this.resumePhysics=false;this.runSimulation();}};
    doc.addEventListener?.('visibilitychange',()=>doc.hidden?suspend():resume(),{signal:this.lifecycle.signal});
    win.addEventListener?.('pagehide',suspend,{signal:this.lifecycle.signal});win.addEventListener?.('pageshow',resume,{signal:this.lifecycle.signal});
    doc.addEventListener?.('pointermove',event=>this.trackBrush(event),{passive:true,signal:this.lifecycle.signal});
    doc.addEventListener?.('pointerout',event=>{if(!event.relatedTarget)this.resetBrush();},{passive:true,signal:this.lifecycle.signal});
    win.addEventListener?.('blur',()=>this.resetBrush(),{signal:this.lifecycle.signal});
    this.reduced?.addEventListener?.('change',()=>{this.resetBrush();this.grab.sync();},{signal:this.lifecycle.signal});
  }
  cacheKey(){
    return pileCacheKey({width:this.win.innerWidth,height:this.win.innerHeight,dpr:this.win.devicePixelRatio||1,
      settings:this.controller.getCharacterSettings?.()??{},reduced:!!this.reduced?.matches,agent:this.win.navigator?.userAgent??''});
  }
  currentInk(){return this.win.getComputedStyle(this.doc.querySelector('.ascii-ground')).getPropertyValue('--character-ink').trim();}
  portraitCanvas(){
    this.controller.prepare?.();
    const ground=this.doc.querySelector('.ascii-ground');
    const ready=()=>{
      const state=this.controller.getState?.();
      const canvas=['ready','idle','paused'].includes(state)?this.controller.getField()?.canvas:
        ['fallback','reduced'].includes(state)?ground?.querySelector('.character-still:not([hidden])'):null;
      return canvas?.width&&canvas?.height?canvas:null;
    };
    const canvas=ready();if(canvas)return Promise.resolve(canvas);
    return new Promise(resolve=>{
      let timer,observer;const signal=this.lifecycle.signal;
      const done=()=>{observer?.disconnect();this.win.clearTimeout(timer);signal.removeEventListener('abort',done);resolve(ready());};
      observer=new this.win.MutationObserver(()=>{if(ready())done();});
      observer.observe(ground,{attributes:true,subtree:true,childList:true,attributeFilter:['data-state','hidden','width','height']});
      signal.addEventListener('abort',done,{once:true});timer=this.win.setTimeout(done,9000);
      if(this.destroyed||ready())done();
    });
  }
  async restoreCache(){
    const generation=++this.preparation,key=this.cacheKey();
    const record=await this.cache.read(key);
    if(this.destroyed||generation!==this.preparation)return true;
    this.canvas.dataset.cacheReason=this.cache.lastReadReason??(record?'hit':'not-found');
    if(!record){this.canvas.dataset.cache='miss';return false;}
    try{
      if(!await this.installVisual(record,generation))return true;
      this.startRestoring(record,generation);this.onSettled?.();return true;
    }catch{
      void this.cache.remove(key,record.revision);return false;
    }
  }
  async installVisual(record,generation){
    const source=await sourceCanvas(this.win,this.doc,record.source);
    if(this.destroyed||generation!==this.preparation)return false;
    await this.renderer.init({software:true});
    if(this.destroyed||generation!==this.preparation)return false;
    this.cells=record.cells;this.home=record.home;this.values=record.values.slice();this.captureBox=record.captureBox;
    this.width=record.width;this.height=record.height;this.fromHero=true;this.captureKey=record.key;this.cacheSaved=true;
    this.interactionTop=this.floorTop;
    this.renderer.setMaterial(source,this.cells,record.opacity);
    if(record.ink!==this.currentInk())this.renderer.retheme(this.currentInk());
    this.renderer.draw(this.values);this.visible=true;this.canvas.hidden=false;this.worldReady=false;
    this.canvas.dataset.cache='hit';this.canvas.dataset.glyphCount=String(this.cells.length);this.canvas.dataset.renderer='canvas';
    this.grab.sync();
    return true;
  }
  startRestoring(record,generation){
    const restoring=this.restorePhysics(record,generation).finally(()=>{if(this.restoring===restoring)this.restoring=null;});
    this.restoring=restoring;return restoring;
  }
  async ensurePhysics(){
    await this.restoring;
    return this.worldReady;
  }
  async restorePhysics(record,generation){
    // Give the small visual record a paint opportunity before reading the large
    // solver snapshot. Pixi initialization does not gate physical readiness.
    await new Promise(resolve=>{
      let frame=0,later=0;const signal=this.lifecycle.signal;
      const done=()=>{this.win.cancelAnimationFrame?.(frame);this.win.clearTimeout(timer);this.win.clearTimeout(later);signal.removeEventListener('abort',done);resolve();};
      // A hidden/throttled tab must not leave navigation waiting for a frame.
      const timer=this.win.setTimeout(done,50);
      signal.addEventListener('abort',done,{once:true});
      if(this.win.requestAnimationFrame)frame=this.win.requestAnimationFrame(()=>{later=this.win.setTimeout(done,0);});
      else later=this.win.setTimeout(done,0);
      if(signal.aborted)done();
    });
    if(this.destroyed||generation!==this.preparation)return;
    if(record.revision)void this.cache.touch(record);
    if(!record.hasPhysics||this.reduced?.matches)return;
    try{
      const [saved]=await Promise.all([this.cache.readPhysics(record),this.physics.warm()]);
      if(this.destroyed||generation!==this.preparation||this.reduced?.matches)return;
      if(!saved)throw Error('Cached physics unavailable');
      const state=await this.physics.request('restore',{saved,cells:this.cells},[saved.bytes.buffer]);
      if(this.destroyed||generation!==this.preparation)return;
      if(state.values?.length!==record.values.length||state.values.some((value,i)=>value!==record.values[i]))throw Error('Cached pile state differs from its cutouts');
      this.accept(state);this.worldReady=true;this.canvas.dataset.physics='restored';
      void this.upgradeRenderer(generation);
    }catch{
      if(this.destroyed||generation!==this.preparation)return;
      this.available=false;this.canvas.dataset.physics='unavailable';if(record.revision)void this.cache.remove(record.key,record.revision);
    }
  }
  async upgradeRenderer(generation){
    if(this.upgradingRenderer||this.renderer.renderer)return;
    this.upgradingRenderer=true;
    const canvas=this.doc.createElement('canvas');canvas.className=this.canvas.className;canvas.hidden=true;canvas.setAttribute('aria-hidden','true');
    const renderer=new GlyphRenderer({win:this.win,doc:this.doc,canvas});
    try{
      await renderer.init();
      if(this.destroyed||generation!==this.preparation||this.reduced?.matches){renderer.destroy();return;}
      const old=this.renderer;renderer.offsetY=this.viewOffset;
      renderer.setMaterial(old.snapshot,this.cells,old.opacity);renderer.draw(this.values,this.overrides);
      const replacement=renderer.canvas;Object.assign(replacement.dataset,this.canvas.dataset);replacement.dataset.renderer=renderer.renderer?'pixi':'canvas';
      this.canvas.before(replacement);replacement.hidden=!this.visible;this.canvas=replacement;this.renderer=renderer;old.destroy();
    }catch{renderer.destroy();}finally{this.upgradingRenderer=false;}
  }
  async saveCache(){
    if(this.cacheSaved||this.savingCache||this.grab.active||this.destroyed||!this.visible||!this.fromHero||this.captureKey!==this.cacheKey()||this.crumbMode||this.borrowed.length||this.cameoActive||!this.renderer.snapshot?.toBlob
      ||this.width!==this.win.innerWidth||this.height!==this.win.innerHeight)return;
    if(!this.reduced?.matches&&(!this.available||!this.worldReady))return;
    this.savingCache=true;const generation=this.preparation,key=this.cacheKey();
    const record={version:PILE_CACHE_VERSION,key,created:Date.now(),width:this.width,height:this.height,captureBox:this.captureBox,
      cells:this.cells,home:this.home?.slice(),values:this.values?.slice(),opacity:this.renderer.opacity,ink:this.currentInk()};
    try{
      const [source,saved]=await Promise.all([canvasBlob(this.renderer.snapshot),this.worldReady&&!this.reduced?.matches?this.physics.request('save'):null]);
      if(!source||this.destroyed||generation!==this.preparation)return;
      record.source=source;record.physics=saved?.saved??null;
      const written=await this.cache.write(record);if(generation===this.preparation)this.cacheSaved=written;
    }catch{}finally{this.savingCache=false;}
  }
  resetBrush(){this.pointer=null;this.pendingBrush=null;}
  trackBrush(event){
    if(this.grab.active||event.pointerType!=='mouse'||event.buttons||!this.visible||this.crumbMode||this.frame||this.readingFrame||this.cameoActive||this.destroyed||this.doc.hidden||!this.available||this.doc.body.dataset?.explore!=='open'
      ||this.reduced?.matches||!this.finePointer?.matches
      ||event.target?.closest?.('a,button,input,textarea,select,[contenteditable],.explore-list')){this.resetBrush();return;}
    const x=event.clientX,y=event.clientY-this.viewOffset;
    if(y<Math.max(this.height*.55,(this.interactionTop??this.height)-36)){this.resetBrush();return;}
    if(!this.worldReady){this.resetBrush();return;}
    const previous=this.pendingBrush?{x:this.pendingBrush.x-this.pendingBrush.dx,y:this.pendingBrush.y-this.pendingBrush.dy}:this.pointer;
    this.pointer={x,y};if(!previous)return;
    this.pendingBrush={x,y,dx:x-previous.x,dy:y-previous.y};
    if(Math.hypot(this.pendingBrush.dx,this.pendingBrush.dy)>=.25)this.runSimulation();
  }
  get pile(){return this.cells.map((_,i)=>({x:this.values?.[i*3]??0,y:this.values?.[i*3+1]??this.height}));}
  get materialTop(){let top=this.height;this.cells.forEach((cell,i)=>{if(!this.overrides.has(i))top=Math.min(top,(this.values?.[i*3+1]??this.height)-cell.h/2);});return top;}
  get floorTop(){return Math.max(this.height*.55,this.materialTop);}
  get readingBand(){return this.width<=600?56:72;}
  stopReading(){
    if(this.readingFrame)this.win.cancelAnimationFrame(this.readingFrame);this.readingFrame=0;
    this.finishReading?.();this.finishReading=null;
  }
  setReading(reading,reduced=false){
    this.grab.cancel();this.stopReading();this.reading=reading;this.resetBrush();
    // A camera move, not a second physics model: the actual pile and collisions
    // stay intact. Borrowed pieces use screen coordinates and remain unshifted.
    const target=reading?(this.breadReservation||this.breadToken!=null?this.viewOffset:Math.max(0,this.height-this.readingBand-this.materialTop)):0,start=this.viewOffset;
    const paint=value=>{this.viewOffset=value;this.renderer.offsetY=value;this.canvas.dataset.reading=String(reading);this.renderer.draw(this.values,this.overrides);this.grab.sync();if(this.breadPose)this.onBreadPose?.(this.breadPose);};
    if(reduced||Math.abs(target-start)<2){paint(target);return Promise.resolve();}
    return new Promise(resolve=>{
      this.finishReading=resolve;let elapsed=0,previous=null;
      const tick=time=>{
        this.readingFrame=0;if(this.destroyed){this.finishReading=null;resolve();return;}
        if(previous!==null&&!this.doc.hidden)elapsed+=Math.min(50,Math.max(0,time-previous));previous=time;
        const t=clamp(elapsed/600);paint(start+(target-start)*easeOut(t));
        if(t>=1){this.finishReading=null;this.grab.sync();resolve();}else this.readingFrame=this.win.requestAnimationFrame(tick);
      };
      this.readingFrame=this.win.requestAnimationFrame(tick);
    });
  }
  warm(){
    if(!this.warming)this.warming=Promise.all([Promise.resolve().then(()=>this.physics.warm()),warmGlyphRenderer()]).catch(()=>{this.available=false;});
    return this.warming;
  }
  async capture(cause='entry',{held=false}={}){
    await this.restoring;this.preparation++;this.cacheSaved=false;
    this.breadToken=null;this.breadPose=null;
    this.stop();this.stopReading();this.reading=false;this.viewOffset=0;this.renderer.offsetY=0;
    await this.pauseSimulation();
    this.width=this.win.innerWidth;this.height=this.win.innerHeight;this.captureKey=this.cacheKey();
    const reduced=this.win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if(!reduced)await this.warm();if(this.destroyed)return false;
    const canvas=await this.portraitCanvas();if(!canvas||this.destroyed)return false;
    const field=this.controller.getField();
    field?.redraw();
    const box=canvas.getBoundingClientRect(),snapshot=this.doc.createElement('canvas');snapshot.width=canvas.width;snapshot.height=canvas.height;
    const pen=snapshot.getContext('2d',{willReadFrequently:true});if(!pen)return false;
    try{
      pen.drawImage(canvas,0,0);const pixels=pen.getImageData(0,0,snapshot.width,snapshot.height).data;
      const settings=this.controller.getCharacterSettings?.()??{cellSize:12,cellAspect:1};
      const ratio=snapshot.width/box.width,cellHeight=Math.round(settings.cellSize*ratio),cellWidth=Math.round(settings.cellSize*settings.cellAspect*ratio);
      this.cells=extractGlyphs(pixels,snapshot.width,snapshot.height,{cellWidth,cellHeight,scaleX:box.width/snapshot.width,scaleY:box.height/snapshot.height,left:box.left,top:box.top});
      if(!this.cells.length)return false;
      this.home=new Float32Array(this.cells.length*3);this.cells.forEach((cell,i)=>{this.home[i*3]=cell.x;this.home[i*3+1]=cell.y;});
      this.values=this.home.slice();this.overrides.clear();this.borrowed=[];
      this.crumbMode=held;this.loose=new Set();this.renderer.visibleIndices=held?this.loose:null;
      this.captureBox={left:box.left,top:box.top};
      await this.renderer.init({software:reduced||!this.available});if(this.destroyed)return false;this.canvas=this.renderer.canvas;this.renderer.resize();
      this.renderer.setMaterial(snapshot,this.cells,Number(this.win.getComputedStyle(canvas).opacity)||1);
      this.canvas.dataset.glyphCount=String(this.cells.length);this.canvas.dataset.renderer=this.renderer.renderer?'pixi':'canvas';
      this.canvas.dataset.capture=String(this.captureSerial=(this.captureSerial??0)+1);this.canvas.dataset.captureCause=cause;
      this.renderer.draw(this.values);this.fromHero=true;
      this.worldReady=false;
      if(this.available&&!reduced)try{const state=await this.physics.request('create',{cells:this.cells.map(({x,y,w,h,hull})=>({x,y,w,h,hull})),width:this.width,height:this.height,held});this.accept(state);this.worldReady=true;}catch{this.available=false;}
      if(this.renderer.pen&&this.available&&!reduced)void this.upgradeRenderer(this.preparation);
      return true;
    }catch{return false;}
  }
  async loosen(indices,reduced=false){
    if(!this.crumbMode)return false;
    indices=[...new Set(indices)].filter(index=>this.cells[index]&&!this.loose.has(index));
    if(!indices.length)return false;
    await this.pauseSimulation();
    if(this.destroyed)return false;
    const placed=new Set(this.loose);
    for(const index of indices)this.loose.add(index);
    this.canvas.dataset.partial='true';this.canvas.dataset.looseCount=String(this.loose.size);
    const shell=this.doc.querySelector('.landing-shell'),intro=this.doc.querySelector('.intro');
    if(shell&&intro&&this.canvas.parentNode!==shell)shell.insertBefore(this.canvas,intro);
    if(!reduced&&this.available&&this.worldReady){
      try{this.accept(await this.physics.request('release',{indices}));}catch{this.available=false;}
    }
    if(this.destroyed)return false;
    if(reduced||!this.available||!this.worldReady){
      for(const index of indices){
        const cell=this.cells[index];let y=this.height-4-cell.h/2;
        for(const other of placed)if(Math.abs(this.values[other*3]-cell.x)<(cell.w+this.cells[other].w)/2+1)y=Math.min(y,this.values[other*3+1]-this.cells[other].h/2-cell.h/2-1);
        this.values[index*3+1]=y;placed.add(index);
      }
    }
    this.visible=true;this.canvas.hidden=false;this.renderer.draw(this.values,this.overrides);
    if(!reduced)this.runSimulation();
    return true;
  }
  async releaseRest(){
    if(!this.crumbMode)return;
    await this.pauseSimulation();
    if(this.destroyed)return;
    this.crumbMode=false;this.renderer.visibleIndices=null;delete this.canvas.dataset.partial;
    this.doc.body.append(this.canvas);this.renderer.draw(this.values,this.overrides);
    if(this.available&&this.worldReady){
      const indices=this.cells.map((_,i)=>i).filter(i=>!this.loose.has(i));
      try{this.accept(await this.physics.request('release',{indices}));}catch{this.available=false;}
    }
    this.loose.clear();
  }
  async discardCrumbs(){
    if(!this.crumbMode)return;
    await this.pauseSimulation();this.crumbMode=false;this.loose.clear();this.renderer.visibleIndices=null;
    this.visible=false;this.canvas.hidden=true;delete this.canvas.dataset.partial;delete this.canvas.dataset.looseCount;
    this.cells=[];this.values=null;this.home=null;this.worldReady=false;
  }
  accept(state){
    if(!state.values||this.destroyed)return;this.values=state.values;this.awake=state.awake;this.elapsed=state.elapsed;this.speed=state.speed;
    this.canvas.dataset.awake=String(state.awake);this.canvas.dataset.physicsTime=state.elapsed.toFixed(2);this.canvas.dataset.speed=state.speed.toFixed(2);this.canvas.dataset.maxSpeed=state.maxSpeed.toFixed(2);
    this.canvas.dataset.pushCount=String(state.pushCount??0);this.interactionTop=this.floorTop;
    this.renderer.draw(this.values,this.overrides);
    if(Object.hasOwn(state,'bread')){
      this.breadPose=state.bread?.token===this.breadToken?state.bread:null;
      this.cameoActive=!!this.breadReservation||!!this.breadPose&&this.breadPose.phase!=='hidden';
      if(this.breadPose)this.onBreadPose?.(this.breadPose);
    }
    this.grab.sync();
  }
  reserveBread(token,anchor){
    this.stopReading();this.grab.cancel();this.resetBrush();
    // Protect the whole column: no heading can borrow its crust, and returning
    // letters cannot fall through the head while the search finishes.
    this.breadReservation={token,left:anchor.x-16,right:anchor.x+anchor.width+16};this.cameoActive=true;
    this.grab.sync();
  }
  releaseBread(token){
    if(this.breadReservation?.token!==token)return;
    this.breadReservation=null;this.cameoActive=this.breadToken!=null;this.grab.sync();
  }
  breadReserved(index){
    const spot=this.breadReservation;if(!spot)return false;
    const x=this.values[index*3],half=Math.hypot(this.cells[index].w,this.cells[index].h)/2;
    return x+half>spot.left&&x-half<spot.right;
  }
  async emergeBread(config){
    await this.ensurePhysics();
    if(!this.available||!this.worldReady||this.destroyed)return false;
    this.stopReading();
    const {token}=config;this.breadToken=token;this.breadPose=null;this.cameoActive=true;this.resetBrush();
    await this.pauseSimulation();
    if(this.destroyed||this.breadToken!==token)return false;
    try{
      const state=await this.physics.request('bread-add',config);
      if(this.destroyed||this.breadToken!==token){void this.physics.request('bread-remove',{token}).catch(()=>{});return false;}
      this.accept(state);
      if(!this.doc.hidden&&!this.reduced?.matches)this.runSimulation();
      return true;
    }catch{if(this.breadToken===token){this.breadToken=null;this.breadPose=null;this.cameoActive=!!this.breadReservation;}return false;}
  }
  clearBread(token=this.breadToken){
    if(token==null||token!==this.breadToken)return Promise.resolve();
    this.breadToken=null;this.breadPose=null;this.cameoActive=!!this.breadReservation;
    if(!this.available||!this.worldReady||this.destroyed)return Promise.resolve();
    return this.physics.request('bread-remove',{token}).then(state=>{
      this.accept(state);
      if(this.visible&&!this.doc.hidden&&!this.reduced?.matches&&this.doc.body.dataset?.explore==='open')this.runSimulation();
    }).catch(()=>{});
  }
  async pauseSimulation(){
    this.grab.cancel(false);
    this.simRunning=false;this.simSerial++;if(this.simFrame)this.win.cancelAnimationFrame(this.simFrame);this.simFrame=0;
    this.resolveSimulation?.();this.resolveSimulation=null;
    await this.pendingStep?.catch(()=>{});
  }
  runSimulation(){
    if(!this.available||!this.worldReady||this.destroyed||this.simRunning||this.reduced?.matches)return;
    this.simulationDone=new Promise(resolve=>{this.resolveSimulation=resolve;});
    this.simRunning=true;const serial=++this.simSerial;let lastInteraction=this.elapsed??0,previous=null,quiet=0;
    delete this.canvas.dataset.settled;
    const tick=async time=>{
      this.simFrame=0;if(!this.simRunning||serial!==this.simSerial||this.destroyed)return;
      if(this.doc.hidden){previous=null;this.simFrame=this.win.requestAnimationFrame(tick);return;}
      const seconds=previous===null?1/60:Math.min(.034,(time-previous)/1000);previous=time;
      const start=this.win.performance.now();
      try{
        const brush=this.pendingBrush;this.pendingBrush=null;
        const drag=this.grab.target();
        this.pendingStep=this.physics.request('step',{seconds,...(brush?{brush}:{}),...(drag?{drag}:{})});const state=await this.pendingStep;
        if(serial!==this.simSerial||this.destroyed)return;
        const ms=this.win.performance.now()-start;this.timing.frames++;this.timing.workerMs+=ms;this.timing.maxWorkerMs=Math.max(this.timing.maxWorkerMs,ms);
        this.accept(state);
        quiet=state.maxSpeed<2&&state.maxSpin<.2?quiet+seconds:0;
        if(this.grab.active||brush){lastInteraction=state.elapsed;quiet=0;}
        const breadMoving=state.bread&&state.bread.phase!=='hidden';
        if(!breadMoving&&!this.grab.active&&!this.pendingBrush&&(!state.awake||quiet>.35||state.elapsed-lastInteraction>12)){this.simRunning=false;this.canvas.dataset.settled='true';void this.saveCache();this.onSettled?.();this.resolveSimulation?.();this.resolveSimulation=null;return;}
      }catch{this.simRunning=false;this.available=false;this.grab.sync();this.onBreadFailure?.();this.onSettled?.();this.resolveSimulation?.();this.resolveSimulation=null;return;}
      this.simFrame=this.win.requestAnimationFrame(tick);
    };
    this.simFrame=this.win.requestAnimationFrame(tick);
  }
  async collapse(reduced=false){
    if(!this.cells.length)return;
    await this.releaseRest();
    this.visible=true;this.canvas.hidden=false;
    if(reduced||!this.available){await this.show();return;}
    this.runSimulation();
    // Reveal search early while the physical pile continues settling behind it.
    await this.animate(360,()=>{});
  }
  show(){
    if(!this.showing)this.showing=this.showHeap().finally(()=>{this.showing=null;});
    return this.showing;
  }
  async showHeap(){
    if(!this.cells.length&&await this.restoreCache())return;
    if(this.destroyed)return;
    if(!this.cells.length&&!await this.capture('direct'))return;
    await this.releaseRest();
    await this.pauseSimulation();
    const physical=this.available&&this.worldReady&&!this.win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if(physical){try{const state=await this.physics.request('settle');this.accept(state);}catch{this.available=false;}}
    if(!physical||!this.available){
      const columns=new Map();this.cells.forEach((cell,i)=>{const x=Math.min(this.width-cell.w/2,Math.max(cell.w/2,cell.x)),key=Math.round(x/12),depth=columns.get(key)??0;this.values[i*3]=x;this.values[i*3+1]=this.height-4-depth-cell.h/2;columns.set(key,depth+cell.h+1);});
    }
    this.visible=true;this.canvas.hidden=false;this.renderer.draw(this.values,this.overrides);this.grab.sync();
    void this.saveCache();this.onSettled?.();
  }
  clearHeadings(){
    for(const {element} of this.textGroups){delete element.dataset.glyphReveal;element.style.removeProperty('clip-path');element.style.removeProperty('opacity');}
    for(const element of this.headings)revealEntry(element);
    this.headings=[];this.textGroups=[];
  }
  stop(clear=true){
    this.grab.cancel();this.grab.zone.hidden=true;
    this.resetBrush();
    if(this.frame)this.win.cancelAnimationFrame(this.frame);this.frame=0;
    if(this.cancel){const done=this.cancel;this.cancel=null;done(false);}
    if(clear){
      this.operation=(this.operation??0)+1;this.clearHeadings();
      for(const letter of this.borrowed){
        const live=this.overrides.get(letter.index);
        if(live){letter.x=live.x;letter.y=live.y;letter.angle=live.angle??0;letter.alpha=live.alpha??1;}
        else this.overrides.set(letter.index,{x:letter.x,y:letter.y,angle:0,alpha:0});
      }
    }
  }
  animate(duration,paint){
    this.stop(false);const serial=++this.serial;
    return new Promise(resolve=>{
      this.cancel=resolve;let elapsed=0,previous=null;
      const tick=time=>{
        this.frame=0;if(serial!==this.serial||this.destroyed){resolve(false);return;}
        if(previous!==null&&!this.doc.hidden)elapsed+=Math.min(50,Math.max(0,time-previous));previous=time;
        const t=clamp(elapsed/duration);paint(t);
        if(t>=1){this.cancel=null;this.grab.sync();resolve(true);}else this.frame=this.win.requestAnimationFrame(tick);
      };
      this.frame=this.win.requestAnimationFrame(tick);
    });
  }
  async reconstruct(reduced=false){
    this.preparation++;
    if(this.controller.prepare?.())await this.portraitCanvas();
    await this.restoring;
    await this.clearBread();
    this.stop();this.stopReading();this.reading=false;await this.pauseSimulation();
    if(!this.fromHero&&this.values&&!reduced){
      const ground=this.doc.querySelector('.ascii-ground'),opacity=this.renderer.opacity;
      const prior={visibility:ground.style.visibility,opacity:ground.style.opacity};
      ground.style.visibility='visible';ground.style.opacity='0';
      let completed;
      try{completed=await this.animate(350,t=>{const u=ease(t);ground.style.opacity=String(u);this.renderer.opacity=opacity*(1-u);this.renderer.draw(this.values);});}
      finally{ground.style.visibility=prior.visibility;ground.style.opacity=prior.opacity;this.renderer.opacity=opacity;}
      if(!completed)return;
    }else if(this.home&&this.values&&!reduced){
      const start=this.values.slice(),offset=this.viewOffset;
      if(!await this.animate(850,t=>{const u=ease(t),values=new Float32Array(start.length);this.renderer.offsetY=offset*(1-u);for(let i=0;i<values.length;i++)values[i]=start[i]+(this.home[i]-start[i])*u;this.renderer.draw(values);}))return;
    }
    this.visible=false;this.canvas.hidden=true;this.overrides.clear();this.borrowed=[];this.viewOffset=0;this.renderer.offsetY=0;
  }
  async returnLetters(reduced=false,{duration=400}={}){
    this.stop();const operation=this.operation;if(!this.borrowed.length)return;
    const letters=this.borrowed,positions=this.values?.slice();if(!positions)return;
    const targets=letters.map((letter,i)=>{
      let x=letter.from.x;const spot=this.breadReservation,half=Math.hypot(this.cells[letter.index].w,this.cells[letter.index].h)/2+2;
      if(spot&&x+half>spot.left&&x-half<spot.right)x=spot.left>=half*2?spot.left-half:spot.right+half;
      let top=this.height-8;for(let j=0;j<this.cells.length;j++)if(!this.overrides.has(j)&&Math.abs(positions[j*3]-x)<14)top=Math.min(top,positions[j*3+1]-this.cells[j].h/2);
      return {index:letter.index,x,y:top-this.cells[letter.index].h-10-(i%3)*10,angle:letter.from.angle};
    });
    if(!reduced&&!await this.animate(duration,t=>{
      const u=easeOut(t);letters.forEach((letter,i)=>{const end=targets[i],startAngle=letter.angle??0,startAlpha=letter.alpha??0;this.overrides.set(letter.index,{x:letter.x+(end.x-letter.x)*u,y:letter.y+(end.y+this.viewOffset-letter.y)*u,angle:startAngle+(end.angle-startAngle)*u,alpha:Math.max(startAlpha,Math.min(1,t*4))});});this.renderer.draw(this.values,this.overrides);
    }))return;
    if(this.available&&this.worldReady)try{const state=await this.physics.request('put',{entries:targets});if(operation!==this.operation)return;this.accept(state);}catch{this.available=false;}
    targets.forEach(p=>{this.values[p.index*3]=p.x;this.values[p.index*3+1]=p.y;this.values[p.index*3+2]=p.angle;this.overrides.delete(p.index);});
    this.borrowed=[];this.runSimulation();this.renderer.draw(this.values,this.overrides);
  }
  async assemble(elements,reduced=false,{repeat=false}={}){
    const pending=this.operation;if(this.restoring)await this.ensurePhysics();
    if(this.destroyed||pending!==this.operation){elements.forEach(revealEntry);return;}
    if(!this.values||!this.cells.length||reduced){elements.forEach(revealEntry);return;}
    this.stop();const operation=this.operation;
    for(const element of elements){const entry=element.closest('.explore-entry');if(entry)entry.dataset.material='assembling';}
    const list=this.doc.querySelector('.explore-list')?.getBoundingClientRect();
    const {groups,entries}=measureAssembly(this.doc,elements,{top:list?.top??0,bottom:list?.bottom??this.height});
    const used=new Set(),letters=[];
    for(const {group,line,lineIndex,count} of assemblyStreams(groups,{repeat,budget:Math.min(160,this.cells.length)})){
      for(let i=0;i<count;i++){
        const x=line.points?line.points[Math.floor((i+.5)/count*line.points.length)]:line.left+(i+.5)/count*line.width;let chosen=-1,score=Infinity;
        for(let index=0;index<this.cells.length;index++){
          if(used.has(index)||this.breadReserved(index))continue;
          const cost=this.values[index*3+1]+Math.abs(this.values[index*3]-x)*.14;
          if(cost<score){score=cost;chosen=index;}
        }
        if(chosen<0)break;used.add(chosen);
        letters.push({index:chosen,x,y:line.top+line.height*.64,
          from:{x:this.values[chosen*3],y:this.values[chosen*3+1]+this.viewOffset,angle:this.values[chosen*3+2]},
          ...(line.points?graphFlight((x-group.bounds.left)/Math.max(1,group.bounds.width)):{delay:group.delay+Math.min(.06,lineIndex*.012)+i*.002,end:.88})});
      }
    }
    for(const group of groups)group.element.dataset.glyphReveal='true';
    for(const element of elements){
      if(!entries.includes(element))revealEntry(element);
    }
    const releases=entries.map((heading,row)=>({heading,at:Math.max(0,...groups.filter(group=>group.row===row).map(group=>group.reveal+(group.revealSpan??.24)))}));
    this.borrowed=letters;this.headings=entries;this.textGroups=groups;
    if(this.available&&this.worldReady)try{await this.physics.request('take',{indices:[...used]});}catch{this.available=false;}
    if(operation!==this.operation||this.destroyed)return;
    this.canvas.dataset.assembly='gathering';this.canvas.dataset.assemblyRows=String(groups.reduce((count,group)=>count+group.lines.length,0));
    this.canvas.dataset.assemblyKind=repeat?'repeat':'first';
    const completed=await this.animate(repeat?420:900,t=>{
      for(const letter of letters){
        const progress=clamp((t-letter.delay)/(letter.end-letter.delay)),u=easeOut(progress);
        this.overrides.set(letter.index,{x:letter.from.x+(letter.x-letter.from.x)*u,y:letter.from.y+(letter.y-letter.from.y)*u,
          angle:letter.from.angle*(1-u),alpha:1-ease((progress-.65)/.30)});
      }
      for(const group of groups){
        const graph=group.kind==='graph',reveal=graph?clamp((t-group.reveal)/group.revealSpan):ease((t-group.reveal)/.24);
        group.element.style.clipPath=graph?graphRevealClip(reveal):textRevealClip(group,reveal);group.element.style.opacity=String(clamp(reveal*4));
      }
      for(const release of releases)if(t>=release.at)revealEntry(release.heading);
      this.renderer.draw(this.values,this.overrides);
    });
    if(operation!==this.operation)return;
    this.clearHeadings();if(completed)this.canvas.dataset.assembly='complete';
  }
  async resize(){
    this.grab.cancel(false);
    const oldWidth=this.width,oldHeight=this.height;this.width=this.win.innerWidth;this.height=this.win.innerHeight;
    if(this.width===oldWidth&&this.height===oldHeight)return;
    await this.ensurePhysics();this.preparation++;
    await this.clearBread();
    this.stopReading();this.stop();await this.returnLetters(true);await this.pauseSimulation();this.renderer.resize();
    if(!this.values){if(this.showing)await this.showing;if(!this.destroyed&&this.doc.body.dataset?.explore==='open')void this.show();return;}
    this.overrides.clear();this.borrowed=[];this.fromHero=false;
    if(this.available&&this.worldReady)try{const state=await this.physics.request('resize',{width:this.width,height:this.height});this.accept(state);this.runSimulation();}catch{this.available=false;}
    else for(let i=0;i<this.values.length;i+=3){this.values[i]*=this.width/oldWidth;this.values[i+1]+=this.height-oldHeight;}
    this.renderer.draw(this.values);
  }
  // Send a short interruptible ribbon of borrowed glyphs from a lineage link
  // to its target project heading ("Animate the cause").
  async sendRibbon(fromRect,targetElement,reduced=false){
    if(reduced||this.reduced?.matches||!this.visible||!this.values||!this.cells.length||!fromRect||!targetElement)return;
    const toRect=targetElement.getBoundingClientRect?.();
    if(!toRect||!toRect.width)return;
    const count=Math.min(10,this.cells.length);
    const chosen=[];
    for(let i=0;i<this.cells.length&&chosen.length<count;i++){
      if(!this.overrides.has(i)&&!this.breadReserved(i))chosen.push(i);
    }
    if(!chosen.length)return;
    const originX=fromRect.left+fromRect.width/2,originY=fromRect.top+fromRect.height/2;
    const destX=toRect.left+Math.min(toRect.width*0.4,120),destY=toRect.top+toRect.height*0.55;
    const arcLift=Math.min(48,Math.max(18,Math.hypot(destX-originX,destY-originY)*0.14));
    await this.animate(380,t=>{
      chosen.forEach((index,i)=>{
        const stagger=i*0.025,p=clamp((t-stagger)/(1-stagger*0.8)),u=easeOut(p);
        const x=originX+(destX-originX)*u+(i-count/2)*4*(1-u);
        const y=originY+(destY-originY)*u-Math.sin(u*Math.PI)*arcLift;
        const alpha=p<0.15?p/0.15:p>0.75?1-(p-0.75)/0.25:0.85;
        this.overrides.set(index,{x,y,angle:(1-u)*0.35*(i%2?1:-1),alpha:clamp(alpha)});
      });
      this.renderer.draw(this.values,this.overrides);
    });
    for(const index of chosen)this.overrides.delete(index);
    this.renderer.draw(this.values,this.overrides);
  }
  retheme(){const ink=this.win.getComputedStyle(this.doc.querySelector('.ascii-ground')).getPropertyValue('--character-ink').trim();this.renderer.retheme(ink);this.renderer.draw(this.values,this.overrides);}
  destroy(){this.grab.destroy();this.preparation++;this.destroyed=true;this.lifecycle.abort();this.stopReading();this.stop();void this.pauseSimulation();this.physics.destroy();this.renderer.destroy();}
}
