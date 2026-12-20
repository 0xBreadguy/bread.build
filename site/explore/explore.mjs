import {FACT_BY_ID} from './data.mjs';
import {categoryLabel,normalizeQuery,exactTopic,topicFacts,localSearch} from './search.mjs';
import {GlyphPile} from './glyph-pile.mjs';
import {commitStyle,finishMotion,revealEntry} from './motion.mjs';
import {startBreadCrumbs} from './bread-crumbs.mjs';
import {startExploreControls} from './controls.mjs';
import {appendProjectPreview,stopPreviews} from './project-preview.mjs';
import {renderProjectShelf,pickProjectPrimaryLink} from './project-showcase.mjs';
import {BreadCameo,isBreadQuery} from './bread-cameo.mjs';
import {appendPostMetrics} from './post-metrics.mjs';
import {appendGithubActivity} from './github-activity.mjs';
import {decorateWorkHistory} from './work-history.mjs';
import {decorateContact} from './contact-marks.mjs';
import {projectLinkMark,createProjectLink} from './project-links.mjs';
import {appendIndicator} from './link-indicator.mjs';

export function startPortfolioExplorer({win=window,doc=document,controller,idle}={}){
  const landingLinks=[...doc.querySelectorAll('.landing-links a')],link=landingLinks[0],ground=doc.querySelector('.ascii-ground');
  if(!link||!ground||!controller)return {destroy(){}};
  const abort=new AbortController(),signal=abort.signal,reduced=win.matchMedia('(prefers-reduced-motion: reduce)');
  const screen=doc.createElement('section');screen.className='explore-screen';screen.hidden=true;
  screen.innerHTML=`<main class="explore-content" id="explore-main" aria-labelledby="explore-title">
    <div class="explore-header-sticky">
      <h1 class="explore-prompt" id="explore-title">What would you like to know about me?</h1>
      <form class="explore-form" role="search"><label class="visually-hidden" for="explore-query">Search my work and ideas</label>
        <div class="explore-input-wrap"><button type="submit" aria-label="Search"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg></button><input id="explore-query" name="q" type="search" maxlength="320" autocomplete="off" enterkeyhint="search"></div>
      </form>
      <nav class="explore-topics" aria-label="Suggested searches"><button type="button" data-query="Projects">Projects</button><button type="button" data-query="Work history">Work history</button><button type="button" data-query="Writing">Writing</button><button type="button" data-query="What are you working on?">What are you working on?</button></nav>
      <p class="explore-status" role="status" aria-live="polite"></p>
    </div>
    <section class="explore-results" aria-labelledby="explore-results-title" hidden><div class="explore-results-heading"><h2 id="explore-results-title">Search results</h2><span class="explore-count"></span></div><ul class="explore-list" role="list"></ul><p class="explore-empty" hidden>I couldn’t find a match here. Try another topic.</p></section>
  </main>`;
  doc.body.append(screen);
  const content=screen.querySelector('.explore-content'),input=screen.querySelector('input'),form=screen.querySelector('form');
  const results=screen.querySelector('.explore-results'),list=screen.querySelector('.explore-list'),status=screen.querySelector('.explore-status');
  const intro=doc.querySelector('.intro'),footer=doc.querySelector('.landing-shell footer'),topbar=doc.querySelector('.studio-topbar');
  const pile=new GlyphPile({win,doc,controller});
  const cameo=new BreadCameo({win,doc,pile,controller});
  const crumbs=startBreadCrumbs({win,doc,pile,ground,reduced,onCollapse:()=>enter()});
  const controls=startExploreControls({win,doc,screen,reduced});
  let opened=false,navigation=0,requestId=0,request=null,destroyed=false,viewportHeight=win.innerHeight,hasAssembled=false,keyboardHistory=false,lastTrigger=link,shelfAbort=null;
  const setContentHidden=hidden=>{for(const element of [intro,footer])if(element){element.inert=hidden;element.setAttribute('aria-hidden',String(hidden));}};
  const route=query=>{const url=new URL(win.location.href);url.pathname='/explore/';url.hash='';url.searchParams.delete('tune');url.searchParams.delete('shelf');query?url.searchParams.set('q',query):url.searchParams.delete('q');return url;};
  const updateRoute=query=>{const url=route(query);if(url.href!==win.location.href)win.history.pushState({explore:true},'',url);};
  const isExplore=()=>/^\/explore\/?$/.test(win.location.pathname);
  const setCompact=compact=>{
    if(compact)screen.dataset.compact='true';else delete screen.dataset.compact;
    controls.setCompact(compact);
  };
  const fitResults=()=>{
    if(results.hidden)return;
    const reserve=Math.max(pile.readingBand,cameo.reserve)+48;
    screen.style.setProperty('--pile-reserve',`${reserve}px`);
  };
  function cancelQuery(){requestId++;request?.abort();request=null;cameo.cancel();controls.finish();results.setAttribute('aria-busy','false');}
  async function enter({animate=true,history=true,focus=true,initialQuery=''}={}){
    if(opened){if(initialQuery)void submit(initialQuery,{history});return;}
    opened=true;const serial=++navigation;
    if(history&&!initialQuery)updateRoute('');
    idle?.setPaused(true);setContentHidden(true);if(topbar)topbar.inert=true;
    const prepared=await crumbs.handoff();
    if(!opened||serial!==navigation||destroyed)return;
    if(animate&&!reduced.matches){
      if(!prepared)await pile.capture();
      if(!opened||serial!==navigation||destroyed)return;
      controller.getField()?.pause();doc.body.dataset.explore='entering';crumbs.clearMask();
      await pile.collapse(false);
    }else void pile.show();
    if(!opened||serial!==navigation||destroyed)return;
    controller.getField()?.pause();
    doc.body.dataset.explore='open';pile.grab.sync();crumbs.clearMask();screen.hidden=false;screen.inert=false;
    if(initialQuery)setCompact(true);
    commitStyle(screen);screen.dataset.visible='true';controls.setActive(true);
    if(topbar)topbar.inert=false;
    doc.title='Bread.Build — Work & ideas';
    if(initialQuery){
      void submit(initialQuery,{history});
      return;
    }
    await finishMotion(screen);
    if(!opened||serial!==navigation||destroyed)return;
    if(focus&&(win.matchMedia('(hover: hover) and (pointer: fine)').matches||!animate))input.focus({preventScroll:true});
  }
  async function leave({history=true,focus=false}={}){
    if(!opened)return;
    opened=false;const serial=++navigation;cancelQuery();controls.setActive(false);
    shelfAbort?.abort();shelfAbort=null;
    if(history){const url=new URL(win.location.href);url.pathname='/';url.searchParams.delete('q');url.searchParams.delete('shelf');win.history.pushState(null,'',url);}
    doc.body.dataset.explore='leaving';pile.grab.sync();screen.dataset.visible='false';screen.inert=true;stopPreviews(screen);
    await Promise.all([pile.returnLetters(reduced.matches,{duration:220}),finishMotion(screen)]);
    if(opened||serial!==navigation||destroyed)return;
    await pile.reconstruct(reduced.matches);
    if(opened||serial!==navigation||destroyed)return;
    screen.hidden=true;screen.inert=false;delete screen.dataset.hasResults;delete screen.dataset.keyboard;delete screen.dataset.queryState;delete screen.dataset.view;
    screen.scrollTop=0;
    setCompact(false);
    results.hidden=true;stopPreviews(list,{destroy:true});list.replaceChildren();input.value='';
    controls.reset();hasAssembled=false;
    delete doc.body.dataset.explore;delete doc.documentElement.dataset.exploreRoute;
    setContentHidden(false);if(topbar)topbar.inert=false;
    controller.getField()?.play();idle?.setPaused(false);
    void crumbs.reset();
    doc.title='Bread.Build — Hi, I’m Bread.';
    if(focus)(lastTrigger??link).focus({preventScroll:true});
  }
  const makeLink=(reference,label,indicator=true)=>{
    const a=doc.createElement('a');a.textContent=label;a.href=reference.url;
    if(indicator)appendIndicator(doc,a,reference.url);
    return a;
  };
  const renderStandardEntry=(fact,{immediate=false}={})=>{
    const item=doc.createElement('li'),headingRow=doc.createElement('div'),heading=doc.createElement('h3'),body=doc.createElement('div'),details=doc.createElement('p');
    const contact=fact.category==='contact',inline=contact?[]:fact.links.filter(reference=>reference.inlineText&&fact.detail.includes(reference.inlineText));
    const primary=contact?null:fact.category==='projects'?pickProjectPrimaryLink(fact,inline):fact.links.find(reference=>!inline.includes(reference)&&!projectLinkMark(fact,reference));
    const gather=!immediate&&!reduced.matches;
    item.className='explore-entry';if(gather)item.dataset.material='gathering';heading.className='explore-entry-title';heading.textContent=fact.title;
    if(fact.category==='projects')item.classList.add('explore-entry-project');
    heading.inert=gather;
    if(primary)heading.replaceChildren(makeLink(primary,fact.title));
    headingRow.className='explore-entry-heading';headingRow.append(heading);
    for(const reference of fact.links.filter(reference=>!contact&&reference!==primary&&!inline.includes(reference))){
      const mark=projectLinkMark(fact,reference);
      if(mark){headingRow.append(createProjectLink({doc,reference,mark,inert:gather}));continue;}
      const a=makeLink(reference,reference.label);a.className='explore-entry-secondary';a.setAttribute('aria-label',`${reference.label} — ${fact.title}`);a.inert=gather;headingRow.append(a);
    }
    body.className='explore-entry-body';body.inert=gather;item.append(headingRow,body);
    decorateWorkHistory({doc,item,heading,body,fact});
    decorateContact({doc,item,heading,fact});
    if(fact.date&&!fact.role&&!['now','personal'].includes(fact.category)){const date=doc.createElement('p');date.className='explore-entry-date';date.textContent=fact.date;body.append(date);}
    details.className='explore-entry-detail';
    if(contact&&fact.links.length)details.append(makeLink(fact.links[0],fact.links[0].label,false));
    else{
      let cursor=0;
      for(const reference of [...inline].sort((a,b)=>fact.detail.indexOf(a.inlineText)-fact.detail.indexOf(b.inlineText))){
        const index=fact.detail.indexOf(reference.inlineText,cursor);if(index<cursor)continue;
        details.append(doc.createTextNode(fact.detail.slice(cursor,index)),makeLink(reference,reference.inlineText));cursor=index+reference.inlineText.length;
      }
      details.append(doc.createTextNode(fact.detail.slice(cursor)));
    }
    if(!appendGithubActivity({doc,body,fact,signal}))body.append(details);
    appendPostMetrics({doc,body,fact});
    appendProjectPreview({doc,body,fact,signal});
    return item;
  };
  function renderFacts(facts,query){
    shelfAbort?.abort();shelfAbort=new AbortController();
    stopPreviews(list,{destroy:true});list.replaceChildren();const topic=exactTopic(query);
    screen.dataset.view=topic==='projects'?'projects':'list';
    screen.querySelector('#explore-results-title').textContent=topic&&topic!=='all'?categoryLabel(topic):topic==='all'?'All entries':query.length<=72?`For “${query}”`:'Search results';
    screen.querySelector('.explore-count').textContent=`${facts.length} ${facts.length===1?'entry':'entries'}`;
    screen.querySelector('.explore-empty').hidden=!!facts.length;
    if(topic==='projects'){
      renderProjectShelf({
        doc,win,list,facts,reduced,signal:shelfAbort.signal,renderStandardEntry,
        onLineageJump:(btn,targetHeading)=>void pile.sendRibbon(btn.getBoundingClientRect(),targetHeading,reduced.matches),
      });
    }else{
      for(const fact of facts)list.append(renderStandardEntry(fact));
    }
    screen.scrollTop=0;list.scrollTop=0;
  }
  async function submit(value,{history=true}={}){
    const query=normalizeQuery(value);if(!query){input.focus();return;}
    cancelQuery();const serial=requestId;request=new AbortController();input.value=query;stopPreviews(list);setCompact(true);
    cameo.setQuery(query);
    if(isBreadQuery(query)){
      void cameo.play(reduced.matches);
    }
    const repeat=hasAssembled;
    screen.dataset.repeat=String(repeat);
    controls.start(query);
    screen.dataset.queryState='finding';
    if(history)updateRoute(query);
    results.setAttribute('aria-busy','true');
    let facts,mode='topic';
    const topic=exactTopic(query);
    if(topic)facts=topicFacts(topic);
    else try{
      const response=await win.fetch('/api/portfolio',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query}),signal:request.signal});
      if(!response.ok)throw Error('Search unavailable');
      const answer=await response.json();facts=[...new Set(answer.ids??[])].map(id=>FACT_BY_ID.get(id)).filter(Boolean);mode=answer.mode;
    }catch(error){if(error.name==='AbortError')return;facts=localSearch(query);mode='index';}
    if(!opened||serial!==requestId||destroyed)return;
    controls.finish();screen.dataset.searchMode=mode;
    results.dataset.visible='false';
    const reading=pile.setReading(true,reduced.matches);
    await Promise.all([pile.returnLetters(reduced.matches,{duration:repeat?150:280}),finishMotion(results)]);
    if(!opened||serial!==requestId)return;
    renderFacts(facts,query);results.hidden=false;screen.dataset.hasResults='true';results.setAttribute('aria-busy','false');
    screen.dataset.queryState='arranging';
    commitStyle(results);
    fitResults();
    const targets=[...list.querySelectorAll('.explore-entry-title')];
    screen.dataset.queryState='assembling';
    results.dataset.visible='true';status.textContent=`${facts.length} ${facts.length===1?'entry':'entries'} for ${query}.`;
    if(!pile.visible){targets.forEach(revealEntry);}
    const assembling=pile.visible?pile.assemble(targets,reduced.matches,{repeat}):Promise.resolve();
    await Promise.all([assembling,repeat?Promise.resolve():reading]);
    if(opened&&serial===requestId){screen.dataset.queryState='ready';if(facts.length)hasAssembled=true;}
  }
  for(const navLink of landingLinks){
    const initialQuery=navLink.dataset.landingQuery||'';
    navLink.addEventListener('click',event=>{
      if(event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      event.preventDefault();lastTrigger=navLink;
      void enter({focus:!initialQuery,initialQuery});
    },{signal});
    navLink.addEventListener('pointerenter',()=>{if(!destroyed&&!isExplore()&&!reduced.matches&&!win.navigator.connection?.saveData)void pile.warm();},{once:true,signal});
    navLink.addEventListener('focus',()=>{if(!destroyed&&!isExplore()&&!reduced.matches&&!win.navigator.connection?.saveData)void pile.warm();},{once:true,signal});
  }
  doc.querySelector('.skip')?.setAttribute('href','/explore/');
  doc.querySelector('.skip')?.addEventListener('click',event=>{event.preventDefault();if(opened)input.focus({preventScroll:true});else void enter({focus:true});},{signal});
  doc.querySelector('.studio-home')?.addEventListener('click',event=>{if(opened&&!event.metaKey&&!event.ctrlKey){event.preventDefault();void leave({focus:event.detail===0});}},{signal});
  form.addEventListener('submit',event=>{event.preventDefault();void submit(input.value);},{signal});
  screen.addEventListener('click',event=>{
    const suggestion=event.target.closest('[data-query]');if(suggestion){void submit(suggestion.dataset.query);return;}
    const anchor=event.target.closest('a');if(anchor&&!event.button&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){const url=new URL(anchor.href);if(url.origin===win.location.origin&&url.pathname==='/explore/'){event.preventDefault();void submit(url.searchParams.get('q')??'Browse all');}}
  },{signal});
  input.addEventListener('focus',()=>{screen.dataset.focused='true';},{signal});
  input.addEventListener('blur',()=>{delete screen.dataset.focused;},{signal});
  input.addEventListener('input',()=>{if(isBreadQuery(input.value))void cameo.load();},{signal});
  doc.addEventListener('pointerdown',()=>{keyboardHistory=false;},{signal,capture:true});
  doc.addEventListener('keydown',event=>{
    keyboardHistory=event.key==='BrowserBack'||(event.altKey&&event.key==='ArrowLeft')||(event.metaKey&&event.key==='[');
    if(opened&&event.key==='Escape'){event.preventDefault();if(input.value){input.value='';controls.sync();input.focus();}else void leave({focus:true});}
  },{signal});
  const syncLocation=async()=>{
    const focus=keyboardHistory;keyboardHistory=false;
    if(isExplore()){
      const params=new URL(win.location.href).searchParams;
      const query=params.get('q')||(params.get('shelf')==='builds'?'Projects':'');
      if(query)setCompact(true);
      await enter({animate:false,history:false,focus:false});
      if(!opened||!isExplore())return;
      if(query)void submit(query,{history:false});
      else{
        cancelQuery();const serial=requestId;results.dataset.visible='false';
        await Promise.all([pile.returnLetters(reduced.matches),finishMotion(results)]);
        if(!opened||serial!==requestId)return;
        stopPreviews(list);results.hidden=true;delete screen.dataset.hasResults;delete screen.dataset.searchMode;delete screen.dataset.queryState;delete screen.dataset.view;input.value='';
        setCompact(!!screen.dataset.keyboard);
        void pile.setReading(false,reduced.matches);
        controls.reset();
      }
    }else void leave({history:false,focus});
  };
  win.addEventListener('popstate',syncLocation,{signal});
  win.addEventListener('resize',()=>{
    cameo.resize();
    if(opened)void pile.resize().then(()=>{void pile.setReading(!!screen.dataset.hasResults,reduced.matches);fitResults();});
    else if(pile.crumbMode&&(pile.width!==win.innerWidth||pile.height!==win.innerHeight))void crumbs.reset();
  },{passive:true,signal});
  doc.addEventListener('bread-character-settings-change',()=>{if(!opened)void crumbs.reset();},{signal});
  win.visualViewport?.addEventListener('resize',()=>{
    const height=win.visualViewport.height;viewportHeight=Math.max(viewportHeight,height);
    if(doc.activeElement===input&&win.matchMedia('(pointer: coarse)').matches&&viewportHeight-height>160){screen.dataset.keyboard='true';setCompact(true);}
    else if(viewportHeight-height<=160)delete screen.dataset.keyboard;
    fitResults();
  },{passive:true,signal});
  const themes=new win.MutationObserver(()=>{if(opened||pile.crumbMode)pile.retheme();if(cameo.visible)cameo.paint(cameo.pose);});
  themes.observe(doc.documentElement,{attributes:true,attributeFilter:['data-theme']});
  const fieldState=new win.MutationObserver(()=>{if(opened&&doc.body.dataset.explore==='open')controller.getField()?.pause();});
  fieldState.observe(ground,{attributes:true,attributeFilter:['data-state']});
  reduced.addEventListener('change',()=>{if(reduced.matches&&opened){cameo.settle();pile.stop();void pile.pauseSimulation();void pile.setReading(!!screen.dataset.hasResults,true);void pile.show();screen.dataset.visible='true';}else if(!opened)void crumbs.reset();},{signal});
  pile.onSettled=()=>{if(opened&&screen.dataset.hasResults)void pile.setReading(true,reduced.matches);fitResults();};
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)stopPreviews(screen);},{signal});
  const warm=()=>{if(!destroyed&&!isExplore()&&!reduced.matches&&!win.navigator.connection?.saveData)void pile.warm();};
  const warming=win.requestIdleCallback?win.requestIdleCallback(warm,{timeout:2000}):win.setTimeout(warm,1200);
  if(isExplore())void syncLocation();
  return {destroy(){destroyed=true;shelfAbort?.abort();cancelQuery();stopPreviews(screen,{destroy:true});abort.abort();win.cancelIdleCallback?.(warming);win.clearTimeout(warming);themes.disconnect();fieldState.disconnect();controls.destroy();cameo.destroy();crumbs.destroy();pile.destroy();screen.remove();}};
}
