import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {renderStaticPortfolio} from './render-static-portfolio.mjs';

async function fixture(run){
  const directory=await mkdtemp(resolve(tmpdir(),'bread-indexing-'));
  try{
    await mkdir(resolve(directory,'explore'));await mkdir(resolve(directory,'browse'));
    const home=await readFile('site/index.html','utf8');
    await writeFile(resolve(directory,'index.html'),home);
    await writeFile(resolve(directory,'explore/index.html'),home);
    await writeFile(resolve(directory,'browse/index.html'),renderStaticPortfolio());
    await writeFile(resolve(directory,'_headers'),await readFile('site/_headers'));
    await run(directory);
  }finally{await rm(directory,{recursive:true,force:true});}
}
const apply=(directory,...args)=>execFileSync('python3',['scripts/indexing_policy.py',directory,...args],{encoding:'utf8',stdio:'pipe'});

test('preview payloads stay unindexed while all three pages identify their production canonical',async()=>fixture(async directory=>{
  apply(directory);
  for(const [name,route] of [['index.html',''],['explore/index.html','explore/'],['browse/index.html','browse/']]){
    const html=await readFile(resolve(directory,name),'utf8');
    assert.match(html,/<meta name="robots" content="noindex,nofollow">/);
    assert.ok(html.includes(`<link rel="canonical" href="https://bread.build/${route}">`));
  }
  assert.match(await readFile(resolve(directory,'_headers'),'utf8'),/X-Robots-Tag: noindex, nofollow/);
}));

test('production removes both indexing blockers and retains security headers',async()=>fixture(async directory=>{
  apply(directory,'--indexable');apply(directory,'--indexable');
  for(const name of ['index.html','explore/index.html','browse/index.html']){
    const html=await readFile(resolve(directory,name),'utf8');
    assert.match(html,/<meta name="robots" content="index,follow">/);
    assert.ok(!html.includes('noindex'));assert.equal((html.match(/rel="canonical"/g)||[]).length,1);
  }
  const headers=await readFile(resolve(directory,'_headers'),'utf8');
  assert.ok(!headers.includes('X-Robots-Tag:'));
  assert.match(headers,/Content-Security-Policy:/);assert.match(headers,/Strict-Transport-Security:/);
  apply(directory);
  assert.match(await readFile(resolve(directory,'_headers'),'utf8'),/X-Robots-Tag: noindex, nofollow/);
}));

test('indexing cannot be enabled for a preview origin or non-main Pages branch',async()=>fixture(async directory=>{
  assert.throws(()=>apply(directory,'--indexable','--site-url','https://preview.pages.dev/'),/Indexing is only enabled/);
  assert.throws(()=>execFileSync('python3',['scripts/build-github-deploy.py'],{env:{...process.env,SITE_URL:'https://bread.build/',SITE_INDEXABLE:'true',CF_PAGES_BRANCH:'feature'},stdio:'pipe'}),/Indexing requires/);
}));
