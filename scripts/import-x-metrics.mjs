import {readFile,writeFile,rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {FACTS} from '../site/explore/data.mjs';

const fields=['impressions','likes','bookmarks'];
const validTime=(value,now)=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT.*Z$/.test(value)&&Number.isFinite(Date.parse(value))&&Date.parse(value)<=now+300000;
export function normalizeXMetrics(input,{facts=FACTS,now=Date.now()}={}){
  if(input?.schemaVersion!==1||!validTime(input.retrievedAt,now)||typeof input.method!=='string'||!input.method.trim()||!Array.isArray(input.posts))throw Error('Invalid snapshot metadata');
  // Each entry displays one verified post snapshot, even when it links to
  // several posts (for example, a launch and a separate build article).
  const expected=facts.map(fact=>({id:fact.id,urls:fact.links.map(link=>link.url).filter(url=>/^https:\/\/x\.com\/[^/]+\/status\/\d+$/.test(url))})).filter(fact=>fact.urls.length);
  const incoming=new Map();
  for(const post of input.posts){
    if(!post||typeof post.factId!=='string'||incoming.has(post.factId))throw Error('Missing or duplicate fact ID');
    incoming.set(post.factId,post);
  }
  if(incoming.size!==expected.length)throw Error('Refresh must cover every catalog post; existing snapshot retained');
  const posts={};
  for(const {id,urls}of expected){
    const post=incoming.get(id);
    if(!post||!urls.includes(post.url))throw Error(`Post identity mismatch: ${id}`);
    const url=post.url,parts=new URL(url).pathname.split('/');
    if(post.evidenceUrl!==url||post.postId!==parts[3]||post.authorHandle?.replace(/^@/,'').toLowerCase()!==parts[1].toLowerCase())throw Error(`Post identity mismatch: ${id}`);
    if(!validTime(post.observedAt,now)||Math.abs(Date.parse(post.observedAt)-Date.parse(input.retrievedAt))>86400000)throw Error(`Invalid observation time: ${id}`);
    const counts={};
    for(const field of fields){
      const metric=post.metrics?.[field];
      if(metric?.precision!=='exact'||!Number.isSafeInteger(metric.value)||metric.value<0||typeof metric.evidence!=='string'||!metric.evidence.trim()||metric.displayed!=null&&(!/^[\d, ]+$/.test(metric.displayed)||Number(metric.displayed.replace(/[, ]/g,''))!==metric.value))throw Error(`Unverified or inexact ${field}: ${id}; existing snapshot retained`);
      counts[field]=metric.value;
    }
    posts[id]={url,observedAt:post.observedAt,...counts};
  }
  return {schemaVersion:1,retrievedAt:input.retrievedAt,source:'Public X post snapshot',posts};
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(process.argv.length!==3)throw Error('Usage: node scripts/import-x-metrics.mjs <x-metrics-snapshot.json>');
  const snapshot=normalizeXMetrics(JSON.parse(await readFile(process.argv[2],'utf8')));
  const target=new URL('../site/explore/post-metrics-data.mjs',import.meta.url),temporary=new URL(`./post-metrics-data.${process.pid}.tmp`,target);
  await writeFile(temporary,'// Public X counts. Regenerate with scripts/import-x-metrics.mjs; never estimate missing values.\nexport const POST_METRICS = '+JSON.stringify(snapshot,null,2)+';\n');
  await rename(temporary,target);
  console.log(`Imported ${Object.keys(snapshot.posts).length} posts checked ${snapshot.retrievedAt}`);
}
