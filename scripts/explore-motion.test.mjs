import test from 'node:test';
import assert from 'node:assert/strict';
import {finishMotion} from '../site/explore/motion.mjs';
import {GlyphPile} from '../site/explore/glyph-pile.mjs';
import {textRevealClip,mergeTextLines,measureAssembly,assemblyStreams} from '../site/explore/glyph-assembly.mjs';
import {GlyphRenderer} from '../site/explore/glyph-renderer.mjs';

test('motion sequencing waits for the rendered transition and tolerates interruption',async()=>{
  let complete,cancel,done=false;
  const first={getAnimations:()=>[{finished:new Promise(resolve=>{complete=resolve;})}]};
  const second={getAnimations:()=>[{finished:new Promise((_,reject)=>{cancel=reject;})}]};
  const waiting=finishMotion(first,second).then(()=>{done=true;});
  await Promise.resolve();assert.equal(done,false);
  complete();await Promise.resolve();assert.equal(done,false);
  cancel(Error('reversed transition'));await waiting;assert.equal(done,true);
  await finishMotion({getAnimations:()=>[]}); // Reduced motion has no transitions.
});

function assemblyFixture({entryCount=1,bottom=400,cellCount=80}={}){
  const frames=new Map();let next=0;
  const canvas={dataset:{},setAttribute(){},remove(){}};
  const rect=(top,width=150)=>({left:100,top,bottom:top+20,width,height:20});
  const rows=Array.from({length:entryCount},(_,index)=>{
    const top=100+index*160,body={inert:true};
    const row={dataset:{material:'gathering'},getBoundingClientRect:()=>({top,bottom:top+136}),querySelector:()=>body,
      querySelectorAll:selector=>selector==='.explore-entry-secondary'?[link]:[detail,link,metrics]};
    const make=(kind,top,height,lines)=>({dataset:{},inert:true,style:{removeProperty(name){delete this[name==='clip-path'?'clipPath':name];}},textContent:'Real copy',closest:()=>row,matches:selector=>kind==='link'&&selector==='.explore-entry-secondary',getBoundingClientRect:()=>({left:100,top,bottom:top+height,width:150,height}),lines});
    const heading=make('title',top,28,[rect(top)]),detail=make('detail',top+36,48,[rect(top+36),rect(top+60,90)]),link=make('link',top+92,24,[rect(top+92,80)]),metrics=make('detail',top+120,16,[{left:100,top:top+120,bottom:top+136,width:180,height:16}]);
    return {heading,detail,link,metrics,body,row};
  });
  let selected;
  const doc={hidden:false,body:{append(){}},createElement:tag=>tag==='div'?{dataset:{},setAttribute(){},remove(){}}:canvas,
    querySelector:()=>({getBoundingClientRect:()=>({top:80,bottom})}),
    createRange:()=>({selectNodeContents(element){selected=element;},getClientRects:()=>selected.lines})};
  const win={innerWidth:600,innerHeight:Math.max(700,bottom+100),requestAnimationFrame(fn){const id=++next;frames.set(id,fn);return id;},cancelAnimationFrame(id){frames.delete(id);}};
  const pile=new GlyphPile({win,doc,controller:{}});pile.available=false;
  pile.cells=Array.from({length:cellCount},(_,i)=>({x:30+i*6,y:win.innerHeight-50,w:6,h:8}));
  pile.values=new Float32Array(pile.cells.flatMap(cell=>[cell.x,cell.y,0]));
  pile.renderer={draw(){},destroy(){}};
  let time=0;const tick=(elapsed=25)=>{time+=elapsed;const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(time));};
  return {pile,...rows[0],rows,headings:rows.map(row=>row.heading),tick,frames};
}

test('assembly measures every visible entry and only the lines inside the reading area',()=>{
  const {pile,headings,rows}=assemblyFixture({entryCount:9,bottom:1420});
  const tall=measureAssembly(pile.doc,headings,{top:80,bottom:1420});
  assert.deepEqual(tall.entries,headings,'a tall desktop must include entries after the fourth');
  assert.equal(tall.groups.length,34,'the final partially visible entry includes its title and description only');
  const short=measureAssembly(pile.doc,headings,{top:80,bottom:430});
  assert.deepEqual(short.entries,headings.slice(0,3));
  assert.ok(short.groups.every(group=>group.lines.every(line=>line.top<430&&line.bottom>80)));
  const scrolled=measureAssembly(pile.doc,headings,{top:136,bottom:260});
  assert.deepEqual(scrolled.entries,[headings[0]],'a visible description still assembles when its heading is above the clip');
  assert.ok(scrolled.groups.some(group=>group.element===rows[0].detail));
  assert.ok(!scrolled.groups.some(group=>group.element===headings[0]));
  assert.deepEqual(measureAssembly(pile.doc,headings,{top:236,bottom:260}).entries,[],'entries touching either boundary are offscreen');
  pile.destroy();
});

test('tall-list timing finishes the final link wave before cleanup without lengthening the animation',()=>{
  const {pile,headings}=assemblyFixture({entryCount:12,bottom:2100});
  const {groups}=measureAssembly(pile.doc,headings,{top:80,bottom:2100});
  const titles=groups.filter(group=>group.kind==='title'),links=groups.filter(group=>group.kind==='link');
  assert.equal(titles.length,12);assert.equal(links.length,12);
  assert.ok(titles.every((group,index)=>!index||group.delay>titles[index-1].delay));
  assert.ok(titles.at(-1).delay<=.075);
  assert.ok(groups.every(group=>group.reveal+.24<1),'all HTML masks must complete before the last frame');
  for(const group of titles)assert.ok(group.reveal<links.find(link=>link.row===group.row).reveal);
  const short=measureAssembly(pile.doc,headings.slice(0,4),{top:80,bottom:2100});
  assert.ok(Math.abs(short.groups.find(group=>group.row===3&&group.kind==='title').delay-.075)<1e-10,'short lists retain their existing cadence');
  pile.destroy();
});

for(const repeat of [false,true])test(`${repeat?'repeat':'first'} assembly shares limited material with the bottom entries and completes their masks`,async()=>{
  const {pile,headings,rows,tick,frames}=assemblyFixture({entryCount:10,bottom:1750,cellCount:300});
  const assembling=pile.assemble(headings,false,{repeat});
  assert.equal(pile.headings.length,10);
  assert.ok(pile.borrowed.length<=160);
  if(!repeat)assert.equal(pile.borrowed.length,160,'exercise the fully allocated character budget');
  assert.equal(new Set(pile.borrowed.map(letter=>letter.index)).size,pile.borrowed.length);
  for(const {heading,detail,link,metrics,body} of rows){
    assert.equal(heading.inert,true);assert.equal(body.inert,true);assert.equal(link.inert,true);
    for(const target of [heading,detail,link,metrics]){
      assert.equal(target.dataset.glyphReveal,'true');
      for(const line of target.lines)assert.ok(pile.borrowed.some(letter=>Math.abs(letter.y-(line.top+line.height*.64))<.01),'every visible line receives original material, including the bottom entry');
    }
  }
  for(let i=0;i<(repeat?17:36);i++)tick();
  if(repeat)tick(15);
  assert.ok(frames.size>0,'inspect the last in-flight frame rather than cleanup');
  for(const {heading,detail,link,metrics,body} of rows){
    assert.equal(body.inert,false);assert.equal(heading.inert,false);assert.equal(link.inert,false);
    for(const target of [heading,detail,link,metrics])assert.equal(target.style.clipPath,'inset(0)','the last entries must finish the reveal rather than pop in at cleanup');
  }
  tick();await assembling;
  assert.equal(pile.canvas.dataset.assembly,'complete');assert.equal(frames.size,0);
  pile.destroy();
});

test('scarce glyphs reach every visible heading before extra supporting pieces',async()=>{
  const {pile,headings,rows,tick}=assemblyFixture({entryCount:12,bottom:2100,cellCount:12});
  const {groups}=measureAssembly(pile.doc,headings,{top:80,bottom:2100});
  assert.equal(assemblyStreams(groups,{budget:0}).reduce((total,stream)=>total+stream.count,0),0);
  const assembling=pile.assemble(headings);
  assert.equal(pile.borrowed.length,12);
  for(const {heading} of rows){const line=heading.lines[0];assert.ok(pile.borrowed.some(letter=>letter.y===line.top+line.height*.64));}
  for(let i=0;i<65;i++)tick();await assembling;
  assert.ok(rows.every(({body})=>!body.inert));pile.destroy();
});

test('short layouts reveal offscreen entries immediately and interruption releases every visible entry',async()=>{
  const {pile,headings,rows,tick,frames}=assemblyFixture({entryCount:10,bottom:430});
  const assembling=pile.assemble(headings);tick();
  assert.equal(pile.headings.length,3);
  assert.ok(rows.slice(0,3).every(({heading,body})=>heading.inert&&body.inert));
  assert.ok(rows.slice(3).every(({heading,body,row})=>!heading.inert&&!body.inert&&!row.dataset.material));
  pile.stop();await assembling;
  for(const {heading,detail,link,metrics,body,row} of rows){
    assert.equal(row.dataset.material,undefined);assert.equal(body.inert,false);assert.equal(heading.inert,false);assert.equal(link.inert,false);
    for(const target of [heading,detail,link,metrics]){assert.equal(target.dataset.glyphReveal,undefined);assert.equal(target.style.clipPath,undefined);}
  }
  assert.equal(frames.size,0);pile.destroy();
});

test('reduced motion exposes tall lists immediately without borrowing material or scheduling frames',async()=>{
  const {pile,headings,rows,frames}=assemblyFixture({entryCount:10,bottom:1750});
  await pile.assemble(headings,true);
  assert.equal(pile.borrowed.length,0);assert.equal(frames.size,0);
  assert.ok(rows.every(({heading,link,body,row})=>!heading.inert&&!link.inert&&!body.inert&&!row.dataset.material));
  pile.destroy();
});

test('a reserved Bread column keeps its camera and material while results assemble',async()=>{
  const {pile,headings,tick}=assemblyFixture();
  await pile.setReading(true,true);const offset=pile.viewOffset;
  pile.reserveBread(42,{x:300,width:144});
  const protectedIndices=pile.cells.flatMap((_,index)=>pile.breadReserved(index)?[index]:[]);
  assert.ok(protectedIndices.length>10,'exercise a real patch of heading-eligible material');
  pile.accept({values:pile.values,awake:0,elapsed:0,speed:0,maxSpeed:0,maxSpin:0,bread:null});
  assert.equal(pile.cameoActive,true,'late hydration cannot remove the reservation before a body exists');
  for(let i=1;i<pile.values.length;i+=3)pile.values[i]-=100;
  await pile.setReading(true,true);assert.equal(pile.viewOffset,offset);
  const assembling=pile.assemble(headings);
  assert.ok(pile.borrowed.length>0);assert.ok(pile.borrowed.every(letter=>!protectedIndices.includes(letter.index)));
  for(let i=0;i<65;i++)tick();await assembling;
  pile.releaseBread(41);assert.equal(pile.cameoActive,true,'obsolete removal cannot unlock a newer peek');
  pile.releaseBread(42);assert.equal(pile.cameoActive,false);
  await pile.setReading(true,true);assert.ok(pile.viewOffset>offset,'normal reading camera can resume after release');
  pile.destroy();
});

test('returning letters avoid Bread',async()=>{
  const {pile,headings,tick}=assemblyFixture();
  const assembling=pile.assemble(headings);
  for(let i=0;i<65;i++)tick();await assembling;
  const letter=pile.borrowed[0],x=pile.values[letter.index*3];
  pile.reserveBread(7,{x:x-50,width:144});
  const protectedIndices=pile.borrowed.filter(letter=>pile.breadReserved(letter.index)).map(letter=>letter.index);
  assert.ok(protectedIndices.length>0);
  await pile.returnLetters(true);
  assert.equal(pile.borrowed.length,0);assert.equal(pile.overrides.size,0);
  assert.ok(protectedIndices.every(index=>!pile.breadReserved(index)),'every returning piece lands outside the reserved column');
  pile.destroy();
});

test('native glyphs gather into headings, each wrapped description row and links before enabling them',async()=>{
  const {pile,heading,detail,link,metrics,body,tick,frames}=assemblyFixture();
  const assembling=pile.assemble([heading]);
  for(let i=0;i<10;i++)tick();
  assert.equal(body.inert,true);assert.equal(heading.inert,true);assert.equal(heading.style.clipPath,'inset(0 100% 0 0)');
  assert.ok(pile.overrides.size>0,'native glyphs should already be travelling');
  for(const y of [148.8,172.8,204.8,230.24])assert.ok(pile.borrowed.some(letter=>Math.abs(letter.y-y)<.01),'each supporting text and metrics row needs its own arriving material');
  assert.equal(new Set(pile.borrowed.map(letter=>letter.index)).size,pile.borrowed.length,'source pieces cannot be borrowed twice');
  for(let i=0;i<11;i++)tick();
  assert.equal(heading.style.clipPath,'inset(0)');assert.ok(detail.style.clipPath.startsWith('polygon('));
  assert.equal(body.inert,true,'links must wait for the later supporting-text wave');assert.ok(frames.size>0);
  for(let i=0;i<18;i++)tick();
  await assembling;assert.equal(pile.canvas.dataset.assembly,'complete');assert.equal(pile.canvas.dataset.assemblyRows,'5');
  assert.equal(body.inert,false);assert.equal(heading.inert,false);assert.equal(link.inert,false);for(const element of [heading,detail,link,metrics]){assert.equal(element.style.clipPath,undefined);assert.equal(element.dataset.glyphReveal,undefined);}
  pile.destroy();
});

test('interrupting assembly snapshots live coordinates and reduced motion guards simulation',async()=>{
  const {pile,heading,tick}=assemblyFixture();
  const assembling=pile.assemble([heading]);
  for(let i=0;i<6;i++)tick();
  const sample=pile.borrowed[0],liveBefore=pile.overrides.get(sample.index);
  assert.ok(liveBefore,'borrowed glyph has live in-flight coordinates');
  pile.stop();await assembling;
  assert.equal(sample.x,liveBefore.x);assert.equal(sample.y,liveBefore.y);
  pile.available=true;pile.worldReady=true;pile.reduced={matches:true};
  pile.runSimulation();
  assert.equal(pile.simRunning,false,'reduced motion prevents physics simulation restart');
  pile.destroy();
});

test('interrupting assembly never strands unreadable headings or inert links',async()=>{
  const {pile,heading,detail,link,body,row,tick,frames}=assemblyFixture();
  const assembling=pile.assemble([heading]);for(let i=0;i<20;i++)tick();
  pile.stop();await assembling;
  assert.equal(body.inert,false);assert.equal(heading.inert,false);assert.equal(link.inert,false);assert.equal(row.dataset.material,undefined);assert.equal(frames.size,0);
  for(const element of [heading,detail,link]){assert.equal(element.style.clipPath,undefined);assert.equal(element.style.opacity,undefined);assert.equal(element.dataset.glyphReveal,undefined);}
  pile.destroy();
});

test('reading camera preserves the physics world and assembly arrives at unshifted text',async()=>{
  const {pile,heading,body,tick}=assemblyFixture(),original=pile.values.slice();
  pile.cells[0].y=200;pile.values[1]=200;const world=pile.values.slice();
  const moving=pile.setReading(true);for(let i=0;i<30;i++)tick();await moving;
  assert.equal(pile.materialTop+pile.viewOffset,pile.height-pile.readingBand);
  assert.deepEqual(pile.values,world,'the view must not move colliders or lose material');
  const offset=pile.viewOffset,assembling=pile.assemble([heading]);
  assert.ok(pile.borrowed.every(letter=>letter.from.y===world[letter.index*3+1]+offset));
  assert.ok(pile.borrowed.some(letter=>letter.y===112.8),'text targets stay in screen coordinates');
  for(let i=0;i<65;i++)tick();await assembling;assert.equal(body.inert,false);
  const returning=pile.returnLetters(false,{duration:160});for(let i=0;i<10;i++)tick();await returning;
  assert.equal(pile.borrowed.length,0);assert.ok(pile.values.every(Number.isFinite));
  assert.equal(original.length,pile.values.length);pile.destroy();
});

test('repeat assembly uses fewer native pieces, finishes quickly and releases every link',async()=>{
  const {pile,heading,body,tick,frames}=assemblyFixture();
  const first=pile.assemble([heading]),firstCount=pile.borrowed.length;
  pile.stop();await first;pile.borrowed=[];pile.overrides.clear();
  const repeat=pile.assemble([heading],false,{repeat:true});
  assert.ok(pile.borrowed.length<firstCount);assert.equal(pile.canvas.dataset.assemblyKind,'repeat');
  for(let i=0;i<20;i++)tick();await repeat;
  assert.equal(body.inert,false);assert.equal(heading.inert,false);assert.equal(frames.size,0);pile.destroy();
});

test('reduced motion and interrupted reading moves do not retain animation frames',async()=>{
  const {pile,tick,frames}=assemblyFixture();pile.values[1]=200;
  const moving=pile.setReading(true);for(let i=0;i<3;i++)tick();
  await pile.setReading(false,true);await moving;
  assert.equal(pile.viewOffset,0);assert.equal(pile.renderer.offsetY,0);assert.equal(frames.size,0);pile.destroy();
});

test('GPU and canvas renderers shift only the pile, leaving travelling glyphs in screen space',()=>{
  const renderer=new GlyphRenderer({win:{innerWidth:300,innerHeight:600},doc:{},canvas:{}}),values=new Float32Array([10,500,0,20,520,0]);
  const overrides=new Map([[1,{x:100,y:150,angle:.2,alpha:.6}]]);
  renderer.offsetY=80;renderer.renderer={render(){}};renderer.particles=[{},{}];renderer.draw(values,overrides);
  assert.equal(renderer.particles[0].y,580);assert.equal(renderer.particles[1].y,150);assert.equal(renderer.particles[1].alpha,.6);
  const positions=[];renderer.renderer=null;renderer.snapshot={};renderer.cells=Array.from({length:2},()=>({cx:0,cy:0,scaleX:1,scaleY:1}));
  renderer.pen={clearRect(){},save(){},restore(){},rotate(){},drawImage(){},translate(x,y){positions.push([x,y]);}};
  renderer.draw(values,overrides);assert.deepEqual(positions,[[10,580],[100,150]]);assert.deepEqual([...values],[10,500,0,20,520,0]);
});

test('wrapped text reveals in reading order and follows the shorter final line',()=>{
  const group={bounds:{left:100,top:100,width:200,height:48},lines:[{left:100,top:100,bottom:120,width:200},{left:100,top:124,bottom:144,width:80}]};
  assert.equal(textRevealClip(group,0),'inset(0 100% 0 0)');
  assert.equal(textRevealClip(group,.75),'polygon(0 0,100% 0,100% 50%,20% 50%,20% 91.66666666666666%,0 91.66666666666666%)');
  assert.equal(textRevealClip(group,1),'inset(0)');
});

test('nested links and small outbound arrows count as one physical text line',()=>{
  const rect=(left,top,width,height)=>({left,top,width,height});
  const lines=mergeTextLines([rect(100,100,120,20),rect(100,100,120,20),rect(222,104,10,12),rect(100,124,80,20),rect(100,124,80,20)]);
  assert.equal(lines.length,2);assert.equal(lines[0].width,132);assert.equal(lines[1].width,80);assert.equal(lines[1].top,124);
});
