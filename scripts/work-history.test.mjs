import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {FACT_BY_ID} from '../site/explore/data.mjs';
import {topicFacts,exactTopic,localSearch} from '../site/explore/search.mjs';
import {planQuery} from '../site/explore/query-plan.mjs';
import {ORGANIZATION_MARKS,decorateWorkHistory} from '../site/explore/work-history.mjs';

test('work history preserves career chronology and distinguishes consulting, employment and independent work',async()=>{
  const career=topicFacts('career');
  assert.deepEqual(career.map(({id,date})=>[id,date]),[
    ['megaeth-career','Nov 2024–present'],['builder-career','Mar 2021–present'],
    ['helseplattformen-career','Sep 2019–Nov 2023'],['uic-career','Feb 2019–Sep 2019'],
    ['ardent-career','Jan 2017–Feb 2019'],['jefferson-career','Nov 2015–Dec 2016'],['mercy-career','May 2011–Nov 2015'],
  ]);
  assert.match(FACT_BY_ID.get('mercy-career').detail,/Associate.*Senior/);
  for(const id of ['helseplattformen','uic','ardent','jefferson'])assert.equal(FACT_BY_ID.get(id+'-career').role,'Epic Integration Consultant');
  assert.equal(FACT_BY_ID.get('builder-career').organization,undefined);
  assert.equal(Object.hasOwn(ORGANIZATION_MARKS,'epic'),false);assert.equal(Object.hasOwn(ORGANIZATION_MARKS,'ethereum'),false);
  assert.ok(topicFacts('about').some(f=>f.id==='technical-and-human'));
  assert.ok(planQuery('healthcare experience').ids.includes('technical-and-human'));
  assert.ok(localSearch('Mercy').some(f=>f.id==='mercy-career'));
  assert.equal(exactTopic('Helseplattformen'),'helseplattformen-career');
  for(const fact of career.filter(f=>f.organization)){
    const mark=ORGANIZATION_MARKS[fact.organization];assert.ok(mark);
    const bytes=await readFile(new URL('../site/assets/organizations/'+mark.file,import.meta.url));
    if(mark.vector){assert.match(bytes.toString(),/<svg\b/);assert.doesNotMatch(bytes.toString(),/<script\b|<foreignObject\b|\bonload=/i);}
    else{assert.deepEqual([...bytes.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.equal(bytes.toString('ascii',12,16),'IHDR');assert.ok(bytes.readUInt32BE(16)>0&&bytes.readUInt32BE(20)>0);}
  }
});

test('organization marks are decorative and stable, with role and date kept as readable text',()=>{
  const element=tag=>({tag,children:[],attributes:{},classes:[],classList:{add(...values){this.owner.classes.push(...values);}},append(...children){this.children.push(...children);},prepend(...children){this.children.unshift(...children);},setAttribute(k,v){this.attributes[k]=v;}});
  const create=tag=>{const el=element(tag);el.classList.owner=el;return el;},doc={createElement:create};
  for(const id of ['megaeth-career','uic-career','builder-career']){
    const item=create('li'),heading=create('h3'),body=create('div'),fact=FACT_BY_ID.get(id);
    decorateWorkHistory({doc,item,heading,body,fact});
    assert.equal(heading.children[0].attributes['aria-hidden'],'true');
    assert.equal(body.children[0].children[0].textContent,fact.role);assert.equal(body.children[0].children[1].textContent,fact.date);
    assert.ok(item.classes.includes('explore-entry-career'));
    if(id==='uic-career'){const image=heading.children[0].children[0];assert.equal(image.alt,'');assert.equal(image.width,22);assert.match(image.src,/uic\.png$/);}
    if(id==='builder-career')assert.equal(heading.children[0].children.length,0);
  }
  const item=create('li'),heading=create('h3'),body=create('div');decorateWorkHistory({doc,item,heading,body,fact:FACT_BY_ID.get('x402')});assert.equal(heading.children.length,0);assert.equal(body.children.length,0);
});
