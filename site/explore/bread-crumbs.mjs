export const CRUMBLE_CLICKS=5;
export const CRUMB_CLUSTER_SIZE=12;

// The native occupied rows supply the silhouette, including the quiet empty
// areas inside the toast. A rectangular canvas hit area would include the page.
export function looseGlyphAt(cells,loose,point){
  let left=Infinity,right=-Infinity;
  for(const cell of cells){
    const top=cell.y-cell.cy*cell.scaleY,height=cell.sh*cell.scaleY;
    if(point.y>=top-6&&point.y<=top+height+6){
      const x=cell.x-cell.cx*cell.scaleX;
      left=Math.min(left,x);right=Math.max(right,x+cell.sw*cell.scaleX);
    }
  }
  if(point.x<left-6||point.x>right+6)return -1;
  let nearest=-1,distance=Infinity;
  cells.forEach((cell,index)=>{
    if(loose.has(index))return;
    const d=(cell.x-point.x)**2+(cell.y-point.y)**2;
    if(d<distance){nearest=index;distance=d;}
  });
  return nearest;
}

export function looseClusterAt(cells,loose,point){
  const seed=looseGlyphAt(cells,loose,point);if(seed<0)return [];
  const center=cells[seed],radius=Math.max(center.sw*center.scaleX,center.sh*center.scaleY)*5;
  // Stay around the nearest piece of actual ink when a tap lands in the open
  // toast interior. Sparse edges produce smaller clusters, never remote holes.
  return cells.map((cell,index)=>({index,distance:(cell.x-center.x)**2+(cell.y-center.y)**2}))
    .filter(item=>!loose.has(item.index)&&item.distance<=radius*radius)
    .sort((a,b)=>a.distance-b.distance||a.index-b.index)
    .slice(0,CRUMB_CLUSTER_SIZE).map(item=>item.index);
}

export function crumbClip(cells,indices,box){
  const rectangle=(x,y,w,h)=>`M${x} ${y}h${w}v${h}h${-w}Z`;
  let path=rectangle(0,0,box.width,box.height);
  for(const index of indices){
    const cell=cells[index];
    path+=rectangle(cell.x-cell.cx*cell.scaleX-box.left,cell.y-cell.cy*cell.scaleY-box.top,cell.sw*cell.scaleX,cell.sh*cell.scaleY);
  }
  return `path(evenodd,"${path}")`;
}

// One queue preserves rapid taps. Navigation invalidates queued input and waits
// for the in-flight capture/release before taking ownership of the same world.
export class BreadCrumbs{
  constructor({pile,ground,onCollapse,reduced,win=window,doc=document}){
    Object.assign(this,{pile,ground,onCollapse,reduced,win,doc});
    this.active=true;this.serial=0;this.queue=Promise.resolve();this.count=0;
    this.initialClip=ground.style.clipPath;
  }
  drop(point){
    if(!this.active)return Promise.resolve(false);
    const serial=this.serial;
    const task=this.queue.then(async()=>{
      if(!this.active||serial!==this.serial)return false;
      if(!this.pile.crumbMode&&!await this.pile.capture('crumb',{held:true}))return false;
      if(!this.active||serial!==this.serial)return false;
      // Keyboard activation chooses a visible upper-body cluster.
      const target=point??this.pile.cells.find(cell=>cell.y>this.win.innerHeight*.3&&cell.y<this.win.innerHeight*.55)??this.pile.cells[0];
      if(!target)return false;
      const indices=looseClusterAt(this.pile.cells,this.pile.loose,target);if(!indices.length)return false;
      if(!await this.pile.loosen(indices,this.reduced.matches))return false;
      if(!this.active||serial!==this.serial)return false;
      this.ground.style.clipPath=crumbClip(this.pile.cells,this.pile.loose,this.ground.getBoundingClientRect());
      this.count++;this.ground.dataset.crumbCount=String(this.count);this.onProgress?.(this.count);
      if(this.count>=CRUMBLE_CLICKS){this.active=false;void this.onCollapse();}
      return true;
    });
    this.queue=task.catch(()=>false);return this.queue;
  }
  async handoff(){this.active=false;this.serial++;await this.queue;return !!this.pile.crumbMode;}
  clearMask(){this.ground.style.clipPath=this.initialClip;}
  reset(){
    this.active=false;const serial=++this.serial;this.clearMask();
    this.queue=this.queue.then(()=>this.pile.discardCrumbs()).catch(()=>{}).then(()=>{
      if(serial!==this.serial)return;
      this.count=0;delete this.ground.dataset.crumbCount;this.active=true;this.onProgress?.(0);
    });
    return this.queue;
  }
  destroy(){this.active=false;this.serial++;this.clearMask();delete this.ground.dataset.crumbCount;}
}

export function startBreadCrumbs({pile,ground,onCollapse,reduced,win=window,doc=document}){
  const crumbs=new BreadCrumbs({pile,ground,onCollapse,reduced,win,doc}),abort=new AbortController(),signal=abort.signal;
  const trigger=doc.createElement('button');trigger.type='button';trigger.className='bread-crumb-trigger';trigger.setAttribute('aria-label','Crumble a few characters from Bread');
  trigger.setAttribute('aria-describedby','bread-crumb-instructions');
  const instructions=doc.createElement('p');instructions.id='bread-crumb-instructions';instructions.className='visually-hidden';
  instructions.textContent=`Each press loosens a few characters. After ${CRUMBLE_CLICKS} presses, Bread crumbles to reveal my work and ideas. Use The work or About me to open them right away.`;
  const status=doc.createElement('p');status.className='visually-hidden';status.setAttribute('role','status');
  const intro=doc.querySelector('.intro');intro.before(trigger,instructions,status);
  crumbs.onProgress=count=>{status.textContent=count?`${count} of ${CRUMBLE_CLICKS} presses.`:'';};
  let pointer=null;
  const blocked=target=>target.closest('a,button,input,select,textarea,summary,video,.studio-topbar,footer,[contenteditable=true]');
  const overCopy=point=>{
    for(const element of doc.querySelectorAll('#intro-title,.intro-deck')){
      const walker=doc.createTreeWalker(element,4);let node;
      while((node=walker.nextNode())){
        if(!node.textContent.trim())continue;
        const range=doc.createRange();range.selectNodeContents(node);
        for(const box of range.getClientRects())if(point.x>=box.left&&point.x<=box.right&&point.y>=box.top&&point.y<=box.bottom)return true;
      }
    }
    return false;
  };
  doc.addEventListener('pointerdown',event=>{
    if(!event.isPrimary){if(pointer)pointer.moved=true;return;}
    pointer=event.button===0?{id:event.pointerId,x:event.clientX,y:event.clientY,scroll:win.scrollY,moved:false,type:event.pointerType}:null;
  },{passive:true,signal});
  doc.addEventListener('pointermove',event=>{if(pointer&&pointer.id===event.pointerId&&Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y)>8)pointer.moved=true;},{passive:true,signal});
  doc.addEventListener('pointercancel',()=>{pointer=null;},{passive:true,signal});
  doc.addEventListener('click',event=>{
    if(event.target===trigger&&event.detail===0){void crumbs.drop();return;}
    const press=pointer;pointer=null;
    if(!press||press.moved||Math.abs(win.scrollY-press.scroll)>4||event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||blocked(event.target)||doc.getSelection()?.isCollapsed===false)return;
    const point={x:event.clientX,y:event.clientY};
    if(!overCopy(point))void crumbs.drop(point).then(accepted=>{
      if(accepted&&press.type==='touch'){try{win.navigator?.vibrate?.(10);}catch{ /* Haptics are optional. */ }}
    });
  },{signal});
  const handoff=crumbs.handoff.bind(crumbs),reset=crumbs.reset.bind(crumbs),destroy=crumbs.destroy.bind(crumbs);
  let whisperTimer=0,whispered=false;
  const clearWhisper=()=>{win.clearTimeout(whisperTimer);whisperTimer=0;};
  const scheduleWhisper=()=>{
    clearWhisper();
    if(whispered||!crumbs.active||reduced.matches||!win.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches)return;
    whisperTimer=win.setTimeout(async()=>{
      whisperTimer=0;if(whispered||!crumbs.active||crumbs.count>0||doc.hidden||reduced.matches)return;
      whispered=true;
      if(!pile.crumbMode&&!await pile.capture('whisper',{held:true}))return;
      if(!crumbs.active||crumbs.count>0)return;
      const seed=pile.cells.find(cell=>cell.y>win.innerHeight*.28&&cell.y<win.innerHeight*.5);
      if(!seed)return;
      const cluster=looseClusterAt(pile.cells,pile.loose,seed).slice(0,3);
      if(cluster.length&&await pile.loosen(cluster,false)&&crumbs.active){
        ground.style.clipPath=crumbClip(pile.cells,pile.loose,ground.getBoundingClientRect());
      }
    },4200);
  };
  if(ground)ground.dataset.crumbInteractive='true';
  scheduleWhisper();
  crumbs.handoff=()=>{clearWhisper();if(ground)delete ground.dataset.crumbInteractive;trigger.hidden=true;instructions.hidden=true;status.hidden=true;status.textContent='';return handoff();};
  crumbs.reset=async()=>{clearWhisper();await reset();if(crumbs.active){if(ground)ground.dataset.crumbInteractive='true';trigger.hidden=false;instructions.hidden=false;status.hidden=false;}};
  crumbs.destroy=()=>{clearWhisper();if(ground)delete ground.dataset.crumbInteractive;destroy();abort.abort();trigger.remove();instructions.remove();status.remove();};
  return crumbs;
}
