// One native canvas owns both the initial still and subsequent motion. Never
// crossfade a scaled screenshot against a newly sampled glyph grid.
export function createCharacterArrival({win=window,doc=document,load=()=>import('./vendor/asciify-bread-experiment.mjs')}={}){
  const ground=doc.querySelector('.ascii-ground'),abort=new AbortController(),signal=abort.signal;
  const reduced=win.matchMedia('(prefers-reduced-motion: reduce)');
  let engineHandle=null,held=true,frame=0,timer=0,destroyed=false,epoch=0,targetSpeed=.65,targetDrift=.32;
  const cancel=()=>{epoch++;win.clearTimeout(timer);win.cancelAnimationFrame(frame);timer=frame=0;};
  function release(){
    if(destroyed||!engineHandle||doc.hidden||ground.dataset.state!=='ready')return;
    held=false;ground.dataset.arrival='live';
    engineHandle.update({speed:targetSpeed});engineHandle.play();
    const token=epoch;let started=null;
    const tick=time=>{
      frame=0;if(token!==epoch||destroyed||!engineHandle)return;
      started??=time;const t=Math.min(1,(time-started)/1200),mix=t*t*(3-2*t);
      engineHandle.update({look:{drift:targetDrift*mix}});
      if(t<1)frame=win.requestAnimationFrame(tick);
    };
    frame=win.requestAnimationFrame(tick);
  }
  function reconcile(){
    const state=ground.dataset.state;
    if(['fallback','reduced','suspended','disposed'].includes(state)){
      cancel();delete ground.dataset.arrival;return;
    }
    if(state!=='ready'||doc.hidden)return;
    if(!held){ground.dataset.arrival='live';return;}
    if(timer)return;
    ground.dataset.arrival='still';
    // Keep the exact first pixels fixed throughout the opacity reveal.
    timer=win.setTimeout(()=>{timer=0;release();},reduced.matches?0:250);
  }
  const observer=new win.MutationObserver(reconcile);
  observer.observe(ground,{attributes:true,attributeFilter:['data-state']});
  doc.addEventListener('visibilitychange',reconcile,{signal});
  return {
    async load(){
      const engine=await load();
      return {...engine,background(stage,options){
        cancel();held=true;targetSpeed=options.speed;targetDrift=options.look?.drift??0;
        const handle=engine.background(stage,{...options,speed:0,look:{...options.look,drift:0}});
        engineHandle=handle;
        return {...handle,play(){if(held)handle.pause();else handle.play();},destroy(){cancel();if(engineHandle===handle)engineHandle=null;handle.destroy();}};
      }};
    },
    destroy(){destroyed=true;cancel();observer.disconnect();abort.abort();},
  };
}
