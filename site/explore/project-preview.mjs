// One opt-in showcase lightbox (desktop panel from trigger; mobile bottom sheet).
// Interruptible mid-close: re-triggering during exit reverses back open cleanly.
const previews=new WeakMap();
const SOURCE_REACH=480;

export function stopPreviews(root,{destroy=false}={}){
  for(const video of root.querySelectorAll('video'))video.pause();
  for(const dialog of root.querySelectorAll('.explore-preview-dialog')){
    const preview=previews.get(dialog);
    if(destroy)preview?.destroy();else preview?.close({immediate:true,restoreFocus:false});
  }
}

export function appendProjectPreview({doc,body,fact,signal,triggerLabel='Preview',cinema=false}={}){
  const preview=fact.preview;if(!preview||signal?.aborted)return null;
  const win=doc.defaultView,events=new win.AbortController();
  const create=(tag,className,text)=>{
    const node=doc.createElement(tag);if(className)node.className=className;
    if(text)node.textContent=text;return node;
  };
  const wrapper=create('div','explore-preview'),button=create('button','explore-preview-toggle',triggerLabel);
  const dialog=create('dialog',`explore-preview-dialog t-modal${cinema?' is-cinema':''}`);
  button.type='button';button.setAttribute('aria-label',`${triggerLabel} ${fact.title}`);
  button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-expanded','false');
  dialog.id=`preview-${fact.id}`;button.setAttribute('aria-controls',dialog.id);
  dialog.setAttribute('aria-labelledby',`${dialog.id}-title`);
  dialog.setAttribute('aria-describedby',`${dialog.id}-description`);
  wrapper.append(button,dialog);body.append(wrapper);
  let media,closeButton,timer,restoreFocus=true,destroyed=false,pointerOutside=false;
  const pause=()=>{if(media?.tagName==='VIDEO')media.pause();};
  const reset=()=>{
    win.clearTimeout(timer);timer=undefined;pause();
    dialog.classList.remove('is-open','is-closing');button.setAttribute('aria-expanded','false');
  };
  const finish=()=>{
    reset();if(dialog.open)dialog.close();
    if(restoreFocus&&button.isConnected&&!doc.hidden&&!button.closest('[inert]'))button.focus({preventScroll:true});
  };
  const close=({immediate=false,restoreFocus:focus=true}={})=>{
    restoreFocus=focus;pause();
    if(!dialog.open)return;
    if(immediate||win.matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return;}
    if(dialog.classList.contains('is-closing'))return;
    dialog.classList.remove('is-open');dialog.classList.add('is-closing');
    const duration=win.getComputedStyle(dialog).getPropertyValue('--modal-close-dur').trim();
    const ms=duration.endsWith('ms')?parseFloat(duration):parseFloat(duration)*1000;
    timer=win.setTimeout(finish,Number.isFinite(ms)?ms:150);
  };
  const build=()=>{
    const inner=create('div','explore-preview-content'),header=create('div','explore-preview-heading');
    const titles=create('div'),title=create('h2','explore-preview-title',fact.title);
    title.id=`${dialog.id}-title`;titles.append(title);
    if(preview.kind)titles.append(create('p','explore-preview-kind',preview.kind));
    closeButton=create('button','explore-preview-close','×');closeButton.type='button';
    closeButton.setAttribute('aria-label',`Close preview of ${fact.title}`);
    closeButton.addEventListener('click',()=>close(),{signal:events.signal});
    header.append(titles,closeButton);inner.append(header);
    const asset=preview.media;
    if(asset){
      const frame=create('div','explore-preview-media');
      frame.style.aspectRatio=`${asset.width} / ${asset.height}`;
      media=create(asset.type==='video'?'video':'img');
      media.width=asset.width;media.height=asset.height;
      if(asset.type==='video'){
        media.controls=true;media.muted=true;media.playsInline=true;media.preload='none';
        if(cinema)media.loop=true;
        if(asset.poster)media.poster=asset.poster;
        media.setAttribute('aria-label',asset.alt||`${fact.title} demo video`);
      }else{media.alt=asset.alt;media.decoding='async';}
      media.addEventListener('error',()=>{
        pause();frame.replaceChildren(create('p','explore-preview-unavailable','Preview unavailable. You can still visit the project below.'));
      },{once:true,signal:events.signal});
      media.src=asset.src;frame.append(media);inner.append(frame);
    }
    const description=create('p','explore-preview-description',preview.description);
    description.id=`${dialog.id}-description`;inner.append(description);
    const primary=fact.links.find(reference=>!reference.inlineText);
    if(primary){
      const action=create('a','explore-preview-action',primary.label);action.href=primary.url;
      const arrow=create('span',null,' ↗');arrow.setAttribute('aria-hidden','true');action.append(arrow);inner.append(action);
    }
    dialog.append(inner);
  };
  const growFromSource=()=>{
    dialog.style.transformOrigin='';
    if(win.matchMedia('(prefers-reduced-motion: reduce), (max-width: 600px)').matches)return;
    const from=button.getBoundingClientRect(),to=dialog.getBoundingClientRect();
    const reach=value=>Math.max(-SOURCE_REACH,Math.min(SOURCE_REACH,value));
    const x=reach((from.left+from.right-to.left-to.right)/2),y=reach((from.top+from.bottom-to.top-to.bottom)/2);
    dialog.style.transformOrigin=`${Math.round(dialog.offsetWidth/2+x)}px ${Math.round(dialog.offsetHeight/2+y)}px`;
  };
  const open=()=>{
    if(destroyed)return;
    // Yield to a change of mind: re-opening mid-close cancels exit cleanly.
    if(dialog.open){
      if(!dialog.classList.contains('is-closing'))return;
      win.clearTimeout(timer);timer=undefined;
      dialog.classList.remove('is-closing');dialog.classList.add('is-open');
      button.setAttribute('aria-expanded','true');closeButton?.focus({preventScroll:true});
      if(cinema&&media?.tagName==='VIDEO'&&!win.matchMedia('(prefers-reduced-motion: reduce)').matches)media.play?.().catch?.(()=>{});
      return;
    }
    if(!closeButton)build();restoreFocus=true;
    dialog.showModal();growFromSource();
    void dialog.offsetWidth;dialog.classList.add('is-open');
    button.setAttribute('aria-expanded','true');closeButton.focus({preventScroll:true});
    if(cinema&&media?.tagName==='VIDEO'&&!win.matchMedia('(prefers-reduced-motion: reduce)').matches)media.play?.().catch?.(()=>{});
  };
  button.addEventListener('click',open,{signal:events.signal});
  dialog.addEventListener('keydown',event=>{if(event.key==='Escape')event.stopPropagation();},{signal:events.signal});
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();},{signal:events.signal});
  const outside=event=>{
    const rect=dialog.getBoundingClientRect();
    return event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom;
  };
  dialog.addEventListener('pointerdown',event=>{pointerOutside=event.target===dialog&&outside(event);},{signal:events.signal});
  dialog.addEventListener('click',event=>{
    if(pointerOutside&&event.target===dialog&&outside(event))close();pointerOutside=false;
  },{signal:events.signal});
  dialog.addEventListener('close',()=>{if(!dialog.open)reset();},{signal:events.signal});
  const destroy=()=>{
    if(destroyed)return;close({immediate:true,restoreFocus:false});destroyed=true;
    events.abort();signal?.removeEventListener('abort',destroy);previews.delete(dialog);
  };
  signal?.addEventListener('abort',destroy,{once:true});
  const handle={open,close,destroy,button,dialog};
  previews.set(dialog,handle);
  return handle;
}
