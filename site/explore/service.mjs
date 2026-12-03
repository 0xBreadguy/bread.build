import {FACTS,FACT_BY_ID,CATALOG_VERSION} from './data.mjs';
import {normalizeQuery,exactTopic,topicFacts,localSearch,jevQuestions,selectJevFacts,SEARCH_VERSION} from './search.mjs';
import {planQuery} from './query-plan.mjs';

let depletedPrimary=false;
const buckets=new Map();
const BODY_LIMIT=2048,READ_DEADLINE_MS=5000,MAX_BUCKETS=2000;

// Count streamed bytes, including requests with no trustworthy Content-Length.
export async function readQueryBody(request,{timeoutMs=READ_DEADLINE_MS}={}){
  if(Number(request.headers.get('content-length'))>BODY_LIMIT)throw 413;
  if(!request.body)return '';
  const reader=request.body.getReader(),chunks=[];let size=0,timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(408),timeoutMs);});
  try{
    while(true){
      const {done,value}=await Promise.race([reader.read(),deadline]);
      if(done)break;
      size+=value.byteLength;if(size>BODY_LIMIT)throw 413;chunks.push(value);
    }
    const bytes=new Uint8Array(size);let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }catch(error){
    // Do not wait on cancellation of an uncooperative peer.
    void reader.cancel().catch(()=>{});throw typeof error==='number'?error:400;
  }finally{clearTimeout(timer);reader.releaseLock();}
}

function bucketKey(ip){
  const raw=String(ip||'unknown').trim().toLowerCase();
  if(!raw.includes(':'))return raw;
  const [head,tail]=raw.split('::');
  const left=head?head.split(':'):[],right=tail?tail.split(':'):[];
  const missing=8-left.length-right.length;
  if(missing<0||(tail!==undefined&&raw.indexOf('::')!==raw.lastIndexOf('::')))return raw;
  const groups=tail!==undefined?[...left,...Array(missing).fill('0'),...right]:left;
  if(groups.length<4)return raw;
  return groups.slice(0,4).map(group=>group.padStart(4,'0')).join(':')+'::/64';
}

function admitIp(ip){
  const now=Date.now(),key=bucketKey(ip);
  for(const [entry,value]of buckets)if(now-value.start>=60000)buckets.delete(entry);
  let bucket=buckets.get(key);
  if(!bucket){
    if(buckets.size>=MAX_BUCKETS)return false;
    bucket={start:now,count:0};buckets.set(key,bucket);
  }
  return ++bucket.count<=20;
}
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Strict-Transport-Security':'max-age=2592000'}});
const exhausted=(status,error)=>status===402||/insufficient[_\s-]*(credits?|balance|funds)|credits?[_\s-]*(exhausted|depleted)|quota[_\s-]*exhausted/i.test(JSON.stringify(error??{}));

export async function queryJev(query,env,{fetcher=fetch,candidates=FACTS}={}){
  let approved=[...new Set(candidates.map(record=>record.id))].map(id=>FACT_BY_ID.get(id));
  if(!approved.length||approved.some(record=>!record))throw Error('Invalid portfolio candidates');
  const plan=planQuery(query);approved=approved.filter(record=>plan.ids.includes(record.id));
  if(!approved.length)return {facts:[],mode:'filter',model:null,usage:{input_tokens:0,output_tokens:0}};
  const listed=new Set(plan.parts.filter(part=>part.exhaustive).flatMap(part=>part.ids));
  const metadata=approved.filter(record=>listed.has(record.id));
  approved=approved.filter(record=>!listed.has(record.id));
  if(!approved.length)return {facts:metadata.slice(0,10),mode:'metadata',model:null,usage:{input_tokens:0,output_tokens:0}};
  const questions=jevQuestions(approved,plan);
  const keys=depletedPrimary?[env.TYPESAFE_API_KEY_FALLBACK]:[env.TYPESAFE_API_KEY,env.TYPESAFE_API_KEY_FALLBACK];
  for(let i=0;i<keys.length;i++){
    if(!keys[i])continue;
    const response=await fetcher('https://api.typesafe.ai/v1/systemone',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${keys[i]}`},signal:AbortSignal.timeout(8000),
      body:JSON.stringify({model:'jev-latest',state:{query:plan.parts.map(part=>part.request).join(' OR '),subject:'Every candidate is an approved fact about Bread. Evaluate only the per-question search requests; each record need only answer one of those independent subjects.'},questions})});
    const result=await response.json().catch(()=>({}));
    if(response.ok){
      if(!result.answers||Object.keys(questions).some(id=>!Number.isFinite(result.answers[id]?.noul)||result.answers[id].noul<0||result.answers[id].noul>1))throw Error('Portfolio model returned incomplete judgments');
      const answers=Object.fromEntries(approved.map(record=>[record.id,result.answers[record.id]]));
      return {facts:[...metadata,...selectJevFacts(answers)].slice(0,10),model:result.model,usage:result.usage};
    }
    if(exhausted(response.status,result)&&keys[i]===env.TYPESAFE_API_KEY&&env.TYPESAFE_API_KEY_FALLBACK){depletedPrimary=true;continue;}
    throw Error(`Portfolio model returned ${response.status}`);
  }
  throw Error('Portfolio model is not configured');
}

export async function handlePortfolioQuery(request,env={},ctx={},options={}){
  const url=new URL(request.url);
  if(request.method!=='POST')return json({error:'Use POST'},405);
  const origin=request.headers.get('Origin');
  if(origin&&origin!==url.origin)return json({error:'Origin not allowed'},403);
  if(env.PORTFOLIO_MODEL_ENABLED==='true'&&(url.hostname.endsWith('.pages.dev')||!origin))return json({error:'Origin not allowed'},403);
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return json({error:'JSON required'},415);
  const ip=request.headers.get('CF-Connecting-IP')??'unknown';
  if(!admitIp(ip)){const response=json({error:'Please wait a moment before trying again'},429);response.headers.set('Retry-After','60');return response;}
  let text;try{text=await readQueryBody(request);}catch(status){return json({error:status===413?'Query too long':status===408?'Request timed out':'Invalid query'},status);}
  let body;try{body=JSON.parse(text);}catch{return json({error:'Invalid query'},400);}
  if(!body||typeof body.query!=='string'||body.query.length>320)return json({error:'Query must be at most 320 characters'},400);
  const query=normalizeQuery(body.query);if(!query)return json({error:'Add a topic to explore'},400);
  const topic=exactTopic(query);
  if(topic)return json({query,ids:topicFacts(topic).map(fact=>fact.id),mode:'topic'});
  // Fail closed for paid inference. Preview and production must opt in separately.
  if(env.PORTFOLIO_MODEL_ENABLED!=='true')return json({query,ids:localSearch(query).map(fact=>fact.id),mode:'index'});
  const cache=options.cache??globalThis.caches?.default;
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`${CATALOG_VERSION}\0${SEARCH_VERSION}\0${query.toLowerCase()}`));
  const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  const cacheKey=new Request(`${url.origin}/api/portfolio-cache/${hash}`);
  const cached=await cache?.match(cacheKey);if(cached)return json({...await cached.json(),query});
  try{
    const result=await queryJev(query,env,options);
    const payload={query,ids:result.facts.map(fact=>fact.id),mode:result.mode??'jev',model:result.model};
    if(cache){const saved=new Response(JSON.stringify(payload),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=86400'}});const storing=cache.put(cacheKey,saved);if(ctx.waitUntil)ctx.waitUntil(storing);else await storing;}
    return json(payload);
  }catch{
    return json({query,ids:localSearch(query).map(fact=>fact.id),mode:'index'});
  }
}
