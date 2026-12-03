import {FIELD_CONFIG,PORTRAIT_LOOK} from './field-config.mjs';

export function startFieldBackground({win=window,doc=document,load=()=>import('./vendor/asciify-bread-experiment.mjs'),motionQuery=win.matchMedia('(prefers-reduced-motion: reduce)'),artwork=null,defer=false}={}){
  const ground=doc.querySelector('.ascii-ground'),stage=doc.querySelector('.ascii-stage');
  const motion=motionQuery,abort=new AbortController(),signal=abort.signal;
  let wordVariant=0;
  const wordCharsets=[' BREAD',FIELD_CONFIG.charset];
  const selectedCharset=()=>wordCharsets[wordVariant];
  const opacity=PORTRAIT_LOOK.inkStrength/100;
  if(artwork)ground.style?.setProperty('--character-opacity',String(opacity));
  let inView=true;
  const inactive=()=>doc.hidden||!inView;
  let handle=null,generation=0,timer=0,health=0,suspended=false,destroyed=false,failed=false,state='static';
  let failureReason='',blankFrames=0,readbackBlocked=false;
  let geometryFrame=0,resizePending=false,lastGeometry='',lastSourceKey='';
  function refreshGeometry(resize=false){
    const field=handle?.field;if(!field)return;
    if(resize)field.resize();
    const a=stage.getBoundingClientRect();
    const art=artwork?.frame(a);
    const geometry=[a.left,a.top,a.width,a.height,art?.key,art?.focus.y].join(',');
    if(geometry===lastGeometry)return;
    lastGeometry=geometry;
    // Keep the kit's theme-refresh cache aligned with the live source crop.
    if(art)handle.update({look:{focus:art.focus}});
    field.update({clear:false,...(art?{focus:art.focus}:{})});
    // Source pixels are rebuilt only for a viewport size change.
    // Ordinary scrolling changes one crop uniform on the existing field.
    if(art&&art.key!==lastSourceKey){
      lastSourceKey=art.key;
      void field.setSource(art.source).then(()=>{
        if(handle?.field!==field||destroyed)return;
        field.redraw();
      }).catch(()=>{if(handle?.field===field)fail('source-update-failed');});
    }
  }
  function queueGeometry(resize=false){
    resizePending=resizePending||resize;
    if(geometryFrame||destroyed||inactive()||!handle?.field)return;
    geometryFrame=win.requestAnimationFrame(()=>{
      geometryFrame=0;const sizeChanged=resizePending;resizePending=false;
      try{refreshGeometry(sizeChanged)}catch{fail('geometry-update-failed')}
    });
  }
  // Quiet ink comes from the existing muted/paper tokens, not the accent.
  // Resolve their hex mix directly so privacy-blocked canvas reads still work.
  const themeInk=()=>{
    try{
      const css=win.getComputedStyle(ground),colors=['--muted','--paper'].map(name=>css.getPropertyValue(name).trim());
      if(colors.every(color=>/^#[\da-f]{6}$/i.test(color))){
        const [ink,paper]=colors.map(color=>color.slice(1).match(/../g).map(v=>parseInt(v,16)));
        const mix=PORTRAIT_LOOK.inkTone/100;
        return '#'+ink.map((v,i)=>Math.round(v*mix+paper[i]*(1-mix)).toString(16).padStart(2,'0')).join('');
      }
    }catch{}
    return '#8f958b';
  };
  const portraitLook=()=>artwork?{
    brightness:PORTRAIT_LOOK.brightness,contrast:PORTRAIT_LOOK.tonalContrast,gamma:PORTRAIT_LOOK.gamma,
    cellSize:PORTRAIT_LOOK.cellSize,cellAspect:PORTRAIT_LOOK.cellAspect,glyphScale:PORTRAIT_LOOK.glyphScale,
    fontWeight:PORTRAIT_LOOK.fontWeight,charset:selectedCharset(),
  }:{};
  const updateInk=()=>{
    const ink=themeInk();
    if(artwork)ground.style?.setProperty('--character-ink',ink);
    handle?.update({ink});
  };
  updateInk();
  const probe=doc.createElement('canvas');probe.width=96;probe.height=64;
  const pen=probe.getContext('2d',{willReadFrequently:true});
  function framePresent(canvas){
    if(!pen||readbackBlocked)return null;
    try{
      pen.clearRect(0,0,96,64);pen.drawImage(canvas,0,0,96,64);
      const data=pen.getImageData(0,0,96,64).data;
      let visible=0;for(let i=3;i<data.length;i+=4)if(data[i]>0)visible++;
      return visible>=8;
    }catch(error){
      if(error?.name==='SecurityError'||error?.name==='NotAllowedError'){readbackBlocked=true;return null;}
      return false;
    }
  }
  const report=(next,reason='')=>{
    state=next;ground.dataset.state=next;ground.dataset.reason=reason;
  };
  const clearWork=()=>{win.clearTimeout(timer);win.clearInterval(health);win.cancelAnimationFrame(geometryFrame);timer=health=geometryFrame=0;blankFrames=0;resizePending=false;lastGeometry=lastSourceKey='';};
  function release(){generation++;clearWork();const old=handle;handle=null;try{old?.destroy()}catch{}stage.replaceChildren();}
  function fail(reason){failed=true;failureReason=reason;release();report('fallback',reason);}
  // The engine uses a shared, detached WebGL2 context and copies its GPU frame
  // into the visible canvas. It replaces a lost context after one second. This
  // low-frequency sample catches blank graphics. A valid settled frame is not
  // failure: the engine may intentionally quiet ambient work on a slow GPU.
  function watchHealth(){
    health=win.setInterval(()=>{
      if(!handle||inactive()||motion.matches||suspended)return;
      if(!handle.supported||!handle.field){fail('gpu-draw-failed');return;}
      const canvas=handle.field.canvas;
      if(!canvas.isConnected){fail('canvas-removed');return;}
      const present=framePresent(canvas);
      blankFrames=present===false?blankFrames+1:0;
      if(blankFrames>=2)fail('blank-gpu-frame');
    },2000);
  }
  async function initialize(){
    const token=++generation;report('loading');
    timer=win.setTimeout(()=>{if(token===generation)fail('gpu-load-timeout')},8000);
    try{
      const [engine]=await Promise.all([load(),artwork?.load()]);if(token!==generation||destroyed||motion.matches||suspended)return;
      const bg=engine.background(stage,{
        preset:engine.wordField,
        cellSize:PORTRAIT_LOOK.cellSize,charset:artwork?selectedCharset():FIELD_CONFIG.charset,
        cursor:false,speed:FIELD_CONFIG.speed,opacity,
        ink:themeInk(),clear:false,lazy:false,globalLook:false,
        look:{
          cellSize:12,cellAspect:1,cellFit:'pixel',maxPixelRatio:1,
          font:'ui-monospace, SFMono-Regular, Consolas, monospace',fontWeight:400,
          charset:FIELD_CONFIG.charset,shade:0,brightness:FIELD_CONFIG.brightness,contrast:1,scale:1.6,glyphScale:.95,
          clear:false,
          hover:'none',fluid:false,trail:{strength:0,radius:.28},highlight:'auto',
          ...(artwork?.look??{}),
          ...portraitLook(),
        },
      });
      if(token!==generation){bg.destroy();return;}
      handle=bg;
      if(!bg.supported||!bg.field){fail('webgl2-unavailable');return;}
      if(artwork){
        const art=artwork.frame(stage.getBoundingClientRect());
        lastSourceKey=art.key;bg.field.update({focus:art.focus});
        await bg.field.setSource(art.source);
        if(token!==generation||handle!==bg)return;
      }
      await bg.field.ready;
      if(token!==generation||handle!==bg)return;
      refreshGeometry(true);
      // If a tab was hidden before ready, the field can still be paused here.
      // Resume before confirming paint, rather than waiting for a hover event.
      if(!inactive())bg.play();
      let present=framePresent(bg.field.canvas);
      for(let attempt=0;present===false&&attempt<6;attempt++){
        await new Promise(resolve=>win.setTimeout(resolve,100));
        if(token!==generation||handle!==bg)return;
        bg.field.redraw();present=framePresent(bg.field.canvas);
      }
      if(present===false){fail('blank-first-frame');return;}
      win.clearTimeout(timer);timer=0;
      ground.dataset.engine='asciify-engine@4.29.0';ground.dataset.tier=engine.glyphFieldTier();
      if(artwork)ground.dataset.artwork='oversized-character';
      if(inactive()){bg.pause();report('idle')}else{bg.play();report('ready');}
      watchHealth();
    }catch{if(token===generation)fail('gpu-initialization-failed');}
  }
  function reconcile(){
    if(destroyed)return;
    if(defer){report('deferred');return;}
    if(suspended){release();report('suspended');return;}
    if(motion.matches){release();report('reduced');return;}
    if(failed){report('fallback',failureReason);return;}
    if(handle){
      if(state==='loading'){if(inactive())handle.pause();else handle.play();return;}
      if(state==='idle'&&!inactive()){
        try{refreshGeometry(true);resizePending=false;}catch{fail('geometry-update-failed');return;}
      }
      if(inactive()){handle.pause();report('idle')}else{handle.play();report('ready')}return;
    }
    if(inactive()){release();report('waiting');return;}
    if(state!=='loading')void initialize();
  }
  motion.addEventListener('change',reconcile,{signal});
  doc.addEventListener('visibilitychange',reconcile,{signal});
  win.addEventListener('pagehide',()=>{suspended=true;reconcile()},{signal});
  win.addEventListener('pageshow',()=>{suspended=false;reconcile()},{signal});
  const resize=()=>queueGeometry(true);
  const layoutObserver=artwork?new win.ResizeObserver(resize):null;
  layoutObserver?.observe(doc.body);
  layoutObserver?.observe(ground);
  const visibilityObserver=win.IntersectionObserver?new win.IntersectionObserver(entries=>{
    inView=entries.some(entry=>entry.isIntersecting);reconcile();
  }):null;
  visibilityObserver?.observe(ground);
  win.addEventListener('resize',resize,{passive:true,signal});
  win.visualViewport?.addEventListener('resize',resize,{passive:true,signal});
  // Coalesce crop/viewport measurements without rebuilding source pixels on scroll.
  win.addEventListener('scroll',()=>queueGeometry(),{passive:true,signal});
  const themeObserver=new win.MutationObserver(updateInk);
  for(const element of [doc.documentElement,doc.body])themeObserver.observe(element,{attributes:true,attributeFilter:['class','data-theme','data-mode','style']});
  reconcile();
  return {prepare(){const wasDeferred=defer;defer=false;reconcile();return wasDeferred;},getState:()=>state,getField:()=>handle?.field??null,getCharacterSettings:()=>artwork?{...PORTRAIT_LOOK,wordVariant}:null,
    getWordVariant:()=>wordVariant,
    setWordVariant(value){
      wordVariant=Math.max(0,Math.min(wordCharsets.length-1,Number(value)||0));
      if(artwork)handle?.update({charset:selectedCharset(),look:portraitLook()});
      doc.dispatchEvent(new Event('bread-character-settings-change'));
    },
    destroy(){destroyed=true;release();visibilityObserver?.disconnect();layoutObserver?.disconnect();themeObserver.disconnect();abort.abort();report('disposed')}};
}
