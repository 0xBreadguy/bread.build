import {BREAD_WIDTH,BREAD_HEIGHT} from './bread-emergence.mjs';

export const BREAD_ILLUSTRATION=new URL('../assets/character/cameo/peek-v1.webp',import.meta.url).href;
export function loadBreadIllustration(win){
  const image=new win.Image();image.decoding='async';image.src=BREAD_ILLUSTRATION;
  return image.decode().then(()=>image);
}

// Five drawn yaw poses interpolate only between adjacent angles. This changes
// cheek/crust/glasses perspective instead of sliding a frontal sticker sideways.
export function drawBreadIllustration(pen,image,yaw=0){
  const slot=(image.naturalWidth||image.width)/5,height=image.naturalHeight||image.height;
  const position=2+Math.max(-1,Math.min(1,yaw))*2,first=Math.floor(position),blend=position-first;
  pen.globalAlpha=1-blend;
  pen.drawImage(image,first*slot,0,slot,height,0,0,BREAD_WIDTH,BREAD_HEIGHT);
  if(blend>.001){pen.globalAlpha=blend;pen.globalCompositeOperation='lighter';pen.drawImage(image,(first+1)*slot,0,slot,height,0,0,BREAD_WIDTH,BREAD_HEIGHT);pen.globalAlpha=1;pen.globalCompositeOperation='source-over';}
}
