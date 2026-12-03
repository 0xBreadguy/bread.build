import test from 'node:test';
import assert from 'node:assert/strict';
import {BreadCameo,isBreadQuery} from '../site/explore/bread-cameo.mjs';
import {BREAD_ILLUSTRATION,drawBreadIllustration} from '../site/explore/bread-illustration.mjs';
import {BREAD_WIDTH,BREAD_HEIGHT,BREAD_PEEK_SECONDS} from '../site/explore/bread-emergence.mjs';
import {FACTS} from '../site/explore/data.mjs';
import {exactTopic,topicFacts} from '../site/explore/search.mjs';
test('queries containing Bread trigger the cameo while search remains independent',()=>{
  for(const value of ['Bread',' bread ','ＢＲＥＡＤ','bread!','Bread projects','breadcrumbs','bread.build','Why are you called Bread?','bread recipe'])assert.equal(isBreadQuery(value),true);
  for(const value of ['projects','writing',''])assert.equal(isBreadQuery(value),false);
  assert.equal(exactTopic('Bread'),'about');
  assert.deepEqual(topicFacts('about').map(fact=>fact.id),FACTS.filter(fact=>fact.category==='about').map(fact=>fact.id));
});

const flush=async()=>{for(let i=0;i<16;i++)await Promise.resolve();};
function fixture({imageGate,bodyGate,available=true}={}){
  const draws=[],requests=[],clips=[],frames=new Map(),pixels=new Uint8ClampedArray(48*48*4);let next=0;
  for(let y=4;y<45;y++)for(let x=4;x<44;x++)pixels[(y*48+x)*4+3]=255;
  const pen=Object.assign(Object.fromEntries(['setTransform','clearRect','save','restore','beginPath','moveTo','closePath','clip','translate','rotate'].map(name=>[name,()=>{}])),{
    lineTo:(...args)=>clips.push(args),drawImage:(...args)=>draws.push(args),getImageData:()=>({data:pixels}),fillText(){throw Error('head poses must retain the actual illustration');},
  });
  const doc=Object.assign(new EventTarget(),{hidden:false,body:{append(){}}});
  doc.createElement=()=>({style:{},dataset:{},hidden:true,setAttribute(){},getContext:()=>pen,remove(){this.removed=true;}});
  const win=Object.assign(new EventTarget(),{innerWidth:390,innerHeight:844,devicePixelRatio:1,
    Image:class{naturalWidth=1600;naturalHeight=320;decode(){return imageGate??Promise.resolve();}},
    requestAnimationFrame(fn){frames.set(++next,fn);return next;},cancelAnimationFrame(id){frames.delete(id);}});
  const pile={overrides:new Map([[0,{x:10,y:20,alpha:0}]]),cells:[{x:10,w:6,h:8}],values:new Float32Array([10,800,0]),
    borrowed:[{index:0}],viewOffset:12,reduced:{matches:false},worldReady:available,
    reserveBread(token,anchor){pile.reservation={token,anchor};},releaseBread(token){if(pile.reservation?.token===token)pile.reservation=null;},
    async emergeBread(config){requests.push(['add',config]);if(bodyGate)await bodyGate;if(!available)return false;
      pile.onBreadPose?.({token:config.token,x:config.x,y:config.startY,phase:'waiting',progress:0,yaw:0,angle:0});return true;},
    clearBread(token){if(token!=null)requests.push(['remove',token]);return Promise.resolve();}};
  const cameo=new BreadCameo({win,doc,pile,controller:{}});
  const tick=time=>{const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(time));};
  return {cameo,pile,doc,win,draws,requests,pen,clips,frames,tick};
}

test('the head follows worker look poses and the heap camera without touching heading material',async()=>{
  const {cameo,pile,requests,draws,clips}=fixture(),before=pile.values.slice();
  cameo.setQuery('Bread');await cameo.play();const config=requests.find(([type])=>type==='add')[1];
  assert.equal(config.hulls.length,1);assert.equal(config.lip.length,13);
  assert.deepEqual(pile.values,before);assert.equal(pile.borrowed.length,1);assert.equal(pile.overrides.size,1);
  pile.onBreadPose({token:config.token,x:120,y:500,phase:'looking',progress:.5,yaw:-1,angle:-.035});
  assert.equal(cameo.canvas.style.transform,'translate(120px,512px)');assert.equal(cameo.canvas.dataset.yaw,'-1.00');
  assert.equal(draws.at(-1)[1],0,'left-looking art is selected');assert.ok(clips.length>12,'the buried portion is clipped to a heap lip');
  pile.onBreadPose({token:config.token,x:120,y:config.startY,phase:'hidden',progress:1,yaw:0});
  assert.equal(cameo.visible,false);assert.equal(cameo.canvas.hidden,true);assert.ok(requests.some(([type,token])=>type==='remove'&&token===config.token));
  await cameo.play();assert.equal(requests.filter(([type])=>type==='add').length,2,'a later discovery plays one fresh finite peek');cameo.destroy();
});

test('reduced motion shows a neutral partial peek without frames or a physical body',async()=>{
  const {cameo,requests,frames}=fixture();cameo.setQuery('Bread');await cameo.play(true);
  assert.equal(cameo.canvas.dataset.mode,'static');assert.equal(cameo.canvas.dataset.state,'still');assert.equal(cameo.canvas.dataset.yaw,'0.00');
  assert.equal(requests.length,0);assert.equal(frames.size,0);cameo.destroy();
});

test('a pending physics restore cannot delay or later restart the finite visual peek',async()=>{
  const {cameo,pile,requests,frames,tick}=fixture({available:false});
  pile.simulationDone=new Promise(()=>{});
  cameo.setQuery('Bread');await cameo.play();assert.equal(cameo.canvas.dataset.mode,'visual');
  tick(0);tick(350);assert.equal(cameo.canvas.dataset.state,'rising');assert.ok(cameo.pose.reveal>.15);
  pile.worldReady=true;await flush();assert.equal(requests.length,0,'late restoration must not attach a body or restart the reveal');
  tick(1500);assert.equal(cameo.canvas.dataset.state,'looking');
  tick(BREAD_PEEK_SECONDS*1000+1);assert.equal(cameo.visible,false);assert.equal(frames.size,0);assert.equal(pile.reservation,null);
  cameo.destroy();
});

test('hiding the page ends the cameo and stale worker poses cannot bring it back',async()=>{
  const {cameo,pile,doc,requests}=fixture();cameo.setQuery('Bread');await cameo.play();const token=cameo.token;
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(cameo.canvas.hidden,true);assert.ok(requests.some(([type,id])=>type==='remove'&&id===token));
  pile.onBreadPose({token,x:20,y:500,phase:'looking',progress:.5,yaw:1});assert.equal(cameo.canvas.hidden,true);cameo.destroy();
});

test('late image and body replies cannot revive a replaced query',async()=>{
  let complete;const imageGate=new Promise(resolve=>{complete=resolve;});
  const first=fixture({imageGate});first.cameo.setQuery('Bread');const loading=first.cameo.play();first.cameo.cancel();first.cameo.setQuery('Projects');complete();await loading;
  assert.equal(first.cameo.visible,false);assert.equal(first.requests.some(([type])=>type==='add'),false);first.cameo.destroy();
  let finish;const bodyGate=new Promise(resolve=>{finish=resolve;}),second=fixture({bodyGate});
  second.cameo.setQuery('Bread');const attaching=second.cameo.play();await flush();const token=second.cameo.token;
  second.cameo.cancel();finish();await attaching;assert.equal(second.cameo.visible,false);assert.equal(second.cameo.canvas.hidden,true);
  assert.ok(second.requests.some(([type,id])=>type==='remove'&&id===token));second.cameo.destroy();
});

test('hiding during image loading releases the reserved spot and cancels the pending reveal',async()=>{
  let complete;const imageGate=new Promise(resolve=>{complete=resolve;});
  const {cameo,pile,doc,requests}=fixture({imageGate});cameo.setQuery('Bread');const pending=cameo.play();
  await flush();assert.ok(pile.reservation);
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(pile.reservation,null);
  doc.hidden=false;complete();await pending;
  assert.equal(cameo.visible,false);assert.equal(requests.some(([type])=>type==='add'),false);cameo.destroy();
});

test('resize ends the current discovery and a later search measures the new heap',async()=>{
  const {cameo,pile,requests,win}=fixture();cameo.setQuery('Bread');await cameo.play();const oldToken=cameo.token;
  win.innerWidth=320;cameo.resize();pile.viewOffset=25;cameo.resize();await flush();
  assert.equal(cameo.visible,false);assert.equal(requests.filter(([type])=>type==='add').length,1);
  pile.onBreadPose({token:oldToken,x:1,y:1,phase:'rising',progress:0});assert.equal(cameo.canvas.hidden,true);
  await cameo.play();const config=requests.filter(([type])=>type==='add').at(-1)[1];
  assert.ok(config.token!==oldToken);assert.ok(config.x+BREAD_WIDTH<=320);assert.ok(config.startY+25<844,'starts inside the visible heap');
  assert.equal(pile.overrides.size,1);assert.equal(pile.borrowed.length,1);cameo.destroy();
});

test('resize and cancellation clean up visual frames and image-pending reservations',async()=>{
  const first=fixture({available:false});first.cameo.setQuery('Bread');await first.cameo.play();
  first.tick(0);first.tick(350);first.cameo.resize();
  assert.equal(first.frames.size,0);assert.equal(first.pile.reservation,null);assert.equal(first.cameo.visible,false);first.cameo.destroy();
  let complete;const second=fixture({imageGate:new Promise(resolve=>{complete=resolve;})});
  second.cameo.setQuery('Bread');const pending=second.cameo.play();await flush();assert.ok(second.pile.reservation);
  second.win.innerWidth=320;second.cameo.resize();complete();await pending;
  assert.equal(second.pile.reservation,null);assert.equal(second.cameo.visible,false);second.cameo.destroy();
});

test('direct discovery waits only for visible heap material, never for settling, and pins the camera immediately',async()=>{
  let finishHeap;const first=fixture();
  first.pile.showing=new Promise(resolve=>{finishHeap=resolve;});first.pile.simulationDone=new Promise(()=>{});
  first.pile.setReading=async(reading,immediate)=>{assert.equal(reading,true);assert.equal(immediate,true);first.pile.viewOffset=200;};
  first.cameo.setQuery('Bread');const pending=first.cameo.play();await flush();assert.equal(first.cameo.visible,false);
  first.win.innerWidth=320;first.cameo.resize();finishHeap();await pending;const config=first.requests.find(([type])=>type==='add')[1];
  assert.ok(config.startY+200<844);assert.ok(config.endY+200<config.surfaceY+200);first.cameo.destroy();
  let complete;const second=fixture();second.pile.showing=new Promise(resolve=>{complete=resolve;});
  second.cameo.setQuery('Bread');const cancelled=second.cameo.play();await flush();second.cameo.cancel();complete();await cancelled;
  assert.equal(second.requests.some(([type])=>type==='add'),false);assert.equal(second.cameo.visible,false);second.cameo.destroy();
});

test('a worker failure removes an active peek instead of leaving a stranded character',async()=>{
  const {cameo,pile}=fixture();cameo.setQuery('Bread');await cameo.play();pile.onBreadFailure();assert.equal(cameo.canvas.hidden,true);cameo.destroy();
});

test('five drawn turning angles and adjacent in-betweens preserve the full-color head',()=>{
  const draws=[],pen={drawImage:(...args)=>draws.push(args)},image={naturalWidth:1600,naturalHeight:320};
  assert.match(BREAD_ILLUSTRATION,/cameo\/peek-v1\.webp$/);
  for(const [yaw,sourceX] of [[-1,0],[-.5,320],[0,640],[.5,960],[1,1280]]){
    draws.length=0;drawBreadIllustration(pen,image,yaw);assert.deepEqual(draws,[[image,sourceX,0,320,320,0,0,BREAD_WIDTH,BREAD_HEIGHT]]);
  }
  draws.length=0;drawBreadIllustration(pen,image,.25);assert.deepEqual(draws.map(args=>args[1]),[640,960]);
  assert.equal(pen.globalAlpha,1);assert.equal(pen.globalCompositeOperation,'source-over');
});
