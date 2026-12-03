import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../site/route.js',import.meta.url),'utf8');
function route({pathname='/',hash='',search=''}={}){
  const root={dataset:{}},redirects=[];
  runInNewContext(source,{URLSearchParams,document:{documentElement:root},window:{location:{pathname,hash,search,replace:url=>redirects.push(url)}}});
  return {root,redirects};
}
test('direct explorer visits receive the prepaint state without affecting the landing',()=>{
  for(const pathname of ['/explore','/explore/'])assert.equal(route({pathname}).root.dataset.exploreRoute,'true');
  assert.equal(route().root.dataset.exploreRoute,undefined);
});
test('old chapter and project bookmarks open the matching current catalog query',()=>{
  for(const [hash,query] of [['#work','Projects'],['#writing','Writing'],['#polymarkets','How Many Polymarkets?'],['#belief-assets','How I work']]){
    const result=route({pathname:'/explore/',hash,search:'?ref=test'});
    assert.equal(result.redirects.length,1);
    const url=new URL(result.redirects[0],'https://bread.test');
    assert.equal(url.pathname,'/explore/');assert.equal(url.searchParams.get('q'),query);
    assert.equal(url.searchParams.get('ref'),'test');assert.equal(url.hash,'');
  }
  for(const hash of ['#contact','#unrecognized','#toString','#constructor','#__proto__',''])assert.deepEqual(route({hash}).redirects,[]);
});
