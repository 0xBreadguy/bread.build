import test from 'node:test';
import assert from 'node:assert/strict';
import {FACT_BY_ID} from '../site/explore/data.mjs';
import {appendProjectPreview,stopPreviews} from '../site/explore/project-preview.mjs';

// Small DOM adapter for lifecycle tests. Native dialog/focus containment and
// responsive layout also require real-browser verification.
function fixture({reduced=false,phone=false,fact=FACT_BY_ID.get('polymarkets')}={}){
  const timers=new Map();let sequence=0;
  const win={AbortController,matchMedia:query=>({matches:(reduced&&query.includes('reduce'))||(phone&&query.includes('max-width'))}),
    getComputedStyle:()=>({getPropertyValue:()=> '140ms'}),
    setTimeout(fn,ms){const id=++sequence;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)};
  const doc={defaultView:win,hidden:false,activeElement:null};
  class Element extends EventTarget{
    constructor(tag){super();this.tagName=tag.toUpperCase();this.children=[];this.attributes={};this.style={};this.className='';this.pauses=0;
      this.classList={contains:name=>this.className.split(' ').includes(name),
        add:(...names)=>{this.className=[...new Set([...this.className.split(' '),...names])].join(' ');},
        remove:(...names)=>{this.className=this.className.split(' ').filter(name=>!names.includes(name)).join(' ');}};}
    setAttribute(key,value){this.attributes[key]=String(value);}
    getAttribute(key){return this.attributes[key];}
    append(...children){for(const child of children){child.parentElement=this;this.children.push(child);}}
    replaceChildren(...children){this.children=[];this.append(...children);}
    querySelectorAll(selector){return this.children.flatMap(child=>[
      ...((selector.startsWith('.')?child.classList.contains(selector.slice(1)):child.tagName===selector.toUpperCase())?[child]:[]),...child.querySelectorAll(selector)]);}
    get isConnected(){return this===root||!!this.parentElement?.isConnected;}
    closest(){return this.inert?this:this.parentElement?.closest();}
    focus(){doc.activeElement=this;}
    click(){this.dispatchEvent(new Event('click'));}
    showModal(){this.open=true;}
    close(){this.open=false;queueMicrotask(()=>this.dispatchEvent(new Event('close')));}
    pause(){this.pauses++;}
    getBoundingClientRect(){return this.rect||{left:100,right:540,top:100,bottom:600};}
    get offsetWidth(){return 440;}get offsetHeight(){return 500;}
  }
  doc.createElement=tag=>new Element(tag);
  const root=new Element('main'),abort=new AbortController();
  appendProjectPreview({doc,body:root,fact,signal:abort.signal});
  const button=root.querySelectorAll('button')[0],dialog=root.querySelectorAll('dialog')[0];
  const flush=()=>{for(const [id,{fn}]of timers){timers.delete(id);fn();}};
  const pointer=(type,x,y)=>{const event=new Event(type,{cancelable:true});Object.assign(event,{clientX:x,clientY:y});dialog.dispatchEvent(event);};
  return {root,doc,button,dialog,abort,timers,flush,pointer};
}

test('preview is an explicit dialog trigger and creates no media before opening',()=>{
  const f=fixture();
  assert.equal(f.button.textContent,'Preview');assert.equal(f.button.getAttribute('aria-haspopup'),'dialog');
  assert.equal(f.button.getAttribute('aria-controls'),f.dialog.id);
  assert.equal(f.button.getAttribute('aria-expanded'),'false');
  assert.equal(f.root.querySelectorAll('video').length,0);
  f.button.click();
  assert.equal(f.dialog.open,true);assert.equal(f.button.getAttribute('aria-expanded'),'true');
  assert.equal(f.doc.activeElement.getAttribute('aria-label'),'Close preview of How Many Polymarkets?');
  assert.equal(f.dialog.querySelectorAll('h2')[0].textContent,'How Many Polymarkets?');
  assert.equal(f.dialog.querySelectorAll('a')[0].href,'https://howmanypolymarkets.bread.build/');
  const video=f.dialog.querySelectorAll('video')[0];
  assert.equal(video.src,'/assets/media/polymarkets.mp4');assert.equal(video.preload,'none');
  assert.equal(video.controls,true);assert.equal(video.playsInline,true);assert.equal(video.autoplay,undefined);
  f.button.click();assert.equal(f.dialog.querySelectorAll('video').length,1);
});

test('Escape pauses immediately, waits for the close transition, and restores focus',()=>{
  const f=fixture();f.button.click();const video=f.dialog.querySelectorAll('video')[0];
  const escape=new Event('cancel',{cancelable:true});f.dialog.dispatchEvent(escape);
  assert.equal(escape.defaultPrevented,true);assert.ok(video.pauses>0);
  assert.equal(f.dialog.open,true);assert.equal([...f.timers.values()][0].ms,140);
  f.flush();assert.equal(f.dialog.open,false);assert.equal(f.doc.activeElement,f.button);
  assert.equal(f.button.getAttribute('aria-expanded'),'false');
  f.button.click();assert.equal(f.dialog.open,true);assert.equal(f.dialog.querySelectorAll('video')[0],video);
});

test('reduced motion closes immediately with no scheduled motion',()=>{
  const f=fixture({reduced:true});f.button.click();f.dialog.querySelectorAll('button')[0].click();
  assert.equal(f.dialog.open,false);assert.equal(f.timers.size,0);assert.equal(f.doc.activeElement,f.button);
});

test('dialog Escape stays out of page shortcuts without preventing native cancellation',()=>{
  const f=fixture();f.button.click();
  const key=new Event('keydown',{bubbles:true,cancelable:true});Object.assign(key,{key:'Escape'});
  f.dialog.dispatchEvent(key);
  assert.equal(key.cancelBubble,true,'the page search shortcut must not receive Escape');
  assert.equal(key.defaultPrevented,false,'the native dialog cancel action must still run');
  f.dialog.dispatchEvent(new Event('cancel',{cancelable:true}));f.flush();
  assert.equal(f.dialog.open,false);assert.equal(f.doc.activeElement,f.button);
});

test('scrim dismiss requires a gesture that starts and ends outside the panel',()=>{
  const f=fixture();f.button.click();
  f.pointer('pointerdown',120,120);f.pointer('click',120,120);assert.equal(f.timers.size,0,'panel whitespace stays open');
  f.pointer('pointerdown',120,120);f.pointer('click',20,20);assert.equal(f.timers.size,0,'dragging out stays open');
  f.pointer('pointerdown',20,20);f.pointer('click',20,20);f.flush();assert.equal(f.dialog.open,false);
});

test('hiding or navigating closes without motion and preserves the reusable preview',()=>{
  const f=fixture();f.button.click();
  stopPreviews(f.root);assert.equal(f.dialog.open,false);assert.equal(f.timers.size,0);
  assert.ok(f.dialog.querySelectorAll('video')[0].pauses>0);
  f.button.click();assert.equal(f.dialog.open,true);
});

test('replaced results and abort during a close clean up timers and prevent reopening',()=>{
  for(const aborting of [false,true]){
    const f=fixture();f.button.click();f.dialog.querySelectorAll('button')[0].click();assert.equal(f.timers.size,1);
    if(aborting)f.abort.abort();else stopPreviews(f.root,{destroy:true});
    assert.equal(f.dialog.open,false);assert.equal(f.timers.size,0);
    f.button.click();assert.equal(f.dialog.open,false);
  }
});

test('media failure keeps the description, close control and project destination available',()=>{
  const f=fixture();f.button.click();f.dialog.querySelectorAll('video')[0].dispatchEvent(new Event('error'));
  assert.equal(f.dialog.querySelectorAll('video').length,0);
  assert.match(f.dialog.querySelectorAll('.explore-preview-unavailable')[0].textContent,/Preview unavailable/);
  assert.match(f.dialog.querySelectorAll('.explore-preview-description')[0].textContent,/Pick a chain/);
  assert.equal(f.dialog.querySelectorAll('a')[0].href,'https://howmanypolymarkets.bread.build/');
  f.dialog.querySelectorAll('button')[0].click();f.flush();assert.equal(f.dialog.open,false);
});

test('the same component accepts a screenshot or a text-only preview without project-specific code',()=>{
  const original=FACT_BY_ID.get('polymarkets');
  const media={type:'image',src:'/assets/media/polymarkets-poster.jpg',width:1280,height:902,alt:'The throughput comparison tool'};
  for(const asset of [media,null]){
    const f=fixture({fact:{...original,preview:{...original.preview,media:asset}}});f.button.click();
    assert.equal(f.dialog.querySelectorAll('video').length,0);
    assert.equal(f.dialog.querySelectorAll('img').length,asset?1:0);
    if(asset)assert.equal(f.dialog.querySelectorAll('img')[0].alt,asset.alt);
  }
  const empty=fixture({fact:{...original,preview:null}});assert.equal(empty.root.children.length,0);
});

test('desktop panel grows from the measured trigger, with a capped reach, on every open',()=>{
  const f=fixture();
  // Trigger left of and below the panel centre (320, 350).
  f.button.rect={left:20,right:80,top:380,bottom:420};f.button.click();
  assert.equal(f.dialog.style.transformOrigin,'-50px 300px');
  f.dialog.querySelectorAll('button')[0].click();f.flush();
  // After scrolling, a far trigger is clamped instead of producing a long flight.
  f.button.rect={left:1900,right:1960,top:-2000,bottom:-1960};f.button.click();
  assert.equal(f.dialog.style.transformOrigin,'700px -230px');
});

test('phone sheets and reduced motion keep the centred origin and skip measurement',()=>{
  for(const options of [{phone:true},{reduced:true}]){
    const f=fixture(options);let measured=0;
    f.button.getBoundingClientRect=()=>{measured++;return {left:0,right:10,top:0,bottom:10};};
    f.button.click();
    assert.equal(f.dialog.open,true);assert.equal(f.dialog.style.transformOrigin,'');assert.equal(measured,0);
  }
});

test('re-opening a preview mid-close reverses back open cleanly',()=>{
  const f=fixture();f.button.click();
  f.dialog.querySelectorAll('button')[0].click();
  assert.equal(f.dialog.classList.contains('is-closing'),true);assert.equal(f.timers.size,1);
  f.button.click();
  assert.equal(f.dialog.open,true);assert.equal(f.dialog.classList.contains('is-closing'),false);
  assert.equal(f.dialog.classList.contains('is-open'),true);assert.equal(f.timers.size,0);
});
