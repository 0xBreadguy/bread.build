import {pixelsToGlyphs} from './character-sprites.mjs';
import {FIELD_CONFIG,PORTRAIT_LOOK} from './field-config.mjs';

// A still ASCII portrait for reduced motion or unavailable WebGL. No animation loop or GPU.
export function startCharacterStill({win=window,doc=document,artwork,controller}={}){
  const ground=doc.querySelector('.ascii-ground');
  if(!ground||!artwork||!controller)return {destroy(){}};
  const abort=new AbortController(),signal=abort.signal;
  const canvas=doc.createElement('canvas');canvas.className='character-still';canvas.setAttribute('aria-hidden','true');canvas.hidden=true;ground.append(canvas);
  const sample=doc.createElement('canvas'),reader=sample.getContext('2d',{willReadFrequently:true}),pen=canvas.getContext('2d');
  let destroyed=false,loaded=false,loading=false,pending=0,suspended=false;
  const needed=()=>!destroyed&&!suspended&&!doc.hidden&&['reduced','fallback'].includes(controller.getState());
  function paint(){
    pending=0;if(!needed()||!loaded||!pen||!reader){canvas.hidden=true;return;}
    const box=ground.getBoundingClientRect();if(!box.width||!box.height)return;
    const {source}=artwork.frame(box);artwork.paintPose();
    const settings=PORTRAIT_LOOK;
    const width=Math.round(box.width),height=Math.round(box.height),cell=settings.cellSize,cellWidth=cell*settings.cellAspect;
    const columns=Math.ceil(width/cellWidth),rows=Math.ceil(height/cell);
    sample.width=columns;sample.height=rows;
    // The source is slightly taller on desktop, with its initial crop pinned at the top.
    const sourceHeight=height*(width<=600?1:1.14);
    reader.drawImage(source,0,0,source.width,source.height*height/sourceHeight,0,0,columns,rows);
    const pixels=reader.getImageData(0,0,columns,rows).data;
    const wordMode=(controller.getWordVariant?.()??0)===0;
    const ramp=wordMode?' BREAD':FIELD_CONFIG.charset;
    const lines=pixelsToGlyphs(pixels,columns,rows,ramp,
      {contrast:settings.tonalContrast,brightness:settings.brightness,gamma:settings.gamma});
    canvas.width=width;canvas.height=height;pen.clearRect(0,0,width,height);
    const fontSize=cell*(11/12)*(settings.glyphScale/.95);
    pen.fillStyle=win.getComputedStyle(canvas).color;pen.font=`${settings.fontWeight} ${fontSize}px ui-monospace, SFMono-Regular, Consolas, monospace`;
    pen.textAlign='center';pen.textBaseline='middle';
    lines.forEach((line,y)=>{for(let x=0;x<columns;x++)if(line[x]!==' '){
      let character=line[x];
      if(wordMode){
        const i=(y*columns+x)*4,light=(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2])/255;
        const mapped=Math.pow(Math.max(0,Math.min(1,(light-.5)*settings.tonalContrast+.5+settings.brightness)),1/settings.gamma);
        pen.globalAlpha=Math.max(0,Math.min(1,1-mapped))*pixels[i+3]/255;
        character='BREAD'[x%5];
      }
      pen.fillText(character,x*cellWidth+cellWidth/2,y*cell+cell/2,cellWidth);
    }});
    pen.globalAlpha=1;
    canvas.hidden=false;
  }
  function reconcile(){
    if(!needed()){canvas.hidden=true;if(pending)win.cancelAnimationFrame(pending);pending=0;return;}
    if(!loaded){
      if(loading)return;loading=true;
      artwork.load().then(()=>{if(destroyed)return;loaded=true;loading=false;reconcile();}).catch(()=>{loading=false;});
      return;
    }
    if(!pending)pending=win.requestAnimationFrame(paint);
  }
  const observer=new win.MutationObserver(reconcile);
  observer.observe(ground,{attributes:true,attributeFilter:['data-state']});
  observer.observe(doc.documentElement,{attributes:true,attributeFilter:['data-theme']});
  win.addEventListener('resize',reconcile,{passive:true,signal});
  doc.addEventListener('visibilitychange',reconcile,{signal});
  doc.addEventListener('bread-character-settings-change',reconcile,{signal});
  win.addEventListener('pagehide',()=>{suspended=true;reconcile();},{signal});
  win.addEventListener('pageshow',()=>{suspended=false;reconcile();},{signal});
  const sizing=win.ResizeObserver?new win.ResizeObserver(reconcile):null;sizing?.observe(ground);
  reconcile();
  return {destroy(){destroyed=true;if(pending)win.cancelAnimationFrame(pending);observer.disconnect();sizing?.disconnect();abort.abort();canvas.remove();}};
}
