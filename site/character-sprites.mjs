// The active portrait uses the first registered cell of the original sheet.
const LANDING_SHEET=new URL('./assets/character/v2/base.webp',import.meta.url).href;
export function loadCharacterSheet(win,url=LANDING_SHEET){
  const image=new win.Image();image.decoding='async';image.src=url;
  return image.decode().then(()=>image);
}

export function drawPortrait(pen,image,frame){
  const scale=frame.size*.23/124;
  pen.drawImage(image,0,0,512,512,frame.x+frame.size*.615-281*scale,
    frame.y+frame.size*.41-183*scale,512*scale,512*scale);
}

// This is a luminance conversion of the real artwork. Transparent RGB never becomes ink.
export function pixelsToGlyphs(data,columns,rows,ramp=' .:-=+YCIFSA#@',tone={contrast:1,brightness:0,gamma:1}){
  const lines=[];
  for(let y=0;y<rows;y++){
    let line='';
    for(let x=0;x<columns;x++){
      const i=(y*columns+x)*4,a=data[i+3]/255;
      const light=(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])/255;
      const mapped=Math.pow(Math.max(0,Math.min(1,(light-.5)*tone.contrast+.5+tone.brightness)),1/tone.gamma);
      const density=Math.pow(Math.max(0,(1-mapped)*a),.72);
      line+=a<.12||density<.035?' ':ramp[Math.min(ramp.length-1,Math.floor(density*(ramp.length-1)))];
    }
    lines.push(line);
  }
  return lines;
}
