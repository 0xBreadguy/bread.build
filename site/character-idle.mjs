import {breathAt} from './character-breathing.mjs';

// Deform only the hoodie in the source, then let the fixed ASCII grid resample it.
export function startCharacterIdle({win=window,doc=document,artwork,controller}={}){
  const ground=doc.querySelector('.ascii-ground');
  if(!ground||!artwork?.paintPose||!controller)return {destroy(){}};
  const abort=new AbortController(),signal=abort.signal;
  const reduced=win.matchMedia('(prefers-reduced-motion: reduce)');
  let suspended=false,held=false,destroyed=false,frame=0,clock=0,previous=null,lastPaint=-Infinity,uploading=false;
  const active=()=>!destroyed&&!suspended&&!held&&!doc.hidden&&!reduced.matches&&controller.getState()==='ready'&&ground.dataset.arrival!=='still';
  function render(time){
    frame=0;if(!active())return;
    if(previous!==null)clock+=Math.max(0,time-previous);
    previous=time;
    const field=controller.getField();
    if(!uploading&&field&&time-lastPaint>=1000/24){
      lastPaint=time;
      const breath=breathAt(clock),source=artwork.paintPose({breath});
      ground.dataset.characterBreath=breath.toFixed(3);
      if(source){
        uploading=true;
        Promise.resolve().then(()=>field.setSource(source)).catch(()=>{}).finally(()=>{uploading=false;});
      }
    }
    frame=win.requestAnimationFrame(render);
  }
  function reconcile(){
    ground.dataset.idlePaused=String(!active());
    if(active()){
      if(!frame){previous=null;lastPaint=-Infinity;frame=win.requestAnimationFrame(render);}
    }else{
      if(frame)win.cancelAnimationFrame(frame);
      frame=0;previous=null;
    }
  }
  const observer=new win.MutationObserver(reconcile);
  observer.observe(ground,{attributes:true,attributeFilter:['data-state','data-arrival']});
  reduced.addEventListener('change',reconcile,{signal});
  doc.addEventListener('visibilitychange',reconcile,{signal});
  win.addEventListener('pagehide',()=>{suspended=true;reconcile();},{signal});
  win.addEventListener('pageshow',()=>{suspended=false;reconcile();},{signal});
  reconcile();
  return {setPaused(value){held=!!value;reconcile();},destroy(){destroyed=true;reconcile();observer.disconnect();abort.abort();}};
}
