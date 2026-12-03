import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdir,readFile,stat} from 'node:fs/promises';
import {resolve,dirname,extname,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {FACTS,TOPICS} from '../site/explore/data.mjs';
import {agentResources,DEFAULT_SITE_URL,DISCOVERY_LINKS} from './agent-content.mjs';
import {metricsForFact} from '../site/explore/post-metrics.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const payload=resolve(root,'.pages-deploy');
async function walk(directory){
  const entries=await readdir(directory,{withFileTypes:true});
  return (await Promise.all(entries.map(entry=>entry.isDirectory()?walk(resolve(directory,entry.name)):[resolve(directory,entry.name)]))).flat();
}
// Check the actual deploy payload, including literal module/worker imports,
// CSS URLs, HTML navigation, media paths, and new URL(..., import.meta.url).
const files=await walk(payload);
for(const file of files){
  const name=relative(payload,file);
  assert.ok(!/^(?:archive|portfolio|portfolio-frame|piles)\//.test(name),`Retired directory shipped: ${name}`);
  assert.ok(!/(?:vector-|hosted-search|vendor\/search)/.test(name),`Retired search shipped: ${name}`);
  assert.ok(!/(?:^|\/)(?:README\.(?:md|txt)|character-preview\.mjs|prepared-pile\.mjs|favicon\.svg|field-still-tile\.png|asciify-engine-4\.29\.0(?:-[a-f0-9]+)?\.mjs)$/.test(name),`Obsolete or development-only file shipped: ${name}`);
  if(['.js','.mjs'].includes(extname(file))){
    const check=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});
    assert.equal(check.status,0,check.stderr);
  }
  if(!['.html','.css','.js','.mjs'].includes(extname(file))||name.startsWith('vendor/'))continue;
  const source=await readFile(file,'utf8'),references=[];
  if(/\.m?js$/.test(file)){
    for(const pattern of [/(?:\bfrom\s*|\bimport\s*\(|new URL\s*\()\s*['"]([^'"]+)['"]/g,/['"](\/assets\/[^'"]+)['"]/g]){
      references.push(...[...source.matchAll(pattern)].map(match=>match[1]));
    }
  }
  if(file.endsWith('.html'))references.push(...[...source.matchAll(/(?:href|src|poster)=["']([^"']+)["']/g)].map(match=>match[1]));
  if(file.endsWith('.css'))references.push(...[...source.matchAll(/url\(["']?([^\)'"\s]+)/g)].map(match=>match[1]));
  for(const raw of references){
    if(/^(?:[\w+.-]+:|\/\/|#)/.test(raw))continue;
    const pathname=raw.split(/[?#]/)[0];if(!pathname)continue;
    let target=resolve(pathname.startsWith('/')?payload:dirname(file),pathname.startsWith('/')?'.'+pathname:pathname);
    assert.ok(target===payload||target.startsWith(payload+'/'),`Reference escapes payload: ${name}: ${raw}`);
    if((await stat(target).catch(()=>null))?.isDirectory())target=resolve(target,'index.html');
    assert.ok((await stat(target).catch(()=>null))?.isFile(),`Broken reference in ${name}: ${raw}`);
  }
}
const fallback=await readFile(resolve(payload,'browse/index.html'),'utf8');
const ids=[...fallback.matchAll(/\bid="([^"]+)"/g)].map(match=>match[1]);
assert.equal(new Set(ids).size,ids.length,'Duplicate fallback IDs');
for(const fact of FACTS){assert.ok(ids.includes(fact.id),`Missing fallback fact: ${fact.id}`);assert.ok(TOPICS.some(topic=>topic.id===fact.category),`Unmapped category: ${fact.category}`);}
assert.ok(!fallback.includes('<script'),'Fallback must work without scripts');
for(const fact of FACTS.filter(fact=>['now','personal'].includes(fact.category))){
  const entry=fallback.split(`id="${fact.id}">`)[1]?.split('</li>')[0];
  assert.ok(entry&&!entry.includes('class="explore-entry-date"'),`Profile interview date leaked into reading view: ${fact.id}`);
}

const indexable=process.env.SITE_INDEXABLE==='true';
if(indexable)assert.equal(process.env.SITE_URL||DEFAULT_SITE_URL,'https://bread.build/','Only production may be indexed');
const resources=agentResources(process.env.SITE_URL||DEFAULT_SITE_URL);
for(const [path,resource] of resources){
  assert.equal(await readFile(resolve(payload,'.'+path),'utf8'),resource.body,`Stale agent resource: ${path}`);
}
const catalog=JSON.parse(await readFile(resolve(payload,'catalog.json'),'utf8'));
const markdown=await readFile(resolve(payload,'browse/index.md'),'utf8');
assert.equal(catalog.entries.length,FACTS.length,'Catalog count differs');
assert.equal(new Set(catalog.entries.map(entry=>entry.id)).size,FACTS.length,'Duplicate export IDs');
for(const fact of FACTS){
  const entry=catalog.entries.find(entry=>entry.id===fact.id);
  assert.ok(entry,`Missing JSON entry: ${fact.id}`);
  for(const key of ['title','detail','category'])assert.equal(entry[key],fact[key]);
  assert.equal(entry.date,fact.date||null);
  assert.equal(new URL(entry.citationUrl).hash,`#${fact.id}`);
  assert.ok(markdown.includes(`ID: ${fact.id}\n`),`Missing Markdown entry: ${fact.id}`);
  assert.ok(markdown.includes(entry.citationUrl),`Missing Markdown citation: ${fact.id}`);
  assert.equal(entry.metrics?.observedAt,metricsForFact(fact)?.observedAt);
  if(entry.metrics)assert.ok(fallback.includes(entry.metrics.observedAt),'Missing static metric date');
}
for(const path of ['index.html','explore/index.html','browse/index.html']){
  const html=await readFile(resolve(payload,path),'utf8');
  assert.ok(html.includes(`<meta name="robots" content="${indexable?'index,follow':'noindex,nofollow'}">`),`Wrong indexing policy: ${path}`);
  const route=path==='index.html'?'':path.replace(/index\.html$/,'');
  assert.ok(html.includes(`<link rel="canonical" href="https://bread.build/${route}">`),`Wrong canonical URL: ${path}`);
  for(const link of DISCOVERY_LINKS.split('\n'))assert.ok(html.includes(link),`Missing discovery metadata: ${path}`);
}
const headers=await readFile(resolve(payload,'_headers'),'utf8');
assert.equal(headers.includes('X-Robots-Tag: noindex, nofollow'),!indexable,'Wrong response-header indexing policy');
for(const file of files.filter(file=>relative(payload,file).startsWith('vendor/')&&/\.(mjs|wasm)$/.test(file))){
  const digest=createHash('sha256').update(await readFile(file)).digest('hex').slice(0,12);
  const name=relative(payload,file);
  assert.ok(name.endsWith(`-${digest}${extname(file)}`),`Engine is not content addressed: ${name}`);
  assert.ok(headers.includes(`/${name}\n  Cache-Control: public, max-age=31536000, immutable`),`Engine cache policy missing: ${name}`);
  if(file.endsWith('.wasm'))assert.ok(headers.split('\n\n').find(block=>block.startsWith('/'+name+'\n'))?.includes('Content-Type: application/wasm'),'WASM MIME type missing');
  if(file.endsWith('.mjs'))for(const match of (await readFile(file,'utf8')).matchAll(/new URL\(\s*['"]([^'"]+\.wasm)['"]\s*,\s*import\.meta\.url\s*\)/g)){
    assert.ok((await stat(resolve(dirname(file),match[1])).catch(()=>null))?.isFile(),'Vendored WASM URL is broken');
  }
}
assert.ok(!headers.split(/\n\n/).find(block=>block.startsWith('/*\n'))?.includes('Cache-Control:'),'A wildcard cache policy would override immutable engines');
assert.ok(headers.includes('/explore/*\n  Cache-Control: no-cache'),'Explore shell/runtime must revalidate');

const runtime=JSON.parse(await readFile(resolve(payload,'runtime-manifest.json'),'utf8'));
for(const path of [runtime.app,runtime.worker]){
  const source=await readFile(resolve(payload,'.'+path)),digest=createHash('sha256').update(source).digest('hex').slice(0,12);
  assert.ok(path.endsWith('-'+digest+'.mjs'),'Runtime digest differs from its filename');
  assert.ok(headers.includes(path+'\n  Cache-Control: public, max-age=31536000, immutable'),'Runtime must cache immutably');
  assert.ok(!source.includes(Buffer.from('AGFzbQEAAAABwxPz')),'Embedded WASM escaped into runtime');
}
for(const path of ['index.html','explore/index.html'])assert.ok((await readFile(resolve(payload,path),'utf8')).includes(`src="${runtime.app}"`),'Shell uses unbundled startup');
assert.ok((await readFile(resolve(payload,'.'+runtime.app),'utf8')).includes(runtime.worker),'Bundled worker URL is incorrect');

for(const [path,resource] of resources){
  if(path==='/robots.txt')continue;
  assert.ok(headers.includes(`${path}\n  Content-Type: ${resource.type}`),`Missing content type: ${path}`);
}
console.log(`Checked ${files.length} deploy files, local references, JavaScript syntax, and all ${FACTS.length} entries across HTML, Markdown and JSON.`);
