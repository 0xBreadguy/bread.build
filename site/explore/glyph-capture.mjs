// Read the native grid once. The original pixels, including antialiasing and
// shading, become each sprite. No character recognition or replacement ramp.
export function convexHull(points){
  const sorted=[...new Map(points.map(p=>[`${p[0]},${p[1]}`,p])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  if(sorted.length<3)return sorted;
  const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const half=values=>{const result=[];for(const p of values){while(result.length>1&&cross(result.at(-2),result.at(-1),p)<=0)result.pop();result.push(p);}return result;};
  return [...half(sorted).slice(0,-1),...half([...sorted].reverse()).slice(0,-1)];
}

export function extractGlyphs(pixels,width,height,{cellWidth=12,cellHeight=12,scaleX=1,scaleY=scaleX,left=0,top=0}={}){
  const cells=[];
  for(let sy=0;sy<height;sy+=cellHeight)for(let sx=0;sx<width;sx+=cellWidth){
    const sw=Math.min(cellWidth,width-sx),sh=Math.min(cellHeight,height-sy);
    let maxAlpha=0,minX=sw,minY=sh,maxX=-1,maxY=-1;
    for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
      const alpha=pixels[((sy+y)*width+sx+x)*4+3];
      if(alpha>0){maxAlpha=Math.max(maxAlpha,alpha);minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
    }
    if(maxAlpha<2)continue;
    const cx=(minX+maxX+1)/2,cy=(minY+maxY+1)/2,points=[];
    const threshold=Math.max(2,maxAlpha*.28);
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++)if(pixels[((sy+y)*width+sx+x)*4+3]>=threshold){
      for(const [dx,dy]of [[0,0],[1,0],[1,1],[0,1]])points.push([(x+dx-cx)*scaleX,(y+dy-cy)*scaleY]);
    }
    const hull=convexHull(points);
    cells.push({sx,sy,sw,sh,cx,cy,x:left+(sx+cx)*scaleX,y:top+(sy+cy)*scaleY,
      scaleX,scaleY,w:(maxX-minX+1)*scaleX,h:(maxY-minY+1)*scaleY,hull:hull.flat()});
  }
  return cells;
}
