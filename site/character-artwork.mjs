import {drawPortrait,loadCharacterSheet} from './character-sprites.mjs';
import {breathingRow} from './character-breathing.mjs';

// Keep the original crop and eye anchors through viewport changes.
export function characterComposition(width,height,documentHeight,scrollY=0){
  const mobile=width<=800;
  const phone=width<=600;
  const worldHeight=height*(phone?1:1.14);
  const previousSize=mobile?Math.max(width*1.7,Math.min(height*1.05,width*2.15)):
    Math.max(width*1.14,Math.min(height*1.45,width*1.8));
  const size=phone?Math.min(Math.max(width*2.15,height*1.08),height*1.55)*.85:previousSize*.85*.85;
  const inset=(previousSize-size)/2;
  const scale=Math.min(1,1536/width,3072/worldHeight);
  return {
    width,height:worldHeight,viewportHeight:height,size,
    // Phones use a large left crop with the right lens in view. The small bleed
    // keeps the character's cut edge below the page through its breathing motion.
    x:phone?width*.64-size*.73:width*(mobile?.88:.91)-previousSize*.73+inset,
    y:phone?height-size+24:
      height*(mobile?.68:.46)-previousSize*.41+inset,
    textureWidth:Math.max(1,Math.round(width*scale)),
    textureHeight:Math.max(1,Math.round(worldHeight*scale)),
    focus:{x:.5,y:Math.max(0,Math.min(1,scrollY/Math.max(1,documentHeight-height)))},
    key:`${width}:${height}`,
  };
}


export function createCharacterArtwork({win=window,doc=document,scope=doc.body.dataset?.fieldScope??'page',animated=false,sourceURL}={}){
  const source=doc.createElement('canvas');
  let ready=null,image=null,body=null,lastKey='',composition=null;
  function portrait(){
    if(body)return body;
    const canvas=doc.createElement('canvas');canvas.width=704;canvas.height=608;
    const pen=canvas.getContext('2d');if(!pen)throw Error('Character portrait canvas unavailable');
    pen.fillStyle='#ffffff';pen.fillRect(0,0,704,608);
    drawPortrait(pen,image,{x:96,y:32,size:512});
    body=canvas;return canvas;
  }
  function draw(pen,frame){
    pen.drawImage(portrait(),frame.x-frame.size*96/512,frame.y-frame.size*32/512,frame.size*704/512,frame.size*608/512);
  }
  function drawBreathing(pen,frame,breath){
    if(breath<=0){draw(pen,frame);return;}
    const body=portrait(),ratio=frame.size/512;
    const left=frame.x-frame.size*96/512,top=frame.y-frame.size*32/512;
    const center=frame.x+frame.size*.615;
    pen.drawImage(body,0,0,704,400,left,top,704*ratio,400*ratio);
    for(let row=400;row<608;row+=4){
      const height=Math.min(4,608-row);
      const a=breathingRow(row,breath),b=breathingRow(row+height,breath);
      const y=top+row*ratio-a.lift*frame.size;
      const bottom=top+(row+height)*ratio-b.lift*frame.size;
      pen.drawImage(body,0,row,704,height,center+(left-center)*(1+a.expand),y,
        704*ratio*(1+a.expand),bottom-y+.5);
    }
  }
  function paint(pose=null){
    const frame=composition;if(!frame||!image)return null;
    const pen=source.getContext('2d');
    if(!pen)throw Error('Character source canvas unavailable');
    pen.setTransform(source.width/frame.width,0,0,source.height/frame.height,0,0);
    pen.fillStyle='#ffffff';pen.fillRect(0,0,frame.width,frame.height);
    drawBreathing(pen,frame,pose?.breath??0);
    return source;
  }
  return {
    // Native sampling drift moves the image through the fixed glyph grid,
    // including the face that stays outside the fabric-only breath below.
    look:{scene:'none',invert:true,levels:'none',blend:'off',fit:'cover',drift:.32,brightness:.04,contrast:1.18,
      hover:'none',fluid:false,trail:{strength:0,radius:.28}},
    load(){
      ready??=loadCharacterSheet(win,sourceURL).then(value=>{image=value;});
      return ready;
    },
    frame({width,height,top=0}){
      const worldHeight=scope==='hero'?height*2:Math.max(doc.documentElement.scrollHeight,doc.body.scrollHeight,height);
      const scroll=scope==='hero'?Math.max(0,-top):win.scrollY;
      const frame=characterComposition(width,height,worldHeight,scroll);
      composition=frame;
      if(lastKey!==frame.key){
        const cap=animated?Math.min(1,960/frame.textureWidth):1;
        source.width=Math.round(frame.textureWidth*cap);source.height=Math.round(frame.textureHeight*cap);
        paint();lastKey=frame.key;
      }
      return {source,focus:frame.focus,key:frame.key};
    },
    paintPose:paint,
  };
}
