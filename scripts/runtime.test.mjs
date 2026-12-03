import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {buildRuntime} from './build-runtime.mjs';

test('bundled startup keeps worker and asset URLs valid after moving module locations',async()=>{
  const root=await mkdtemp(join(tmpdir(),'bread-runtime-'));
  try{
    await Promise.all(['explore','vendor','assets'].map(path=>mkdir(join(root,path))));
    await writeFile(join(root,'index.html'),'<script type="module" src="/app.js"></script>');
    await writeFile(join(root,'explore/index.html'),'<script type="module" src="/app.js"></script>');
    await writeFile(join(root,'_headers'),'/*\n  X-Content-Type-Options: nosniff\n');
    await writeFile(join(root,'app.js'),"import {GlyphPile} from './explore/glyph-pile.mjs'; globalThis.__runtimeTest=new GlyphPile();");
    await writeFile(join(root,'explore/glyph-pile.mjs'),`export class GlyphPile{
  constructor(){
    this.worker=new URL('./physics-worker.mjs',import.meta.url).pathname;
    this.asset=new URL('../assets/test.png',import.meta.url).pathname;
  }
  cacheKey(){return 'key';}
  engine(){return import('../vendor/engine.mjs');}
}`);
    await writeFile(join(root,'explore/physics-worker.mjs'),"import {value} from './dep.mjs'; self.postMessage(value);");
    await writeFile(join(root,'explore/dep.mjs'),'export const value=17;');
    const {app,worker}=await buildRuntime(root);
    assert.ok((await readFile(join(root,'index.html'),'utf8')).includes(app.path));
    assert.ok(Buffer.from(app.data).includes(Buffer.from('/vendor/engine.mjs')),'external engine must keep its root URL');
    assert.ok(!Buffer.from(app.data).includes(Buffer.from('__pileBench')),'production must have no profiling hook');
    assert.ok(app.path.includes(createHash('sha256').update(app.data).digest('hex').slice(0,12)));
    await import(pathToFileURL(join(root,'.'+app.path)));
    assert.equal(globalThis.__runtimeTest.worker,worker.path);assert.equal(globalThis.__runtimeTest.asset,'/assets/test.png');
  }finally{delete globalThis.__runtimeTest;await rm(root,{recursive:true,force:true});}
});

test('external engine preserves the exact pinned WASM bytecode',async()=>{
  const bytes=await readFile(new URL('../site/vendor/rapier2d-0.21.0.wasm',import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'322b00649f412e75e047c79741b6b89e6323f6f81034d114a9e8ab872bae7435');
  assert.ok(WebAssembly.validate(bytes));
  const glue=await readFile(new URL('../site/vendor/rapier2d-0.21.0.mjs',import.meta.url),'utf8');
  assert.ok(glue.length<300000);assert.ok(!glue.includes('AGFzbQEAAAABwxPz'));
});
