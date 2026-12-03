import test from 'node:test';
import assert from 'node:assert/strict';
import {readQueryBody} from '../site/explore/service.mjs';

const endpoint='https://bread.test/api/portfolio';
const headers={'Content-Type':'application/json',Origin:'https://bread.test'};
const request=(query,ip='192.0.2.1')=>new Request(endpoint,{method:'POST',headers:{...headers,'CF-Connecting-IP':ip},body:JSON.stringify({query})});
const service=id=>import(`../site/explore/service.mjs?security=${id}`);

function streamed(chunks,{cancel=()=>{},close=true}={}){
  return new Request(endpoint,{method:'POST',headers,duplex:'half',body:new ReadableStream({
    start(controller){for(const chunk of chunks)controller.enqueue(chunk);if(close)controller.close();},cancel,
  })});
}

test('stream limits count actual bytes and cancel before consuming an oversized body',async()=>{
  let cancelled=false;
  const req=streamed([new Uint8Array(1024),new Uint8Array(1025)],{close:false,cancel(){cancelled=true;}});
  await assert.rejects(readQueryBody(req),error=>error===413);
  assert.equal(cancelled,true);
  const {handlePortfolioQuery}=await service('bytes');
  const unicode=new Request(endpoint,{method:'POST',headers,body:JSON.stringify({query:'Projects',padding:'🍞'.repeat(600)})});
  assert.equal((await handlePortfolioQuery(unicode)).status,413);
  assert.equal(await readQueryBody(streamed([new TextEncoder().encode(' '.repeat(2048))])),' '.repeat(2048));
});

test('a stalled body hits an absolute deadline and cancels the stream',async()=>{
  let cancelled=false;
  await assert.rejects(readQueryBody(streamed([],{close:false,cancel(){cancelled=true;}}),{timeoutMs:20}),error=>error===408);
  assert.equal(cancelled,true);
});

test('invalid encoding and transport failures return controlled client errors',async()=>{
  await assert.rejects(readQueryBody(streamed([new Uint8Array([0xff])])),error=>error===400);
  const {handlePortfolioQuery}=await service('broken');
  const req=new Request(endpoint,{method:'POST',headers,duplex:'half',body:new ReadableStream({start(c){c.error(Error('transport details'));}})});
  const response=await handlePortfolioQuery(req);
  assert.equal(response.status,400);assert.ok(!(await response.text()).includes('transport'));
});

test('paid inference requires an explicit switch and disabled mode ignores cached model results',async()=>{
  const {handlePortfolioQuery}=await service('switch');let touched=false;
  const options={fetcher(){touched=true;throw Error('must not spend');},cache:{match(){touched=true;throw Error('must not read model cache');}}};
  for(const flag of [undefined,'false','TRUE']){
    const response=await handlePortfolioQuery(request('hospital system interoperability work'),{TYPESAFE_API_KEY:'test',PORTFOLIO_MODEL_ENABLED:flag},{},options);
    const answer=await response.json();assert.equal(answer.mode,'index');assert.ok(answer.ids.includes('technical-and-human'));
    assert.equal(response.headers.get('Cache-Control'),'no-store');assert.equal(response.headers.get('Strict-Transport-Security'),'max-age=2592000');
  }
  assert.equal(touched,false);
});

test('topic and malformed requests share the local limiter, with retry guidance',async()=>{
  const {handlePortfolioQuery}=await service('local-limit');
  for(let i=0;i<20;i++)assert.equal((await handlePortfolioQuery(request('Projects'))).status,200);
  const denied=await handlePortfolioQuery(request('hospital work'));
  assert.equal(denied.status,429);assert.equal(denied.headers.get('Retry-After'),'60');
  assert.equal((await handlePortfolioQuery(request('Projects','192.0.2.2'))).status,200);
  assert.equal((await handlePortfolioQuery(new Request(endpoint,{method:'POST',headers:{...headers,'Content-Type':'application/json-evil'},body:'{}'}))).status,415);
});

test('IP churn cannot grow the isolate counter map without bound and IPv6 addresses share a /64 bucket',async()=>{
  const {handlePortfolioQuery}=await service('capacity');
  for(let i=0;i<20;i++)assert.equal((await handlePortfolioQuery(request('Projects',`2001:db8:aaaa:bbbb::${(i+1).toString(16)}`))).status,200);
  assert.equal((await handlePortfolioQuery(request('Projects','2001:db8:aaaa:bbbb::ffff'))).status,429);
  for(let i=1;i<2000;i++)assert.equal((await handlePortfolioQuery(request('Projects',`2001:db8:0:${i.toString(16)}::1`))).status,200);
  assert.equal((await handlePortfolioQuery(request('Projects','192.0.2.250'))).status,429);
  assert.equal((await handlePortfolioQuery(request('Projects','2001:db8:0:1::2'))).status,200);
});

test('enabled model mode rejects pages.dev origins and missing Origin headers',async()=>{
  const {handlePortfolioQuery}=await service('origin-guard');
  const env={PORTFOLIO_MODEL_ENABLED:'true',TYPESAFE_API_KEY:'test'};
  const pagesReq=new Request('https://bread-portfolio.pages.dev/api/portfolio',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://bread-portfolio.pages.dev'},body:JSON.stringify({query:'Projects'})});
  assert.equal((await handlePortfolioQuery(pagesReq,env)).status,403);
  const noOrigin=new Request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'Projects'})});
  assert.equal((await handlePortfolioQuery(noOrigin,env)).status,403);
});
