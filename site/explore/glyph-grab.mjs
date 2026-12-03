const controls='a,button,input,textarea,select,video,audio,[contenteditable],.explore-content,.studio-topbar';

// The canvas stays pointer-transparent. Only the exposed heap owns touch
// gestures; the HTML results above it retain their native scrolling and links.
export class GlyphGrab{
  constructor(pile){
    this.pile=pile;this.serial=0;
    const {doc,win,lifecycle}=pile,signal=lifecycle.signal;
    this.zone=doc.createElement('div');this.zone.className='explore-pile-grab';
    this.zone.setAttribute('aria-hidden','true');this.zone.hidden=true;doc.body.append(this.zone);
    doc.addEventListener?.('pointerdown',event=>this.start(event),{signal});
    doc.addEventListener?.('pointermove',event=>this.move(event),{signal,passive:true});
    doc.addEventListener?.('pointerup',event=>this.finish(event),{signal});
    doc.addEventListener?.('pointercancel',event=>this.finish(event,true),{signal});
    this.zone.addEventListener?.('lostpointercapture',event=>this.finish(event,true),{signal});
    doc.addEventListener?.('keydown',event=>{if(event.key==='Escape')this.cancel();},{signal});
    win.addEventListener?.('blur',()=>this.cancel(),{signal});
  }
  allowed(){
    const p=this.pile;
    return p.visible&&p.values?.length&&p.available&&!p.destroyed&&!p.doc.hidden&&!p.crumbMode&&!p.frame&&!p.readingFrame&&!p.cameoActive
      &&!p.reduced?.matches&&p.doc.body.dataset?.explore==='open';
  }
  sync(){
    if(!this.allowed()){this.cancel(false);this.zone.hidden=true;return;}
    this.zone.hidden=false;
    const p=this.pile,top=Math.min(p.height-44,Math.max(p.height*.55,p.materialTop+p.viewOffset-20));
    this.zone.style?.setProperty('top',`${top}px`);
  }
  pick(x,y){
    const p=this.pile,candidates=[];
    p.cells.forEach((cell,index)=>{
      if(p.overrides.has(index)||p.borrowed.some(letter=>letter.index===index))return;
      const distance=Math.hypot(p.values[index*3]-x,p.values[index*3+1]-y);
      if(distance<=30)candidates.push({index,distance});
    });
    return candidates.sort((a,b)=>a.distance-b.distance).slice(0,12).map(p=>p.index);
  }
  point(event){return {x:event.clientX,y:event.clientY-this.pile.viewOffset,t:event.timeStamp};}
  start(event){
    if(this.active||event.isPrimary===false||event.button!==0||!this.allowed()||event.target?.closest?.(controls))return;
    if(event.pointerType!=='mouse'&&event.target!==this.zone)return;
    const point=this.point(event),indices=this.pick(point.x,point.y);if(!indices.length)return;
    event.preventDefault();this.pile.resetBrush();
    const active=this.active={id:event.pointerId,token:++this.serial,indices,...point,anchor:point,samples:[point],ready:false};
    this.pile.canvas.dataset.grabbing=String(indices.length);this.zone.dataset.grabbing='true';
    try{this.zone.setPointerCapture?.(event.pointerId);}catch{}
    void this.begin(active);
  }
  async begin(active){
    const p=this.pile;
    try{
      await p.ensurePhysics();
      if(this.active!==active||!this.allowed()||!p.worldReady){if(this.active===active)this.cancel(false);return;}
      // Start in the restored world with the original grab anchor, even if
      // the hand moved while the solver was loading.
      active.sent=true;
      await p.physics.request('drag-start',{token:active.token,indices:active.indices,x:active.anchor.x,y:active.anchor.y});
      if(this.active!==active)return;
      active.ready=true;p.runSimulation();
    }catch{if(this.active===active)this.cancel(false);}
  }
  move(event){
    const active=this.active;if(!active||event.pointerId!==active.id)return;
    if(!this.allowed()||(event.pointerType==='mouse'&&!(event.buttons&1))){this.cancel();return;}
    const point=this.point(event);if(![point.x,point.y,point.t].every(Number.isFinite))return;
    Object.assign(active,point);active.samples.push(point);
    active.samples=active.samples.filter(sample=>point.t-sample.t<=80).slice(-20);
    if(active.ready)this.pile.runSimulation();
  }
  target(){const a=this.active;return a?.ready?{token:a.token,x:a.x,y:a.y}:null;}
  finish(event,cancelled=false){
    const active=this.active;if(!active||event.pointerId!==active.id)return;
    let vx=0,vy=0;
    if(!cancelled&&this.allowed()){
      const end=this.point(event),samples=active.samples.filter(sample=>end.t-sample.t<=80);
      const first=samples[0],dt=first?(end.t-first.t)/1000:0;
      if(dt>=.008){vx=(end.x-first.x)/dt;vy=(end.y-first.y)/dt;}
    }
    this.end(vx,vy,true);
  }
  cancel(resume=true){this.end(0,0,resume);}
  end(vx,vy,resume){
    const active=this.active;if(!active)return;
    this.active=null;delete this.pile.canvas.dataset.grabbing;delete this.zone.dataset.grabbing;
    this.pile.resetBrush();
    try{this.zone.releasePointerCapture?.(active.id);}catch{}
    if(active.sent){
      const p=this.pile;
      void p.physics.request('drag-end',{token:active.token,vx,vy}).then(()=>{
        if(resume&&this.allowed())p.runSimulation();
      }).catch(()=>{});
    }
  }
  destroy(){this.cancel(false);this.zone.remove();}
}
