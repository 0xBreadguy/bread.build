import test from 'node:test';
import assert from 'node:assert/strict';
import {BreadCrumbs,CRUMBLE_CLICKS,CRUMB_CLUSTER_SIZE,looseGlyphAt,looseClusterAt,crumbClip} from '../site/explore/bread-crumbs.mjs';

function fixture(){
  const cells=Array.from({length:144},(_,i)=>({x:100+(i%12)*12,y:100+Math.floor(i/12)*12,cx:6,cy:6,sw:12,sh:12,scaleX:1,scaleY:1}));
  const pile={cells,loose:new Set(),crumbMode:false,captures:0,batches:[],
    async capture(){this.captures++;this.crumbMode=true;return true;},
    async loosen(indices){for(const index of indices){assert.equal(this.loose.has(index),false);this.loose.add(index);}this.batches.push(indices);return true;},
    async discardCrumbs(){this.crumbMode=false;this.loose.clear();}};
  const ground={style:{clipPath:''},dataset:{},getBoundingClientRect:()=>({left:0,top:0,width:500,height:500})};
  let transitions=0;const crumbs=new BreadCrumbs({pile,ground,reduced:{matches:false},win:{innerHeight:300},doc:{},onCollapse:()=>{transitions++;}});
  return {crumbs,pile,ground,transitions:()=>transitions};
}

test('native occupied rows bound local clusters and never release a glyph twice',()=>{
  const {pile}=fixture();
  assert.equal(looseGlyphAt(pile.cells,new Set(),{x:30,y:100}),-1);
  assert.equal(looseGlyphAt(pile.cells,new Set(),{x:130,y:300}),-1);
  assert.equal(looseGlyphAt(pile.cells,new Set(),{x:100,y:100}),0);
  assert.equal(looseGlyphAt(pile.cells,new Set([0]),{x:100,y:100}),1);
  const first=looseClusterAt(pile.cells,new Set(),{x:136,y:136});assert.equal(first.length,CRUMB_CLUSTER_SIZE);
  const second=looseClusterAt(pile.cells,new Set(first),{x:136,y:136});assert.ok(second.every(index=>!first.includes(index)));
  assert.deepEqual(looseClusterAt(pile.cells,new Set(),{x:30,y:100}),[]);
  const sparse=[pile.cells[0],{...pile.cells[0],x:112},{...pile.cells[0],x:220}];
  assert.deepEqual(looseClusterAt(sparse,new Set(),{x:100,y:100}),[0,1],'a sparse edge must not borrow distant glyphs');
  assert.equal(crumbClip(pile.cells,[0],{left:0,top:0,width:500,height:500}),'path(evenodd,"M0 0h500v500h-500ZM94 94h12v12h-12Z")');
});

test('rapid taps release separate clusters and the threshold counts clicks rather than glyphs',async()=>{
  const {crumbs,pile,transitions}=fixture();
  await crumbs.drop({x:10,y:10});assert.equal(crumbs.count,0);
  await Promise.all(Array.from({length:CRUMBLE_CLICKS-1},()=>crumbs.drop({x:100,y:100})));
  assert.equal(transitions(),0);assert.equal(pile.batches.length,CRUMBLE_CLICKS-1);
  await Promise.all([crumbs.drop({x:100,y:100}),crumbs.drop({x:100,y:100})]);
  assert.equal(transitions(),1);assert.equal(pile.batches.length,CRUMBLE_CLICKS);
  assert.ok(pile.batches.every(batch=>batch.length>1&&batch.length<=CRUMB_CLUSTER_SIZE));
  assert.equal(pile.loose.size,pile.batches.reduce((sum,batch)=>sum+batch.length,0));assert.equal(pile.captures,1);
});

test('the immediate link can take over an in-flight capture without dropping or duplicating input',async()=>{
  const {crumbs,pile,transitions}=fixture();let finish;
  pile.capture=()=>new Promise(resolve=>{finish=()=>{pile.crumbMode=true;resolve(true);};});
  const tap=crumbs.drop({x:100,y:100});await Promise.resolve();
  const transfer=crumbs.handoff();finish();
  await tap;assert.equal(await transfer,true);assert.equal(pile.loose.size,0);assert.equal(transitions(),0);
  assert.equal(await crumbs.drop({x:100,y:100}),false);
});

test('reset restores the portrait mask and begins a fresh click sequence',async()=>{
  const {crumbs,pile,ground}=fixture();
  await crumbs.drop({x:100,y:100});assert.notEqual(ground.style.clipPath,'');
  await crumbs.reset();assert.equal(ground.style.clipPath,'');assert.equal(crumbs.count,0);assert.equal(pile.loose.size,0);
  await crumbs.drop();assert.equal(crumbs.count,1);assert.equal(pile.captures,2);
  crumbs.destroy();assert.equal(ground.style.clipPath,'');
});
