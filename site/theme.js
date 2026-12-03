/* This small, self-hosted head script resolves the theme before first paint. */
(() => {
  'use strict';
  const root=document.documentElement,key='bread-color-theme';
  const valid=value=>value==='dark'||value==='light';
  let saved=null;
  try { saved=window.localStorage.getItem(key); } catch {}
  let theme=valid(saved)?saved:'dark';
  let button=null,label=null,desired=theme,active=null,version=0,persistPending=false;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  function apply(next,persist=false) {
    theme=next;root.dataset.theme=theme;
    const color=window.getComputedStyle(root).getPropertyValue('--paper').trim();
    const meta=document.querySelector('meta[name="theme-color"]');
    if(meta&&/^#[\da-f]{6}$/i.test(color))meta.setAttribute('content',color);
    if(button) {
      button.setAttribute('aria-label',`Switch to ${theme==='dark'?'light':'dark'} theme`);
      if(label)label.textContent=theme==='dark'?'Light':'Dark';
    }
    if(persist) {
      try { window.localStorage.setItem(key,theme); } catch {}
    }
  }
  apply(theme);
  function clearRipple() {
    delete root.dataset.themeRipple;
    for(const property of ['--theme-ripple-x','--theme-ripple-y','--theme-ripple-radius'])root.style.removeProperty(property);
  }
  function cancelRipple() {
    const previous=active;active=null;
    try { previous?.skipTransition(); } catch {}
    clearRipple();
  }
  function change(next,persist=false,animate=false) {
    desired=next;persistPending=persist;
    const token=++version;
    cancelRipple();
    const commit=()=>{
      if(token!==version)return;
      apply(next,persist);persistPending=false;
    };
    const supported=typeof document.startViewTransition==='function'&&window.CSS?.supports('clip-path','circle(1px at 0 0)');
    if(!animate||motion.matches||document.hidden||!supported||next===theme){commit();return;}
    const rect=button.getBoundingClientRect();
    const x=Math.max(0,Math.min(window.innerWidth,rect.left+rect.width/2));
    const y=Math.max(0,Math.min(window.innerHeight,rect.top+rect.height/2));
    const radius=Math.ceil(Math.hypot(Math.max(x,window.innerWidth-x),Math.max(y,window.innerHeight-y)))+1;
    root.style.setProperty('--theme-ripple-x',`${x}px`);
    root.style.setProperty('--theme-ripple-y',`${y}px`);
    root.style.setProperty('--theme-ripple-radius',`${radius}px`);
    root.dataset.themeRipple='active';
    try {
      const transition=document.startViewTransition(commit);
      active=transition;
      // A skipped snapshot can reject ready while the theme update succeeds.
      transition.ready.catch(()=>{});
      transition.updateCallbackDone.catch(commit);
      transition.finished.catch(()=>{}).then(()=>{
        if(token===version){active=null;clearRipple();}
      });
    } catch {cancelRipple();commit();}
  }
  function finishRipple() {
    if(active)change(desired,persistPending);
  }
  function bind() {
    button=document.querySelector('.theme-toggle');
    if(!button)return;
    label=button.querySelector('[data-theme-label]');
    apply(theme);button.hidden=false;
    button.addEventListener('click',()=>change(desired==='dark'?'light':'dark',true,true));
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind,{once:true});
  else bind();
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null)change(valid(event.newValue)?event.newValue:'dark');
  });
  motion.addEventListener('change',()=>{if(motion.matches)finishRipple();});
  window.addEventListener('resize',finishRipple,{passive:true});
  window.addEventListener('scroll',finishRipple,{passive:true});
  window.addEventListener('pagehide',finishRipple);
  window.addEventListener('beforeprint',finishRipple);
  window.addEventListener('keydown',event=>{if(event.key==='Escape')finishRipple();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finishRipple();});
})();
