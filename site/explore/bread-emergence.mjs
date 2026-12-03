import {convexHull} from './glyph-capture.mjs';

export const BREAD_WIDTH=144,BREAD_HEIGHT=144;
export const BREAD_READING_RESERVE=160;
export const BREAD_PEEK=Object.freeze({wait:.06,rise:.85,front:.12,left:.24,leftHold:.22,right:.36,rightHold:.22,center:.2,pause:.1,retreat:.55});
export const BREAD_PEEK_SECONDS=Object.values(BREAD_PEEK).reduce((sum,seconds)=>sum+seconds,0);
const clamp=value=>Math.max(0,Math.min(1,value));
// The heap's prescribed-trajectory curve has zero speed at both endpoints.
export function breadRise(progress){const t=clamp(progress);return t*t*t*(t*(t*6-15)+10);}

export function breadSilhouette(pixels,columns,rows,width=BREAD_WIDTH,height=BREAD_HEIGHT){
  const points=[];
  for(let row=0;row<rows;row++){
    let left=columns,right=-1;
    for(let column=0;column<columns;column++)if(pixels[(row*columns+column)*4+3]>=128){left=Math.min(left,column);right=Math.max(right,column);}
    if(right>=left)for(const y of [row,row+1])points.push([left/columns*width,y/rows*height],[(right+1)/columns*width,y/rows*height]);
  }
  const hull=convexHull(points);return hull.length>=3?[hull.flat()]:[];
}

// Sample the real local heap, excluding material borrowed for the HTML text.
// Prefer a dense patch near the right side, rather than a fixed page edge.
export function breadPlacement(viewportWidth,viewportHeight,viewOffset=0,{cells=[],values,overrides=new Map()}={}){
  const inset=viewportWidth<600?24:48,target=Math.max(0,viewportWidth-BREAD_WIDTH-inset),half=BREAD_WIDTH/2;
  const pieces=cells.flatMap((cell,i)=>overrides.has(i)||!values?[]:[{x:values[i*3],top:values[i*3+1]-cell.h/2,w:cell.w}]);
  let x=target,best=-Infinity;
  const minimum=viewportWidth>=1000?Math.max(viewportWidth*.52-half,viewportWidth/2+344):Math.max(12,viewportWidth*.52-half);
  for(let candidate=minimum;candidate<=viewportWidth-BREAD_WIDTH-12;candidate+=12){
    const nearby=pieces.filter(piece=>Math.abs(piece.x-candidate-half)<half*.9).sort((a,b)=>a.top-b.top);
    const crest=nearby.length?nearby[Math.floor(nearby.length*.12)].top+viewOffset:viewportHeight;
    const score=Math.min(nearby.length,60)+(viewportHeight-crest)*.4-Math.abs(candidate-target)*.1;
    if(score>best){best=score;x=candidate;}
  }
  const nearby=pieces.filter(piece=>Math.abs(piece.x-x-half)<half*.85).sort((a,b)=>a.top-b.top);
  const surface=nearby.length?nearby[Math.min(nearby.length-1,Math.floor(nearby.length*.12))].top:viewportHeight-56-viewOffset;
  const surfaceY=Math.max(viewportHeight*.55-viewOffset,Math.min(viewportHeight-4-viewOffset,surface+10));
  const lip=Array.from({length:13},(_,i)=>{
    const local=pieces.filter(piece=>Math.abs(piece.x-(x+i*BREAD_WIDTH/12))<14).sort((a,b)=>a.top-b.top);
    const top=local.length?local[Math.min(local.length-1,Math.floor(local.length*.12))].top+12:surfaceY;
    return Math.max(surfaceY-8,Math.min(surfaceY+10,top));
  });
  const startY=surfaceY-12,endY=surfaceY-BREAD_HEIGHT*.72;
  return {x,startY,endY,surfaceY,lip,width:BREAD_WIDTH,height:BREAD_HEIGHT,duration:BREAD_PEEK.rise};
}

export function breadPeekPose(elapsed){
  const t=Math.max(0,elapsed);let cursor=BREAD_PEEK.wait;
  if(t<cursor)return {phase:'waiting',reveal:0,yaw:0,angle:0};
  if(t<cursor+BREAD_PEEK.rise)return {phase:'rising',reveal:breadRise((t-cursor)/BREAD_PEEK.rise),yaw:0,angle:0};
  cursor+=BREAD_PEEK.rise;
  for(const [seconds,from,to] of [[BREAD_PEEK.front,0,0],[BREAD_PEEK.left,0,-1],[BREAD_PEEK.leftHold,-1,-1],[BREAD_PEEK.right,-1,1],[BREAD_PEEK.rightHold,1,1],[BREAD_PEEK.center,1,0],[BREAD_PEEK.pause,0,0]]){
    if(t<cursor+seconds){const yaw=from+(to-from)*breadRise((t-cursor)/seconds);return {phase:'looking',reveal:1,yaw,angle:yaw*.035};}
    cursor+=seconds;
  }
  if(t<cursor+BREAD_PEEK.retreat)return {phase:'retreating',reveal:1-breadRise((t-cursor)/BREAD_PEEK.retreat),yaw:0,angle:0};
  return {phase:'hidden',reveal:0,yaw:0,angle:0};
}

// Only the head above the heap lip is solid. A buried sprite must not spawn a
// full collider inside hundreds of pieces and explode the settled pile.
export function clipBreadHull(hull,depth){
  const result=[];
  for(let i=0;i<hull.length;i+=2){
    const j=(i+2)%hull.length,ax=hull[i],ay=hull[i+1],bx=hull[j],by=hull[j+1],a=ay<=depth,b=by<=depth;
    if(a)result.push(ax,ay);
    if(a!==b){const t=(depth-ay)/(by-ay);result.push(ax+(bx-ax)*t,depth);}
  }
  const points=convexHull(Array.from({length:result.length/2},(_,i)=>result.slice(i*2,i*2+2)));
  return points.length>=3?points.flat():[];
}
