import {exactTopic} from './search.mjs';

const WAIT_BEFORE_FEEDBACK=240,GLYPH_INTERVAL=300;
const GLYPHS=['.',':','+','*','+',':'];
const SEARCH_HINTS=['Contact info','Who are you?','Why are you called Bread?','Hobbies','How this site works'];

// The catalog's icon-only loading treatment, kept in ordinary DOM so it shares
// the site's CSP/fallback path and needs no second GPU field for one character.
export class SearchFeedback{
  constructor({win,doc,button,status,reduced}){
    Object.assign(this,{win,doc,button,status,reduced});
    this.originalLabel=button.getAttribute('aria-label');this.serial=0;this.delay=0;this.ticker=0;
    this.glyph=doc.createElement('span');this.glyph.className='explore-search-glyph';this.glyph.setAttribute('aria-hidden','true');button.append(this.glyph);
    this.lifecycle=new AbortController();
    doc.addEventListener('visibilitychange',()=>this.reconcile(),{signal:this.lifecycle.signal});
    reduced.addEventListener('change',()=>this.reconcile(),{signal:this.lifecycle.signal});
  }
  start(){
    this.finish();const serial=this.serial;this.pending=true;
    this.button.setAttribute('aria-busy','true');
    this.delay=this.win.setTimeout(()=>{
      this.delay=0;if(!this.pending||serial!==this.serial)return;
      this.button.dataset.loading='true';this.button.setAttribute('aria-label','Finding work and ideas');
      this.status.textContent='Finding a few things…';this.reconcile();
    },WAIT_BEFORE_FEEDBACK);
  }
  reconcile(){
    this.win.clearInterval(this.ticker);this.ticker=0;
    if(!this.pending||this.button.dataset.loading!=='true')return;
    let index=1;const serial=this.serial;this.glyph.textContent=GLYPHS[index];
    if(this.reduced.matches||this.doc.hidden)return;
    this.ticker=this.win.setInterval(()=>{if(!this.pending||serial!==this.serial)return;index=(index+1)%GLYPHS.length;this.glyph.textContent=GLYPHS[index];},GLYPH_INTERVAL);
  }
  finish(){
    this.serial++;this.pending=false;
    this.win.clearTimeout(this.delay);this.win.clearInterval(this.ticker);this.delay=this.ticker=0;
    delete this.button.dataset.loading;this.button.removeAttribute('aria-busy');
    if(this.originalLabel!==null)this.button.setAttribute('aria-label',this.originalLabel);
    this.status.textContent='';
  }
  destroy(){this.finish();this.lifecycle.abort();this.glyph.remove();}
}

export function selectTopic(buttons,query){
  const topic=exactTopic(query);
  for(const button of buttons)button.setAttribute('aria-pressed',String(!!topic&&exactTopic(button.dataset.query)===topic));
}

// Suggestions are hints, never input values. Keep one cancellable timeout so
// compact mode, real typing and navigation can stop the loop immediately.
export class SearchSuggestions{
  constructor({win,doc,input,reduced,title,suggestions}){
    Object.assign(this,{win,doc,input,reduced,title,suggestions});
    this.active=false;this.compact=false;this.timer=0;this.serial=0;
    this.lifecycle=new AbortController();
    input.addEventListener('input',()=>this.sync(),{signal:this.lifecycle.signal});
    doc.addEventListener('visibilitychange',()=>this.sync(),{signal:this.lifecycle.signal});
    reduced.addEventListener('change',()=>this.sync(),{signal:this.lifecycle.signal});
  }
  setActive(active){this.active=active;this.sync();}
  setCompact(compact){this.compact=compact;this.sync();}
  sync(){
    this.win.clearTimeout(this.timer);this.timer=0;const serial=++this.serial;
    if(this.compact){this.input.placeholder=this.title;return;}
    if(!this.active||this.input.value){this.input.placeholder='';return;}
    this.input.placeholder=this.suggestions[0];
    if(this.reduced.matches||this.doc.hidden)return;
    let index=0,length=this.suggestions[0].length,deleting=true,cycled=false;
    const schedule=delay=>{this.timer=this.win.setTimeout(tick,delay);};
    const tick=()=>{
      this.timer=0;if(serial!==this.serial)return;
      const text=this.suggestions[index];
      length+=deleting?-1:1;this.input.placeholder=text.slice(0,length);
      if(deleting&&length===0){index=(index+1)%this.suggestions.length;if(index===0)cycled=true;deleting=false;schedule(350);}
      else if(!deleting&&length===text.length){if(cycled)return;deleting=true;schedule(2200);}
      else schedule(deleting?35:70);
    };
    schedule(2200);
  }
  destroy(){this.setActive(false);this.lifecycle.abort();}
}

export function startExploreControls({win=window,doc=document,screen,reduced}){
  const feedback=new SearchFeedback({win,doc,button:screen.querySelector('.explore-input-wrap button'),status:screen.querySelector('.explore-status'),reduced});
  const buttons=[...screen.querySelectorAll('.explore-topics [data-query]')];selectTopic(buttons,'');
  const suggestions=new SearchSuggestions({win,doc,input:screen.querySelector('input'),reduced,title:screen.querySelector('#explore-title').textContent,suggestions:SEARCH_HINTS});
  return {
    setActive(active){suggestions.setActive(active);},
    setCompact(compact){suggestions.setCompact(compact);},
    sync(){suggestions.sync();},
    start(query){selectTopic(buttons,query);feedback.start();},
    finish(){feedback.finish();},
    reset(){feedback.finish();selectTopic(buttons,'');},
    destroy(){feedback.destroy();suggestions.destroy();},
  };
}
