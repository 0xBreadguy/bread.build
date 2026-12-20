import test from 'node:test';
import assert from 'node:assert/strict';
import {FACTS,FACT_BY_ID} from '../site/explore/data.mjs';
import {exactTopic,categoryLabel,topicFacts,localSearch,jevQuestions,selectJevFacts,normalizeQuery} from '../site/explore/search.mjs';
import worker from '../site/_worker.js';
import {renderStaticPortfolio} from './render-static-portfolio.mjs';
import {projectLinkMark} from '../site/explore/project-links.mjs';
import {destinationMark,indicatorMarkup,appendIndicator} from '../site/explore/link-indicator.mjs';

const request=query=>new Request('https://bread.test/api/portfolio',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://bread.test'},body:JSON.stringify({query})});
const service=async id=>import(`../site/explore/service.mjs?case=${id}`);
const answers=overrides=>({...Object.fromEntries(FACTS.map(fact=>[fact.id,{noul:.01}])),...overrides});

test('EVM Charge exposes its draft and source in the catalog',()=>{
  const fact=FACT_BY_ID.get('evm-charge');
  const source=fact.links.find(link=>link.label==='Source code');
  assert.equal(source.url,'https://github.com/tempoxyz/mpp-specs/blob/main/specs/methods/evm/draft-evm-charge-00.md');
  assert.match(projectLinkMark(fact,source).label,/GitHub/);
  const html=renderStaticPortfolio();
  assert.ok(html.includes(source.url));
  assert.match(html,/Read the draft<svg class="explore-link-globe"/);
});

test('outbound indicators match the destination in both portfolio views',()=>{
  for(const [url,platform] of [['https://x.com/bread_','x'],['https://twitter.com/bread_','x'],['https://github.com/example','github'],['https://www.linkedin.com/in/example','linkedin'],['https://t.me/example','telegram']]){
    assert.equal(destinationMark(url).platform,platform);
    assert.match(indicatorMarkup(url),new RegExp(`data-platform="${platform}"`));
  }
  assert.equal(destinationMark('https://github.com.example.org'),null);
  assert.match(indicatorMarkup('https://example.org'),/circle/);
  assert.match(renderStaticPortfolio(),/Read the post<svg[^>]*data-platform="x"/);
});

test('every catalog destination renders once with its matching mark, or intentionally no indicator',()=>{
  const html=renderStaticPortfolio();
  const escape=value=>value.replace(/&/g,'&amp;').replace(/"/g,'&quot;');
  for(const fact of FACTS){
    const entry=html.split(`id="${fact.id}">`)[1]?.split('</li>')[0];assert.ok(entry,fact.id);
    if(!fact.links.length){assert.doesNotMatch(entry,/<a\b|explore-link-globe|data-platform=/,fact.id);continue;}
    for(const link of fact.links){
      const anchors=[...entry.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].filter(([,href])=>href===escape(link.url));
      assert.equal(anchors.length,1,`${fact.id}: ${link.url}`);
      const [anchor,,contents]=anchors[0];
      if(fact.category==='contact')assert.doesNotMatch(contents,/<svg|explore-link-arrow/);
      else if(link.url.startsWith('/'))assert.match(contents,/explore-link-arrow/);
      else if(new URL(link.url).hostname==='x.com')assert.match(anchor,/data-platform="x"/);
      else if(new URL(link.url).hostname==='github.com')assert.match(anchor,/data-platform="github"/);
      else{assert.match(contents,/explore-link-globe/);assert.doesNotMatch(contents,/data-platform=/);}
      if(projectLinkMark(fact,link))assert.ok(anchor.includes(`aria-label="${escape(link.label)} on `),fact.id);
    }
  }
});

test('DOM and script-free indicators agree, and non-web actions never acquire a globe',()=>{
  const node=tag=>({tag,attributes:{},children:[],setAttribute(key,value){this.attributes[key]=value;},append(child){this.children.push(child);}});
  const doc={createElement:node,createElementNS:(_,tag)=>node(tag)};
  const serialize=el=>`<${el.tag} ${Object.entries(el.attributes).map(([key,value])=>`${key}="${value}"`).join(' ')}>${el.textContent??el.children.map(serialize).join('')}</${el.tag}>`;
  for(const url of [...FACTS.flatMap(f=>f.links.map(link=>link.url)),'https://www.linkedin.com/in/example','https://twitter.com/bread_']){
    const link=node('a');appendIndicator(doc,link,url);
    assert.equal(link.children.map(serialize).join(''),indicatorMarkup(url),url);
    for(const el of link.children){
      assert.equal(el.attributes['aria-hidden'],'true');
      if(el.tag==='svg'){assert.equal(el.attributes.width,'18');assert.equal(el.attributes.height,'18');assert.equal(el.attributes.focusable,'false');}
    }
  }
  for(const url of ['mailto:hello@bread.build','tel:+12345','#entries','javascript:void(0)','ftp://github.com/example']){
    assert.equal(destinationMark(url),null);assert.equal(indicatorMarkup(url),'');
  }
  for(const url of ['https://x.com.example.org','https://github.com@other.example/','https://linkedin.com.example.org'])assert.equal(destinationMark(url),null);
});

test('catalog records have unique IDs, required copy and valid navigation destinations',()=>{
  assert.equal(FACT_BY_ID.size,FACTS.length);
  for(const record of FACTS){
    assert.ok(record.title&&record.detail&&record.category);
    for(const link of record.links){
      const url=new URL(link.url,'https://bread.test');
      const external=link.url.startsWith('https://')&&url.protocol==='https:'&&url.hostname;
      const internal=(link.url.startsWith('/explore/?q=')&&url.origin==='https://bread.test'&&url.searchParams.get('q'))||['/llms.txt','/browse/','/catalog.json'].includes(link.url);
      assert.ok(external||internal||/^mailto:[^?@\s]+@[^?@\s]+$/.test(link.url));
    }
  }
  for(const record of FACTS)for(const link of record.links)if(link.inlineText)assert.ok(record.detail.includes(link.inlineText),'inline links must use an existing phrase');
});

test('public contact channels are searchable together or individually without a model call',async()=>{
  const expected={
    'contact-email':['hello@bread.build','mailto:hello@bread.build'],
    'contact-x':['@bread_','https://x.com/bread_'],
    'contact-github':['0xBreadguy','https://github.com/0xBreadguy'],
    'contact-telegram':['@Oxbreadguy','https://t.me/Oxbreadguy'],
  };
  assert.deepEqual(topicFacts('contact').map(record=>record.id),Object.keys(expected));
  for(const [id,[detail,url]] of Object.entries(expected)){
    const record=FACT_BY_ID.get(id);assert.equal(record.detail,detail);assert.equal(record.links[0].url,url);assert.equal(record.links[0].label,detail);
    assert.deepEqual(topicFacts(id).map(record=>record.id),[id]);assert.equal(categoryLabel(id),record.title);
  }
  const {handlePortfolioQuery}=await service('contact');let calls=0;
  for(const [query,ids] of [['Contact',Object.keys(expected)],['Where can I find you?',Object.keys(expected)],['Email',['contact-email']],['Twitter',['contact-x']],['GitHub',['github-activity','contact-github']],['Telegram',['contact-telegram']]]){
    assert.deepEqual(localSearch(query).map(record=>record.id),ids);
    const answer=await (await handlePortfolioQuery(request(query),{PORTFOLIO_MODEL_ENABLED:'true',TYPESAFE_API_KEY:'test'}, {},{fetcher(){calls++;throw Error('unexpected lookup');}})).json();
    assert.equal(answer.mode,'topic');assert.deepEqual(answer.ids,ids);
  }
  assert.equal(calls,0);
  assert.ok(localSearch('send a message on telegram').some(record=>record.id==='contact-telegram'));
});

test('topic navigation works locally and broad keyword searches retain relevant records',()=>{
  assert.equal(exactTopic('  WORK history  '),'career');assert.equal(exactTopic('résumé'),'career');
  assert.equal(exactTopic('What have you written about payments?'),null);
  assert.equal(exactTopic('constructor'),null);assert.equal(exactTopic('__proto__'),null);
  assert.ok(localSearch('Epic healthcare integrations').some(record=>record.id==='technical-and-human'));
  assert.deepEqual(localSearch('a favorite restaurant'),[]);
  assert.equal(normalizeQuery('a\n\tb'),'a b');assert.equal(normalizeQuery('x'.repeat(400)).length,320);
});

test('JEV receives a separate relevance judgment for each approved record',()=>{
  const questions=jevQuestions();assert.equal(Object.keys(questions).length,FACTS.length);
  FACTS.forEach(record=>{assert.equal(questions[record.id].type,'noul');assert.equal(questions[record.id].instructions.record.title,record.title);assert.equal(questions[record.id].instructions.record.detail,record.detail);if(record.role)assert.equal(questions[record.id].instructions.record.role,record.role);});
  assert.deepEqual(selectJevFacts({'x402':{noul:.98},'evm-charge':{noul:.9},'made-up':{noul:1},'technical-and-human':{noul:.2},'mega-domains':{noul:NaN}}).map(r=>r.id),['x402','evm-charge']);
});

test('topic requests bypass the model and unsupported requests are rejected',async()=>{
  const {handlePortfolioQuery}=await service('guards');
  let calls=0;const response=await handlePortfolioQuery(request('Projects'),{PORTFOLIO_MODEL_ENABLED:'true',TYPESAFE_API_KEY:'test'}, {},{fetcher(){calls++;throw Error('should not call');}});
  assert.equal((await response.json()).mode,'topic');assert.equal(calls,0);
  assert.equal((await handlePortfolioQuery(request(''))).status,400);
  assert.equal((await handlePortfolioQuery(request('x'.repeat(321)))).status,400);
  assert.equal((await handlePortfolioQuery(new Request('https://bread.test/api/portfolio',{method:'POST',headers:{'Content-Type':'application/json'},body:'null'}))).status,400);
  assert.equal((await handlePortfolioQuery(new Request('https://bread.test/api/portfolio'))).status,405);
  const foreign=new Request('https://bread.test/api/portfolio',{method:'POST',headers:{Origin:'https://other.test','Content-Type':'application/json'},body:'{"query":"Projects"}'});
  assert.equal((await handlePortfolioQuery(foreign)).status,403);
});

test('the primary key is used first and exhausted credit switches to the backup',async()=>{
  const {queryJev}=await service('depletion');const keys=[];
  const fetcher=async(_,options)=>{keys.push(options.headers.Authorization);return keys.length===1?Response.json({error:'insufficient credits'},{status:402}):Response.json({model:'jev-test',answers:answers({x402:{noul:.99}})});};
  const env={PORTFOLIO_MODEL_ENABLED:'true',TYPESAFE_API_KEY:'primary',TYPESAFE_API_KEY_FALLBACK:'backup'};
  const answer=await queryJev('payment writing',env,{fetcher});
  assert.deepEqual(keys,['Bearer primary','Bearer backup']);assert.equal(answer.facts[0].id,'x402');
  await queryJev('other writing',env,{fetcher});assert.equal(keys.at(-1),'Bearer backup');
});

test('rate limits and network errors do not spend the backup credential',async()=>{
  const {queryJev}=await service('rate');
  for(const fail of [()=>Response.json({error:'rate limited'},{status:429}),()=>{throw Error('network unavailable');}]){
    const keys=[];
    await assert.rejects(queryJev('something',{PORTFOLIO_MODEL_ENABLED:'true',TYPESAFE_API_KEY:'primary',TYPESAFE_API_KEY_FALLBACK:'backup'},{fetcher:async(_,options)=>{keys.push(options.headers.Authorization);return fail();}}));
    assert.deepEqual(keys,['Bearer primary']);
  }
});

test('the API returns only approved record IDs and caches successful model judgments',async()=>{
  const {handlePortfolioQuery}=await service('cache');const saved=new Map();let calls=0;
  const cache={match:async key=>saved.get(key.url)?.clone(),put:async(key,value)=>saved.set(key.url,value.clone())};
  const options={cache,fetcher:async(_,options)=>{calls++;const body=JSON.parse(options.body);assert.equal(body.state.records,undefined);assert.equal(body.questions['technical-and-human'].instructions.record.title,'Social, technical work');return Response.json({model:'jev-test',answers:answers({'technical-and-human':{noul:.99},'invented-record':{noul:1}})});}};
  const env={PORTFOLIO_MODEL_ENABLED:'true',TYPESAFE_API_KEY:'primary'};
  const first=await (await handlePortfolioQuery(request('Show me healthcare work'),env,{},options)).json();
  assert.deepEqual(first.ids,['technical-and-human']);assert.equal(first.mode,'jev');
  const second=await (await handlePortfolioQuery(request('Show me healthcare work'),env,{},options)).json();
  assert.deepEqual(second.ids,first.ids);assert.equal(calls,1);
});

test('model failures return an honest local index result without provider details',async()=>{
  const {handlePortfolioQuery}=await service('fallback');let called=false;
  const response=await handlePortfolioQuery(request('hospital system interoperability work'),{PORTFOLIO_MODEL_ENABLED:'true',TYPESAFE_API_KEY:'primary'}, {},{fetcher:async()=>{called=true;throw Error('private provider detail');}});
  assert.equal(called,true,'the test must reach the provider failure');
  const answer=await response.json();assert.equal(answer.mode,'index');assert.ok(answer.ids.includes('technical-and-human'));
  assert.ok(!JSON.stringify(answer).includes('provider'));
});

test('the Pages worker forwards ordinary assets and owns only the search API',async()=>{
  const response=await worker.fetch(new Request('https://bread.test/explore/'),{ASSETS:{fetch:()=>new Response('static')}});
  assert.equal(await response.text(),'static');
  const api=await worker.fetch(request('Projects'),{ASSETS:{fetch(){assert.fail('API requests must not reach static assets');}}});
  assert.equal(api.status,200);assert.deepEqual((await api.json()).ids,topicFacts('projects').map(fact=>fact.id));
});

test('media aliases and exact titles retrieve approved records without inference',async()=>{
  const {handlePortfolioQuery}=await service('media');let calls=0;
  for(const query of ['Media','media appearances','Podcast','Interviews']){
    const result=await (await handlePortfolioQuery(request(query),{PORTFOLIO_MODEL_ENABLED:'true',TYPESAFE_API_KEY:'test'},{},{fetcher(){calls++;throw Error('Unexpected model call');}})).json();
    assert.equal(result.mode,'topic');assert.deepEqual(result.ids,['modern-market','empire']);
  }
  assert.equal(calls,0);
  assert.equal(exactTopic('How Many Polymarkets?'),'polymarkets');
  assert.deepEqual(localSearch('Empire / Blockworks').map(f=>f.id),['empire']);
  assert.match(FACT_BY_ID.get('empire').detail,/I was a guest.*Empire podcast/);
});

test('incomplete successful provider responses use the fallback and are not cached',async()=>{
  const {handlePortfolioQuery}=await service('incomplete');let cached=false,calls=0;
  const result=await (await handlePortfolioQuery(request('hospital system interoperability work'),{PORTFOLIO_MODEL_ENABLED:'true',TYPESAFE_API_KEY:'primary'},{},{
    cache:{match:async()=>null,put:async()=>{cached=true;}},fetcher:async()=>{calls++;return Response.json({answers:{}});},
  })).json();
  assert.equal(calls,1,'must receive an incomplete provider reply, not fail before calling it');assert.equal(result.mode,'index');assert.ok(result.ids.includes('technical-and-human'));assert.equal(cached,false);
});

test('flagship builds, how-this-site-works, and self-hosted media queries resolve cleanly',async()=>{
  const {pickProjectPrimaryLink}=await import('../site/explore/project-showcase.mjs');
  for(const [query,id] of [['Velvet','velvet'],['Dolly','dolly'],['Kiln','kiln'],['Loupe','loupe'],['Onefold','onefold'],['Mood','mood'],['Xbox Code Mode','xbox-codemode'],['How this site works','how-this-site-works']]){
    assert.equal(exactTopic(query),id,query);
  }
  assert.equal(exactTopic('The work'),'projects');
  assert.ok(localSearch('self-hosted media server').some(f=>f.id==='velvet'));
  assert.equal(pickProjectPrimaryLink(FACT_BY_ID.get('dolly')).url,'https://github.com/0xBreadguy/dolly');
  assert.equal(pickProjectPrimaryLink(FACT_BY_ID.get('velvet')).url,'https://getvelvet.tv');
});
