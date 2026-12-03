import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../site/theme.js',import.meta.url),'utf8');
function fixture({saved=null,query='',storageBlocked=false,buttonPresent=true,transitions=false,reduced=false,clipSupported=true,failure=null}={}){
  const values=new Map(),root={dataset:{},style:{setProperty:(key,value)=>values.set(key,value),removeProperty:key=>values.delete(key)}};
  const button=new EventTarget(),doc=new EventTarget(),win=new EventTarget(),motion=new EventTarget(),records=[];
  motion.matches=reduced;win.matchMedia=()=>motion;win.CSS={supports:()=>clipSupported};
  win.innerWidth=1200;win.innerHeight=800;doc.hidden=false;
  const label={textContent:''},writes=[],meta={setAttribute:(name,value)=>{meta[name]=value;}};
  button.hidden=true;button.attributes={};button.querySelector=()=>label;
  button.setAttribute=(name,value)=>{button.attributes[name]=value;};
  button.getBoundingClientRect=()=>({left:1068,top:728,width:108,height:48});
  doc.documentElement=root;doc.readyState='loading';
  doc.querySelector=selector=>selector.startsWith('meta')?meta:buttonPresent?button:null;
  win.location={search:query,href:'https://example.test/'+query};
  win.history={replaceState:(state,title,url)=>{win.location.href=url;}};
  win.localStorage={
    getItem:()=>{if(storageBlocked)throw Error('Storage unavailable');return saved;},
    setItem:(key,value)=>{if(storageBlocked)throw Error('Storage unavailable');writes.push([key,value]);}
  };
  win.getComputedStyle=()=>({getPropertyValue:()=>root.dataset.theme==='light'?'#f7f6f1':'#141c17'});
  const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
  if(transitions)doc.startViewTransition=callback=>{
    if(failure==='start')throw Error('Transition unavailable');
    const ready=deferred(),update=deferred(),finished=deferred();let updated=false;
    const item={oldTheme:root.dataset.theme,ready:ready.promise,updateCallbackDone:update.promise,finished:finished.promise,skipped:false,
      update(){
        if(updated)return;updated=true;
        if(failure==='update'){update.reject(Error('Update unavailable'));ready.reject(Error('Skipped'));finished.resolve();return;}
        callback();update.resolve();
        if(failure==='ready'){ready.reject(Error('Snapshot unavailable'));finished.resolve();}else ready.resolve();
      },
      finish(){this.update();finished.resolve();},
      skipTransition(){this.skipped=true;this.update();ready.reject(Error('Skipped'));finished.resolve();}
    };
    records.push(item);return item;
  };
  runInNewContext(source,{window:win,document:doc,URLSearchParams,URL});
  const ready=()=>doc.dispatchEvent(new Event('DOMContentLoaded'));
  return {root,button,label,meta,writes,win,doc,motion,records,values,ready};
}

const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('first paint defaults to dark and the control is hidden until the DOM is ready',()=>{
  const f=fixture();assert.equal(f.root.dataset.theme,'dark');
  assert.equal(f.meta.content,'#141c17');assert.equal(f.button.hidden,true);
  f.ready();assert.equal(f.button.hidden,false);assert.equal(f.label.textContent,'Light');
  assert.equal(f.button.attributes['aria-label'],'Switch to light theme');assert.equal(f.writes.length,0);
});

test('stored light preference applies before the control appears; toggling updates label, chrome and storage',()=>{
  const f=fixture({saved:'light'});assert.equal(f.root.dataset.theme,'light');assert.equal(f.meta.content,'#f7f6f1');
  f.ready();assert.equal(f.label.textContent,'Dark');f.button.dispatchEvent(new Event('click'));
  assert.equal(f.root.dataset.theme,'dark');assert.equal(f.meta.content,'#141c17');assert.equal(f.label.textContent,'Light');
  assert.deepEqual(f.writes,[['bread-color-theme','dark']]);
});

test('invalid stored values and blocked storage cannot break the theme control',()=>{
  const f=fixture({saved:'invalid',storageBlocked:true});
  assert.equal(f.root.dataset.theme,'dark');
  f.ready();assert.doesNotThrow(()=>f.button.dispatchEvent(new Event('click')));
  assert.equal(f.root.dataset.theme,'light');
});

test('another tab can update or clear the preference; unrelated storage is ignored',()=>{
  const f=fixture();f.ready();
  function change(key,newValue){const event=new Event('storage');Object.assign(event,{key,newValue});f.win.dispatchEvent(event);}
  change('bread-color-theme','light');assert.equal(f.root.dataset.theme,'light');
  change('unrelated','dark');assert.equal(f.root.dataset.theme,'light');
  change(null,null);assert.equal(f.root.dataset.theme,'dark');
});

test('missing theme controls leave the resolved site usable',()=>{
  const f=fixture({buttonPresent:false,saved:'light'});assert.doesNotThrow(f.ready);
  assert.equal(f.root.dataset.theme,'light');
});

test('the ripple commits both theme directions with full-viewport geometry',async()=>{
  const f=fixture({transitions:true});f.ready();f.button.dispatchEvent(new Event('click'));
  assert.equal(f.root.dataset.theme,'dark');assert.equal(f.records[0].oldTheme,'dark');
  assert.equal(f.values.get('--theme-ripple-x'),'1122px');assert.equal(f.values.get('--theme-ripple-y'),'752px');
  const radius=parseFloat(f.values.get('--theme-ripple-radius'));
  for(const [x,y] of [[0,0],[1200,0],[0,800],[1200,800]])assert.ok(radius>Math.hypot(x-1122,y-752));
  f.records[0].update();assert.equal(f.root.dataset.theme,'light');assert.equal(f.label.textContent,'Dark');
  assert.equal(f.root.dataset.themeRipple,'active');assert.deepEqual(f.writes,[['bread-color-theme','light']]);
  f.records[0].finish();await settle();assert.equal(f.root.dataset.themeRipple,undefined);assert.equal(f.values.size,0);
  f.button.dispatchEvent(new Event('click'));assert.equal(f.records[1].oldTheme,'light');f.records[1].finish();await settle();
  assert.equal(f.root.dataset.theme,'dark');assert.equal(f.label.textContent,'Light');assert.equal(f.values.size,0);
});

test('reduced motion and unsupported clipping use the immediate theme switch',()=>{
  for(const options of [{reduced:true},{clipSupported:false}]){
    const f=fixture({transitions:true,...options});f.ready();f.button.dispatchEvent(new Event('click'));
    assert.equal(f.root.dataset.theme,'light');assert.equal(f.records.length,0);assert.equal(f.root.dataset.themeRipple,undefined);assert.equal(f.writes.length,1);
  }
});

test('a second press before a snapshot preserves the latest intent',async()=>{
  const f=fixture({transitions:true});f.ready();f.button.dispatchEvent(new Event('click'));f.button.dispatchEvent(new Event('click'));await settle();
  assert.equal(f.records[0].skipped,true);assert.equal(f.root.dataset.theme,'dark');assert.equal(f.root.dataset.themeRipple,undefined);
  assert.deepEqual(f.writes,[['bread-color-theme','dark']]);
});

test('reversing a committed ripple cannot clear the newer animation',async()=>{
  const f=fixture({transitions:true});f.ready();f.button.dispatchEvent(new Event('click'));f.records[0].update();
  f.button.dispatchEvent(new Event('click'));await settle();assert.equal(f.records[0].skipped,true);
  assert.equal(f.root.dataset.themeRipple,'active');assert.equal(f.records.length,2);
  f.records[1].finish();await settle();assert.equal(f.root.dataset.theme,'dark');assert.equal(f.root.dataset.themeRipple,undefined);
  assert.deepEqual(f.writes,[['bread-color-theme','light'],['bread-color-theme','dark']]);
});

test('cross-tab updates cancel a pending ripple without overwriting the other preference',async()=>{
  const f=fixture({transitions:true});f.ready();f.button.dispatchEvent(new Event('click'));
  const event=new Event('storage');Object.assign(event,{key:'bread-color-theme',newValue:'dark'});f.win.dispatchEvent(event);await settle();
  assert.equal(f.records[0].skipped,true);assert.equal(f.root.dataset.theme,'dark');assert.equal(f.writes.length,0);assert.equal(f.root.dataset.themeRipple,undefined);
});

test('scrolling, resize, hiding, and motion changes settle the requested theme',async()=>{
  for(const type of ['scroll','resize','hidden','motion','Escape']){
    const f=fixture({transitions:true});f.ready();f.button.dispatchEvent(new Event('click'));
    if(type==='hidden'){f.doc.hidden=true;f.doc.dispatchEvent(new Event('visibilitychange'));}
    else if(type==='motion'){f.motion.matches=true;f.motion.dispatchEvent(new Event('change'));}
    else if(type==='Escape'){const event=new Event('keydown');Object.assign(event,{key:'Escape'});f.win.dispatchEvent(event);}
    else f.win.dispatchEvent(new Event(type));
    await settle();assert.equal(f.root.dataset.theme,'light');assert.equal(f.records[0].skipped,true);assert.equal(f.values.size,0);assert.deepEqual(f.writes,[['bread-color-theme','light']]);
  }
});

test('failed native transitions leave the requested mode applied and the control usable',async()=>{
  for(const failure of ['start','ready','update']){
    const f=fixture({transitions:true,failure});f.ready();f.button.dispatchEvent(new Event('click'));
    f.records[0]?.finish();await settle();
    assert.equal(f.root.dataset.theme,'light');assert.equal(f.root.dataset.themeRipple,undefined);assert.equal(f.values.size,0);assert.equal(f.writes.length,1);
    f.button.dispatchEvent(new Event('click'));f.records[1]?.finish();await settle();assert.equal(f.root.dataset.theme,'dark');
  }
});
