import {build} from 'esbuild';
import {copyFile,writeFile} from 'node:fs/promises';
import {splitRapierWasm} from './split-rapier-wasm.mjs';

const root=new URL('../',import.meta.url);
const bundle=async(contents,outfile)=>build({stdin:{contents,resolveDir:root.pathname,sourcefile:outfile},outfile:new URL(`site/vendor/${outfile}`,root).pathname,bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,legalComments:'eof'});
await bundle("export {default} from '@dimforge/rapier2d-compat';",'rapier2d-0.21.0.mjs');
await splitRapierWasm(new URL('site/vendor/rapier2d-0.21.0.mjs',root).pathname);
await bundle("import 'pixi.js/unsafe-eval'; export {WebGLRenderer,Container,ParticleContainer,Particle,CanvasSource,Texture,Rectangle} from 'pixi.js';",'pixi-glyphs-8.22.0.mjs');
await copyFile(new URL('node_modules/pixi.js/LICENSE',root),new URL('site/vendor/pixi-LICENSE.txt',root));
// The package declares Apache-2.0 but does not include a license text.
const license=await fetch('https://raw.githubusercontent.com/dimforge/rapier/master/LICENSE').then(response=>{if(!response.ok)throw Error('Rapier license unavailable');return response.text();});
await writeFile(new URL('site/vendor/rapier-LICENSE.txt',root),license);
console.log('Vendored Rapier 0.21.0 and the PixiJS 8.22.0 glyph renderer.');
