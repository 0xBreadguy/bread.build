import {loadBreadIllustration,drawBreadIllustration} from './bread-illustration.mjs';
import {normalizeQuery} from './search.mjs';
import {BREAD_WIDTH,BREAD_HEIGHT,BREAD_READING_RESERVE,BREAD_PEEK_SECONDS,breadPeekPose,breadPlacement,breadSilhouette} from './bread-emergence.mjs';

export const isBreadQuery=value=>normalizeQuery(value).toLowerCase().includes('bread');
const SAMPLE=48;

// Physics owns the peek when ready. Deferred physics uses the same finite pose
// sequence visually; it never attaches a late body or waits for search results.
export class BreadCameo{
  constructor({win,doc,pile,controller}){
    Object.assign(this,{win,doc,pile,controller});this.serial=0;this.intent=false;this.visible=false;this.token=null;
    this.canvas=doc.createElement('canvas');this.canvas.className='explore-bread-cameo';this.canvas.hidden=true;this.canvas.setAttribute('aria-hidden','true');doc.body.append(this.canvas);
    this.pen=this.canvas.getContext('2d');this.lifecycle=new AbortController();
    this.receive=pose=>{if(pose.token===this.token&&this.canvas.dataset.mode==='physical')this.paint(pose);};
    this.fail=()=>{if(this.visible&&this.canvas.dataset.mode==='physical')this.finish();};
    pile.onBreadPose=this.receive;pile.onBreadFailure=this.fail;
    doc.addEventListener('visibilitychange',()=>{if(doc.hidden)this.settle();},{signal:this.lifecycle.signal});
    win.addEventListener?.('pagehide',()=>this.settle(),{signal:this.lifecycle.signal});
    this.resize();
  }
  get reserve(){return this.intent&&this.win.innerWidth<1000?BREAD_READING_RESERVE:0;}
  setQuery(query){this.intent=isBreadQuery(query);}
  placement(){return breadPlacement(this.win.innerWidth,this.win.innerHeight,this.pile.viewOffset??0,this.pile);}
  stillPose(){const {x,endY}=this.anchor??this.placement();return {token:this.token,x,y:endY,phase:'still',progress:1,yaw:0,angle:0};}
  resize(){
    const ratio=Math.min(2,this.win.devicePixelRatio||1);this.canvas.width=Math.round(BREAD_WIDTH*ratio);this.canvas.height=Math.round(BREAD_HEIGHT*ratio);
    this.pen?.setTransform(ratio,0,0,ratio,0,0);
    // Resizing ends this discovery instead of leaving a stranded head or replay.
    // A query still waiting for heap material can use the new dimensions;
    // an already reserved patch is invalidated even if its image is loading.
    if(this.visible||this.anchor)this.finish();
  }
  async load(){
    if(!this.loading)this.loading=loadBreadIllustration(this.win).then(image=>{
      const sample=this.doc.createElement('canvas');sample.width=SAMPLE;sample.height=SAMPLE;
      const pen=sample.getContext('2d',{willReadFrequently:true});
      if(!pen)return {image,hulls:[]};
      const slot=image.naturalWidth/5;pen.drawImage(image,slot*2,0,slot,image.naturalHeight,0,0,SAMPLE,SAMPLE);
      const hulls=breadSilhouette(pen.getImageData(0,0,SAMPLE,SAMPLE).data,SAMPLE,SAMPLE);
      return {image,hulls};
    }).catch(()=>({image:null,hulls:[]}));
    const result=await this.loading;this.image=result.image;this.hulls=result.hulls;return result;
  }
  finish(){
    const token=this.token;this.serial++;this.token=null;this.visible=false;this.anchor=null;
    if(this.frame)this.win.cancelAnimationFrame(this.frame);this.frame=0;
    this.pile.releaseBread?.(token);
    this.canvas.hidden=true;this.canvas.dataset.visible='false';this.canvas.dataset.state='hidden';this.pen?.clearRect(0,0,BREAD_WIDTH,BREAD_HEIGHT);
    void Promise.resolve(this.pile.clearBread?.(token)).then(()=>{
      if(this.token==null&&!this.disposed&&this.pile.reading)void this.pile.setReading?.(true,this.pile.reduced?.matches);
    });
  }
  cancel(){this.finish();this.intent=false;}
  async play(reduced=false){
    const serial=++this.serial;this.token=serial;
    if(!this.intent||!this.pen)return;
    const loading=this.load();
    await this.pile.showing;
    if(serial!==this.serial||this.disposed||!this.intent||this.doc.hidden)return;
    // Establish the reading camera immediately, then keep this patch intact
    // while independent search fetching and text assembly continue.
    await this.pile.setReading?.(true,true);
    if(serial!==this.serial||this.disposed||!this.intent||this.doc.hidden)return;
    this.anchor=this.placement();this.pile.reserveBread?.(serial,this.anchor);
    const {image}=await loading;
    if(serial!==this.serial||this.disposed||!this.intent)return;
    if(!image||this.doc.hidden){this.finish();return;}
    this.visible=true;this.canvas.hidden=false;this.canvas.dataset.visible='true';
    this.canvas.dataset.mode='physical';
    if(reduced||this.pile.reduced?.matches){this.canvas.dataset.mode='static';this.paint(this.stillPose());return;}
    const token=this.token,physical=this.pile.worldReady&&this.hulls?.length&&await this.pile.emergeBread?.({...this.anchor,hulls:this.hulls,token});
    if(serial!==this.serial||this.disposed||!this.visible)return;
    if(!physical)this.playVisual(serial);
  }
  playVisual(token){
    this.canvas.dataset.mode='visual';let start=null;
    const tick=time=>{
      this.frame=0;if(token!==this.token||this.disposed||!this.visible)return;
      if(this.doc.hidden){this.finish();return;}
      start??=time;const elapsed=(time-start)/1000,pose=breadPeekPose(elapsed);
      this.paint({...pose,token,x:this.anchor.x,y:this.anchor.startY+(this.anchor.endY-this.anchor.startY)*pose.reveal,progress:Math.min(1,elapsed/BREAD_PEEK_SECONDS)});
      if(this.visible)this.frame=this.win.requestAnimationFrame(tick);
    };
    this.frame=this.win.requestAnimationFrame(tick);
  }
  paint(pose){
    if(!this.visible||!this.pen||!this.image||pose?.token!==this.token)return;
    if(pose.phase==='hidden'){this.finish();return;}
    this.pose=pose;
    const {pen,anchor}=this,lip=anchor.lip;
    this.canvas.style.transform=`translate(${pose.x}px,${pose.y+(this.pile.viewOffset??0)}px)`;
    this.canvas.dataset.state=pose.phase;this.canvas.dataset.progress=pose.progress.toFixed(2);this.canvas.dataset.yaw=(pose.yaw??0).toFixed(2);
    pen.clearRect(0,0,BREAD_WIDTH,BREAD_HEIGHT);pen.save();pen.beginPath();pen.moveTo(0,0);pen.lineTo(BREAD_WIDTH,0);
    for(let i=lip.length-1;i>=0;i--)pen.lineTo(i*BREAD_WIDTH/(lip.length-1),Math.max(0,Math.min(BREAD_HEIGHT,lip[i]-pose.y)));
    pen.closePath();pen.clip();
    const pivotX=BREAD_WIDTH/2,pivotY=BREAD_HEIGHT*.72;
    pen.translate(pivotX,pivotY);pen.rotate(pose.angle??0);pen.translate(-pivotX,-pivotY);
    drawBreadIllustration(pen,this.image,pose.yaw??0);pen.restore();
  }
  settle(){if(this.token!=null)this.finish();}
  destroy(){
    this.disposed=true;this.cancel();this.lifecycle.abort();
    if(this.pile.onBreadPose===this.receive)this.pile.onBreadPose=null;
    if(this.pile.onBreadFailure===this.fail)this.pile.onBreadFailure=null;
    this.canvas.remove();
  }
}
