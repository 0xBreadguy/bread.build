import test from 'node:test';
import assert from 'node:assert/strict';
import {SearchFeedback,SearchSuggestions,selectTopic} from '../site/explore/controls.mjs';

class Element extends EventTarget{
  constructor(){super();this.dataset={};this.attributes=new Map();this.children=[];}
  setAttribute(name,value){this.attributes.set(name,value);}
  getAttribute(name){return this.attributes.get(name)??null;}
  removeAttribute(name){this.attributes.delete(name);}
  append(child){child.parent=this;this.children.push(child);}
  remove(){this.parent.children=this.parent.children.filter(child=>child!==this);this.parent=null;}
}
function fixture(){
  let now=0,id=0;const timers=new Map();
  const schedule=(fn,ms,interval=false)=>{const key=++id;timers.set(key,{fn,at:now+ms,interval:interval?ms:0});return key;};
  const clear=key=>timers.delete(key);
  const win=Object.assign(new EventTarget(),{
    setTimeout:(fn,ms)=>schedule(fn,ms),clearTimeout:clear,
    setInterval:(fn,ms)=>schedule(fn,ms,true),clearInterval:clear,
  });
  const advance=ms=>{
    const end=now+ms;
    while(true){
      const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>end)break;
      const [key,timer]=next;now=timer.at;
      if(timer.interval)timer.at+=timer.interval;else timers.delete(key);
      timer.fn();
    }
    now=end;
  };
  const doc=Object.assign(new EventTarget(),{hidden:false,createElement:()=>new Element()});
  const reduced=Object.assign(new EventTarget(),{matches:false}),button=new Element(),status={textContent:''};button.setAttribute('aria-label','Explore');
  const feedback=new SearchFeedback({win,doc,button,status,reduced});
  return {win,doc,reduced,button,status,feedback,timers,advance};
}

test('instant queries do not flash loading, and replacement requests reject stale feedback',()=>{
  const {feedback,button,status,timers,advance}=fixture();
  feedback.start();advance(239);assert.equal(button.dataset.loading,undefined);
  feedback.finish();advance(1000);assert.equal(button.dataset.loading,undefined);assert.equal(timers.size,0);
  feedback.start();const stale=[...timers.values()][0].fn;
  feedback.finish();feedback.start();stale();assert.equal(button.dataset.loading,undefined);
  advance(240);assert.equal(button.dataset.loading,'true');assert.equal(status.textContent,'Finding a few things…');
  assert.equal(button.getAttribute('aria-busy'),'true');assert.equal(button.getAttribute('aria-label'),'Finding work and ideas');
  const first=feedback.glyph.textContent;advance(300);assert.notEqual(feedback.glyph.textContent,first);
  feedback.finish();assert.equal(button.getAttribute('aria-label'),'Explore');assert.equal(button.getAttribute('aria-busy'),null);assert.equal(timers.size,0);
});

test('loading glyphs rest under reduced motion or a hidden page, and destroy clears every timer',()=>{
  const {feedback,doc,reduced,button,timers,advance}=fixture();
  reduced.matches=true;feedback.start();advance(240);const still=feedback.glyph.textContent;
  advance(1000);assert.equal(feedback.glyph.textContent,still);assert.equal(timers.size,0);
  reduced.matches=false;reduced.dispatchEvent(new Event('change'));assert.equal(timers.size,1);
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(timers.size,0);
  doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));advance(300);assert.notEqual(feedback.glyph.textContent,still);
  feedback.destroy();assert.equal(timers.size,0);assert.equal(button.children.length,0);
  doc.dispatchEvent(new Event('visibilitychange'));advance(1000);assert.equal(timers.size,0);
});

test('topic selection follows aliases and clears the previous selection for freeform input',()=>{
  const buttons=['Projects','Work history','Writing','What are you working on?'].map(query=>Object.assign(new Element(),{dataset:{query}}));
  const selected=()=>buttons.map(button=>button.getAttribute('aria-pressed'));
  selectTopic(buttons,'projects');assert.deepEqual(selected(),['true','false','false','false']);
  selectTopic(buttons,'Current focus');assert.deepEqual(selected(),['false','false','false','true']);
  selectTopic(buttons,'Tell me about ecosystem tooling');assert.deepEqual(selected(),['false','false','false','false']);
  selectTopic(buttons,'');assert.deepEqual(selected(),['false','false','false','false']);
});

function suggestionFixture(){
  const context=fixture();context.feedback.destroy();
  const input=Object.assign(new Element(),{value:'',placeholder:''});
  const suggestions=new SearchSuggestions({...context,input,title:'What would you like to know about me?',suggestions:['Projects','Work history']});
  return {...context,input,suggestions};
}

test('opening hints hold, delete and write the next search without becoming a query',()=>{
  const {input,suggestions,advance}=suggestionFixture();
  suggestions.setActive(true);assert.equal(input.placeholder,'Projects');
  advance(2200);assert.equal(input.placeholder,'Project');
  advance(245);assert.equal(input.placeholder,'');
  advance(350);assert.equal(input.placeholder,'W');
  advance(770);assert.equal(input.placeholder,'Work history');assert.equal(input.value,'');
  advance(2200+385+350+490);assert.equal(input.placeholder,'Projects');
  suggestions.destroy();
});

test('compact hints keep the title through typing, clearing and stale timer callbacks',()=>{
  const {input,suggestions,timers,advance}=suggestionFixture();
  suggestions.setActive(true);const stale=[...timers.values()][0].fn;
  suggestions.setCompact(true);stale();advance(10000);
  assert.equal(input.placeholder,'What would you like to know about me?');assert.equal(timers.size,0);
  input.value='my question';input.dispatchEvent(new Event('input'));assert.equal(input.value,'my question');
  input.value='';input.dispatchEvent(new Event('input'));advance(10000);
  assert.equal(input.placeholder,'What would you like to know about me?');assert.equal(timers.size,0);
  suggestions.setCompact(false);assert.equal(input.placeholder,'Projects');assert.equal(timers.size,1);
  suggestions.destroy();
});

test('typing, hidden pages, reduced motion and leaving stop suggestion timers',()=>{
  const {doc,input,reduced,suggestions,timers,advance}=suggestionFixture();
  suggestions.setActive(true);input.value='personal query';input.dispatchEvent(new Event('input'));
  advance(10000);assert.equal(input.value,'personal query');assert.equal(timers.size,0);
  input.value='';input.dispatchEvent(new Event('input'));assert.equal(timers.size,1);
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(timers.size,0);
  doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(timers.size,1);
  reduced.matches=true;reduced.dispatchEvent(new Event('change'));advance(10000);
  assert.equal(input.placeholder,'Projects');assert.equal(timers.size,0);
  reduced.matches=false;reduced.dispatchEvent(new Event('change'));assert.equal(timers.size,1);
  suggestions.setActive(false);assert.equal(timers.size,0);assert.equal(input.placeholder,'');
  suggestions.setActive(true);suggestions.destroy();assert.equal(timers.size,0);
  input.dispatchEvent(new Event('input'));doc.dispatchEvent(new Event('visibilitychange'));assert.equal(timers.size,0);
});
