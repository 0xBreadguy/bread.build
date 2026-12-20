// Three-density project shelf: Flagships (bounded visual cards), Tools (quiet rows),
// and Earlier work (collapsed expand-in-place disclosure).
import {appendProjectPreview} from './project-preview.mjs';
import {projectLinkMark,createProjectLink} from './project-links.mjs';
import {appendIndicator} from './link-indicator.mjs';

const COPY_SVG='<svg class="copy-icon-default" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg><svg class="copy-icon-done" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

function makeLink(doc,reference,label,indicator=true){
  const a=doc.createElement('a');a.textContent=label;a.href=reference.url;
  if(indicator)appendIndicator(doc,a,reference.url);
  return a;
}

// GitHub-first projects use their first link as the clickable title rather than
// leaving a plain-text heading beside a single small icon.
export function pickProjectPrimaryLink(fact,inline=[]){
  const candidates=fact.links.filter(reference=>!inline.includes(reference));
  if(!candidates.length)return null;
  const nonPlatform=candidates.find(reference=>!projectLinkMark(fact,reference));
  return nonPlatform??candidates[0];
}

function appendAgentContract({doc,win,parent,contract,signal}){
  if(!contract)return;
  const row=doc.createElement('div');row.className='project-agent-row';
  const label=doc.createElement('span');label.className='project-agent-label';label.textContent=contract.label;
  const code=doc.createElement('code');code.className='project-agent-cmd';code.textContent=contract.command;
  const copy=doc.createElement('button');copy.type='button';copy.className='project-copy-btn';
  copy.setAttribute('aria-label',`Copy ${contract.command}`);
  copy.innerHTML=COPY_SVG;
  let timer=0;
  copy.addEventListener('click',async()=>{
    try{await win.navigator?.clipboard?.writeText?.(contract.command);}catch{}
    copy.dataset.copied='true';copy.setAttribute('aria-label',`Copied ${contract.command}`);
    win.clearTimeout(timer);
    timer=win.setTimeout(()=>{delete copy.dataset.copied;copy.setAttribute('aria-label',`Copy ${contract.command}`);},1800);
  },{signal});
  signal?.addEventListener('abort',()=>win.clearTimeout(timer),{once:true});
  row.append(label,code,copy);
  parent.append(row);
}

function appendLineage({doc,parent,lineage,onLineageJump,signal}){
  if(!lineage?.length)return;
  const wrap=doc.createElement('p');wrap.className='project-lineage';
  lineage.forEach((item,index)=>{
    if(index>0)wrap.append(doc.createTextNode(' '));
    if(item.prefix){const pre=doc.createElement('span');pre.className='project-lineage-prefix';pre.textContent=`${item.prefix} `;wrap.append(pre);}
    const btn=doc.createElement('button');btn.type='button';btn.className='project-lineage-link';
    btn.textContent=item.label;btn.dataset.targetId=item.targetId;
    btn.addEventListener('click',()=>onLineageJump?.(btn,item.targetId),{signal});
    wrap.append(btn);
  });
  parent.append(wrap);
}

function createMediaFrame({doc,win,fact,reduced,signal,onPlayRequest,videoObserver,eager=false}){
  const preview=fact.preview,asset=preview?.media;
  if(!asset)return null;
  const stage=doc.createElement('div');stage.className='project-card-media';
  stage.style.aspectRatio='16 / 9';
  const saveData=!!win.navigator?.connection?.saveData;
  const hasAscii=!!preview.asciiPoster;
  if(hasAscii){
    const ascii=doc.createElement('img');
    ascii.className='project-card-ascii';ascii.src=preview.asciiPoster;
    ascii.alt='';ascii.setAttribute('aria-hidden','true');ascii.decoding='async';
    stage.append(ascii);
    stage.dataset.hasAscii='true';
  }
  const markDeveloped=()=>{
    if(stage.dataset.developed==='true')return;
    const reveal=()=>{stage.dataset.developed='true';};
    if(reduced.matches||!hasAscii){reveal();return;}
    const raf=win.requestAnimationFrame;
    if(raf)raf(()=>raf(reveal));
    else reveal();
  };
  let visual;
  if(asset.type==='video'&&!reduced.matches&&!saveData){
    visual=doc.createElement('video');
    visual.className='project-card-visual';
    visual.muted=true;visual.loop=true;visual.playsInline=true;visual.preload='metadata';
    if(asset.poster)visual.poster=asset.poster;
    visual.setAttribute('aria-label',asset.alt||`${fact.title} preview`);
    visual.src=asset.src;
    visual.addEventListener('loadeddata',markDeveloped,{once:true,signal});
    visual.addEventListener('canplay',markDeveloped,{once:true,signal});
    videoObserver?.observe(visual);
    const fallback=win.setTimeout(markDeveloped,450);
    signal?.addEventListener('abort',()=>win.clearTimeout(fallback),{once:true});
  }else{
    visual=doc.createElement('img');
    visual.className='project-card-visual';
    visual.src=asset.type==='video'?(asset.poster||asset.src):asset.src;
    visual.alt=asset.alt||fact.title;visual.loading=eager?'eager':'lazy';visual.decoding='async';
    visual.addEventListener('load',markDeveloped,{once:true,signal});
    if(visual.complete&&visual.naturalWidth>0)markDeveloped();
    else{
      const fallback=win.setTimeout(markDeveloped,900);
      signal?.addEventListener('abort',()=>win.clearTimeout(fallback),{once:true});
    }
  }
  stage.append(visual);
  const trigger=doc.createElement('button');trigger.type='button';trigger.className='project-media-action';
  trigger.setAttribute('aria-label',asset.type==='video'?`Watch ${fact.title} film`:`Inspect ${fact.title}`);
  trigger.innerHTML=asset.type==='video'?'<span>Watch film</span>':'<span>Inspect</span>';
  trigger.addEventListener('click',()=>onPlayRequest?.(),{signal});
  stage.append(trigger);
  return stage;
}

export function renderProjectShelf({doc,win,list,facts,reduced,signal,renderStandardEntry,onLineageJump}){
  const flagships=facts.filter(fact=>fact.tier==='flagship');
  const tools=facts.filter(fact=>fact.tier==='tool');
  const earlier=facts.filter(fact=>!fact.tier||fact.tier==='earlier');
  const cardById=new Map();

  let videoObserver=null;
  if(typeof win.IntersectionObserver==='function'){
    videoObserver=new win.IntersectionObserver(entries=>{
      for(const entry of entries){
        const video=entry.target;
        if(entry.isIntersecting&&entry.intersectionRatio>=0.5&&!reduced.matches&&!doc.hidden){
          video.play?.().catch?.(()=>{});
        }else{
          video.pause?.();
        }
      }
    },{threshold:[0,0.5,0.75]});
    signal?.addEventListener('abort',()=>videoObserver.disconnect(),{once:true});
  }

  const addSectionLabel=text=>{
    const item=doc.createElement('li');item.className='explore-tier-heading';item.setAttribute('role','presentation');
    const heading=doc.createElement('p');heading.className='explore-tier-label';heading.textContent=text;
    item.append(heading);list.append(item);
  };

  const buildExpandable=({fact,flagship,index=0})=>{
    const item=doc.createElement('li');
    item.className=`explore-entry explore-entry-project ${flagship?'project-card':'project-tool-row'}`;
    item.dataset.projectId=fact.id;
    if(!reduced.matches)item.dataset.material='gathering';

    const headingRow=doc.createElement('div');headingRow.className='explore-entry-heading';
    const heading=doc.createElement('h3');heading.className='explore-entry-title';heading.inert=!reduced.matches;
    const primary=pickProjectPrimaryLink(fact);
    if(primary)heading.append(makeLink(doc,primary,fact.title));
    else heading.textContent=fact.title;
    headingRow.append(heading);

    if(fact.preview?.kind){
      const kind=doc.createElement('span');kind.className='project-kind';kind.textContent=fact.preview.kind;
      headingRow.append(kind);
    }

    for(const reference of fact.links.filter(reference=>reference!==primary)){
      const mark=projectLinkMark(fact,reference);
      if(mark){headingRow.append(createProjectLink({doc,reference,mark,inert:!reduced.matches}));continue;}
      const a=makeLink(doc,reference,reference.label);a.className='explore-entry-secondary';
      a.setAttribute('aria-label',`${reference.label} — ${fact.title}`);a.inert=!reduced.matches;headingRow.append(a);
    }

    const body=doc.createElement('div');body.className='explore-entry-body';body.inert=!reduced.matches;

    let previewHandle=null;
    const previewSlot=doc.createElement('div');previewSlot.className='project-preview-slot';
    if(fact.preview){
      previewHandle=appendProjectPreview({
        doc,body:previewSlot,fact,signal,
        triggerLabel:fact.preview.media?.type==='video'?'Watch film':'Full view',
        cinema:true,
      });
    }

    const detail=doc.createElement('p');detail.className='explore-entry-detail';detail.textContent=fact.detail;
    body.append(detail);

    if(fact.stack?.length){
      const stack=doc.createElement('p');stack.className='project-stack';stack.textContent=fact.stack.join(' · ');
      body.append(stack);
    }

    if(fact.receipts?.length){
      const receipts=doc.createElement('p');receipts.className='project-receipts';receipts.textContent=fact.receipts.join(' · ');
      body.append(receipts);
    }

    const hasDrawer=Boolean(fact.preview?.description||fact.lineage?.length||fact.agentContract||(!flagship&&fact.preview?.media));
    let expandFn=null,drawer=null;
    if(hasDrawer){
      const drawerId=`details-${fact.id}`;
      const controls=doc.createElement('div');controls.className='project-card-controls';
      const toggle=doc.createElement('button');toggle.type='button';toggle.className='project-expand-toggle';
      toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls',drawerId);
      toggle.textContent='Details';
      controls.append(toggle);
      if(previewHandle&&!flagship)controls.append(previewSlot);
      if(previewHandle&&flagship){
        previewSlot.classList.add('is-media-owned');
        controls.append(previewSlot);
      }
      body.append(controls);

      drawer=doc.createElement('div');drawer.className='project-drawer';drawer.id=drawerId;drawer.dataset.open='false';
      const inner=doc.createElement('div');inner.className='project-drawer-inner';
      if(fact.preview?.description){
        const desc=doc.createElement('p');desc.className='project-drawer-copy';desc.textContent=fact.preview.description;
        inner.append(desc);
      }
      appendLineage({doc,parent:inner,lineage:fact.lineage,onLineageJump:(btn,targetId)=>{
        const target=cardById.get(targetId);
        if(target){
          target.expand(true);
          target.item.scrollIntoView?.({behavior:reduced.matches?'auto':'smooth',block:'center'});
          target.item.dataset.lineagePulse='true';
          win.setTimeout(()=>{delete target.item.dataset.lineagePulse;},900);
          onLineageJump?.(btn,target.heading);
        }
      },signal});
      appendAgentContract({doc,win,parent:inner,contract:fact.agentContract,signal});
      drawer.append(inner);

      const setOpen=open=>{
        toggle.setAttribute('aria-expanded',String(open));
        drawer.dataset.open=String(open);
        item.dataset.expanded=String(open);
      };
      toggle.addEventListener('click',()=>setOpen(drawer.dataset.open!=='true'),{signal});
      expandFn=open=>setOpen(open);
    }else if(previewHandle){
      body.append(previewSlot);
    }

    if(flagship){
      const top=doc.createElement('div');top.className='project-card-top';
      const frame=createMediaFrame({
        doc,win,fact,reduced,signal,videoObserver,eager:index<3,
        onPlayRequest:()=>previewHandle?.open(),
      });
      const copyCol=doc.createElement('div');copyCol.className='project-card-copy';
      copyCol.append(headingRow,body);
      if(frame)top.append(frame);
      top.append(copyCol);
      item.append(top);
      if(drawer)item.append(drawer);
    }else{
      if(drawer)body.append(drawer);
      item.append(headingRow,body);
    }

    cardById.set(fact.id,{item,heading,expand:open=>expandFn?.(open)});
    return item;
  };

  if(flagships.length){
    addSectionLabel('Flagships');
    flagships.forEach((fact,index)=>list.append(buildExpandable({fact,flagship:true,index})));
  }

  if(tools.length){
    addSectionLabel('Tools');
    for(const fact of tools)list.append(buildExpandable({fact,flagship:false}));
  }

  if(earlier.length){
    const wrap=doc.createElement('li');wrap.className='project-earlier-wrap';
    const button=doc.createElement('button');button.type='button';button.className='project-earlier-toggle';
    button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','earlier-work-drawer');
    button.innerHTML=`<span>Earlier work</span><span class="project-earlier-count">${earlier.length}</span>`;
    const drawer=doc.createElement('div');drawer.className='project-drawer project-earlier-drawer';drawer.id='earlier-work-drawer';drawer.dataset.open='false';
    const inner=doc.createElement('div');inner.className='project-drawer-inner';
    const subList=doc.createElement('ul');subList.className='explore-earlier-list';subList.setAttribute('role','list');
    let built=false;
    button.addEventListener('click',()=>{
      const open=drawer.dataset.open!=='true';
      if(open&&!built){
        built=true;
        for(const fact of earlier)subList.append(renderStandardEntry(fact,{immediate:true}));
      }
      button.setAttribute('aria-expanded',String(open));
      drawer.dataset.open=String(open);
    },{signal});
    inner.append(subList);drawer.append(inner);wrap.append(button,drawer);list.append(wrap);
  }
}
