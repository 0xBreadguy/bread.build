import test from 'node:test';
import assert from 'node:assert/strict';
import {FACTS,FACT_BY_ID} from '../site/explore/data.mjs';
import {POST_METRICS} from '../site/explore/post-metrics-data.mjs';
import {metricsForFact,formatMetricCount,appendPostMetrics} from '../site/explore/post-metrics.mjs';
import {normalizeXMetrics} from './import-x-metrics.mjs';

const node=tag=>({tag,attributes:{},children:[],setAttribute(key,value){this.attributes[key]=value;},append(...children){this.children.push(...children);}});
const doc={createElement:node,createElementNS:(_,tag)=>node(tag)};

test('public metrics remain attached to the exact approved post and retain explicit zeros',()=>{
  assert.equal(Object.keys(POST_METRICS.posts).length,14);
  for(const fact of FACTS){const record=metricsForFact(fact);if(record)assert.ok(fact.links.some(link=>link.url===record.url));}
  assert.equal(metricsForFact(FACT_BY_ID.get('x402')).impressions,13375);
  assert.equal(metricsForFact(FACT_BY_ID.get('native-vrf')).bookmarks,0);
  assert.equal(metricsForFact(FACT_BY_ID.get('faucets')),null);
  assert.equal(metricsForFact(FACT_BY_ID.get('contact-x')),null);
  assert.equal(metricsForFact({...FACT_BY_ID.get('x402'),links:[{url:'https://x.com/bread_/status/123'}]}),null,'a new URL must not inherit the former post’s counts');
  assert.equal(metricsForFact(FACT_BY_ID.get('x402'),{posts:{x402:{...POST_METRICS.posts.x402,likes:null}}}),null);
});

test('compact icons expose exact counts and source dates without adding controls or contact clutter',()=>{
  const body=node('div');appendPostMetrics({doc,body,fact:FACT_BY_ID.get('x402')});
  const row=body.children[0];assert.match(row.attributes['aria-label'],/@bread_.*29 October 2026/);
  assert.deepEqual(row.children.map(metric=>metric.children[1].textContent),['13.4K','138','31']);
  assert.deepEqual(row.children.map(metric=>metric.attributes['aria-label']),['13,375 views on X','138 likes on X','31 bookmarks on X']);
  for(const metric of row.children){assert.equal(metric.tag,'span');assert.equal(metric.attributes.tabindex,undefined);assert.equal(metric.children[0].attributes['aria-hidden'],'true');assert.match(metric.title,/Snapshot 29 October 2026/);}
  const empty=node('div');appendPostMetrics({doc,body:empty,fact:FACT_BY_ID.get('contact-x')});assert.equal(empty.children.length,0);
  assert.equal(formatMetricCount(0),'0');assert.equal(formatMetricCount(1450951),'1.5M');
});

test('snapshot normalizer accepts complete current coverage and rejects inexact or mismatched input',()=>{
  const fields=['impressions','likes','bookmarks'],now=Date.parse('2026-10-30T12:00:00Z');
  const current=FACTS.flatMap(fact=>{
    const url=fact.links.find(link=>/^https:\/\/x\.com\/[^/]+\/status\/\d+$/.test(link.url))?.url;
    return url?[{id:fact.id,url}]:[];
  });
  const makeRaw=posts=>({schemaVersion:1,retrievedAt:'2026-10-29T20:25:19Z',method:'Exact source-field fixture',posts:posts.map(({id,url},index)=>({
    factId:id,url,evidenceUrl:url,postId:url.split('/').at(-1),authorHandle:url.split('/')[3],observedAt:'2026-10-29T20:25:19Z',
    metrics:Object.fromEntries(fields.map((field,i)=>[field,{value:index*10+i,displayed:null,precision:'exact',evidence:`public_metrics.${field}`}]))
  }))});
  const raw=makeRaw(current),snapshot=normalizeXMetrics(raw,{now});
  assert.ok(current.length>0);assert.deepEqual(Object.keys(snapshot.posts),current.map(post=>post.id));
  for(const [index,{id,url}]of current.entries())assert.deepEqual(snapshot.posts[id],{url,observedAt:raw.retrievedAt,impressions:index*10,likes:index*10+1,bookmarks:index*10+2});
  assert.equal(snapshot.posts.faucets.url,FACT_BY_ID.get('faucets').links[0].url,'the actual default catalog path must accept the current launch');
  const multipleLinks=structuredClone(FACTS);multipleLinks.find(fact=>fact.id===current[0].id).links.push({url:current[1].url});
  assert.deepEqual(normalizeXMetrics(raw,{facts:multipleLinks,now}),snapshot,'one chosen verified post per fact, even with multiple approved links');
  const historical=makeRaw(Object.entries(POST_METRICS.posts).map(([id,post])=>({id,url:post.url})));
  assert.throws(()=>normalizeXMetrics(historical,{now}),/cover every catalog post|Post identity mismatch/,'historical URLs cannot satisfy a current-catalog refresh');
  for(const [mutate,error]of [
    [input=>input.posts.pop(),/cover every catalog post/],
    [input=>input.posts.push(input.posts[0]),/duplicate fact ID/],
    [input=>{input.posts[0].postId='123';},/Post identity mismatch/],
    [input=>{input.posts[0].factId='unknown';},/Post identity mismatch/],
    [input=>{input.posts[0].metrics.impressions.displayed='0.3K';},/Unverified or inexact impressions/],
    [input=>{input.posts[0].metrics.likes.value=null;},/Unverified or inexact likes/],
    [input=>{input.posts[0].metrics.bookmarks.precision='unavailable';},/Unverified or inexact bookmarks/],
    [input=>{input.posts[0].metrics.impressions.value=Number.MAX_SAFE_INTEGER+1;},/Unverified or inexact impressions/],
  ]){const invalid=structuredClone(raw);mutate(invalid);assert.throws(()=>normalizeXMetrics(invalid,{now}),error);}
});
