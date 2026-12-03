import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

// Preserve the pinned engine's exact bytes; only its delivery changes.
export async function splitRapierWasm(jsPath=resolve('site/vendor/rapier2d-0.21.0.mjs')){
  const source=await readFile(jsPath,'utf8'),api=(await import(pathToFileURL(jsPath).href+'?split')).default;
  const original=String(api.init),match=original.match(/module_or_path:\w+\.toByteArray\("([A-Za-z0-9+/=]+)"\)\.buffer/);
  if(!match)throw Error('Expected pinned embedded Rapier initializer');
  const wasm=Buffer.from(match[1],'base64');if(!WebAssembly.validate(wasm))throw Error('Invalid extracted engine');
  const name=original.match(/^function ([\w$]+)\(\)/)?.[1];if(!name||!source.includes(original))throw Error('Initializer does not match source');
  const replacement=original.replace(`function ${name}()`,`function ${name}(module)`)
    .replace(match[0],`module_or_path:module??new URL('./rapier2d-0.21.0.wasm',import.meta.url)`);
  const wasmPath=jsPath.replace(/\.mjs$/,'.wasm');
  const notice='// Modified from @dimforge/rapier2d-compat 0.21.0 (Apache-2.0) to load rapier2d-0.21.0.wasm externally.\n';
  const next=source.replace(original,replacement);
  await writeFile(wasmPath,wasm);await writeFile(jsPath,next.startsWith(notice)?next:notice+next);
  console.log(`Extracted unchanged Rapier WASM: ${wasm.length} bytes, SHA-256 ${createHash('sha256').update(wasm).digest('hex')}`);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await splitRapierWasm();
