import {build} from 'esbuild';
import {readFile,writeFile,mkdir,realpath} from 'node:fs/promises';
import {resolve,dirname,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

export async function buildRuntime(root,{write=true}={}){
  root=await realpath(resolve(root));let workerPath;
  async function bundle(entry,name){
    const result=await build({entryPoints:[resolve(root,entry)],bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',minify:true,
      outfile:resolve(root,'runtime/'+name+'.mjs'),legalComments:'eof',plugins:[{name:'runtime-assets',setup(api){
        api.onResolve({filter:/^node:/},args=>({path:args.path,external:true}));
        api.onResolve({filter:/vendor\//},args=>({path:'/vendor/'+args.path.split('/').at(-1),external:true}));
        api.onLoad({filter:/\.m?js$/},async args=>{
          let contents=await readFile(args.path,'utf8');
          contents=contents.replace(/new URL\(\s*(['"])(\.{1,2}\/[^'"]+)\1\s*,\s*import\.meta\.url\s*\)/g,(_,quote,path)=>{
            let url='/'+relative(root,resolve(dirname(args.path),path)).split(sep).join('/');
            if(url==='/explore/physics-worker.mjs'&&workerPath)url=workerPath;
            return `new URL(${JSON.stringify(url)},import.meta.url)`;
          });
          return {contents,loader:'js'};
        });
      }}]});
    const data=result.outputFiles[0].contents,digest=createHash('sha256').update(data).digest('hex').slice(0,12);
    return {path:`/runtime/${name}-${digest}.mjs`,data};
  }
  const worker=await bundle('explore/physics-worker.mjs','physics-worker');workerPath=worker.path;
  const app=await bundle('app.js','app');
  if(write){
    await mkdir(resolve(root,'runtime'),{recursive:true});
    for(const asset of [app,worker])await writeFile(resolve(root,'.'+asset.path),asset.data);
    for(const path of ['index.html','explore/index.html']){
      const file=resolve(root,path),html=await readFile(file,'utf8');
      if(!html.includes('src="/app.js"'))throw Error('Application entry marker missing');
      await writeFile(file,html.replace('src="/app.js"',`src="${app.path}"`));
    }
    await writeFile(resolve(root,'runtime-manifest.json'),JSON.stringify({app:app.path,worker:worker.path}));
    const headers=resolve(root,'_headers');await writeFile(headers,(await readFile(headers,'utf8'))+'\n'+[app,worker].map(asset=>`${asset.path}\n  Cache-Control: public, max-age=31536000, immutable\n`).join('\n'));
    console.log(`Bundled runtime: ${app.data.length} app bytes; ${worker.data.length} worker bytes`);
  }
  return {app,worker};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await buildRuntime(process.argv[2]||'.pages-deploy');
