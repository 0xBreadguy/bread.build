import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {handlePortfolioQuery} from '../site/explore/service.mjs';
import {agentResources} from './agent-content.mjs';
import {renderStaticPortfolio} from './render-static-portfolio.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../site');
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const resources=agentResources(`http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}/`);
const redirects=(await readFile(resolve(root,'_redirects'),'utf8')).trim().split('\n').map(line=>line.trim().split(/\s+/));
const localSecrets={...process.env};
try{for(const line of (await readFile(resolve(root,'../.dev.vars'),'utf8')).split('\n')){
  const match=line.match(/^([A-Z_]+)=(.*)$/);if(match&&!localSecrets[match[1]])localSecrets[match[1]]=match[2].trim();
}}catch{}
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.pdf': 'application/pdf', '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.json': 'application/json', '.wasm': 'application/wasm',
};
const staticHeaders={
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
  'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'",
};
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const resource=resources.get(pathname);
    if(resource){res.writeHead(200,{...staticHeaders,'Content-Type':resource.type,'Link':'</llms.txt>; rel="describedby"'}).end(req.method==='HEAD'?undefined:resource.body);return;}
    const redirect=redirects.find(([from])=>from===pathname);
    if(redirect){res.writeHead(Number(redirect[2]),{Location:redirect[1]+new URL(req.url,'http://localhost').search}).end();return;}
    if(/^\/browse(?:\/index.html|\/)?$/.test(pathname)){
      res.writeHead(200,{...staticHeaders,'Content-Type':'text/html; charset=utf-8'});
      res.end(req.method==='HEAD'?undefined:renderStaticPortfolio());return;
    }
    if(pathname==='/api/portfolio'){
      let body='';for await(const chunk of req){body+=chunk;if(body.length>2048){res.writeHead(413).end();return;}}
      const request=new Request(`http://${req.headers.host}${req.url}`,{method:req.method,headers:req.headers,...(req.method==='POST'?{body}:{})});
      const response=await handlePortfolioQuery(request,localSecrets);
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
    }
    let file = resolve(root, `.${/^\/explore(?:\/index.html|\/)?$/.test(pathname)?'/index.html':pathname}`);
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403).end('Forbidden'); return;
    }
    if ((await stat(file)).isDirectory()) file = resolve(file, 'index.html');
    const data = await readFile(file);
    res.writeHead(200, {
      ...staticHeaders,
      'Content-Type': types[extname(file)] || 'application/octet-stream',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
});
server.listen(port, host, () => console.log(`Local: http://${host}:${port}/`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
