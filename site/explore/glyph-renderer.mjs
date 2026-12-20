let engine;
export const warmGlyphRenderer=()=>engine??=import('../vendor/pixi-glyphs-8.22.0.mjs');

export class GlyphRenderer{
  constructor({win,doc,canvas}){this.win=win;this.doc=doc;this.canvas=canvas;this.cells=[];this.particles=[];this.textures=[];this.opacity=1;this.offsetY=0;}
  async init({software=false}={}){
    if(this.renderer||this.pen)return;
    if(software){this.pen=this.canvas.getContext('2d');this.resize();return;}
    try{
      this.pixi=await warmGlyphRenderer();if(this.disposed)return;const {WebGLRenderer,Container,ParticleContainer}=this.pixi;
      const renderer=new WebGLRenderer();
      await renderer.init({canvas:this.canvas,width:this.win.innerWidth,height:this.win.innerHeight,
        resolution:Math.min(2,this.win.devicePixelRatio||1),autoDensity:true,antialias:false,backgroundAlpha:0,roundPixels:false,powerPreference:'low-power'});
      if(this.disposed){renderer.destroy();return;}
      this.root=new Container();this.layer=new ParticleContainer({dynamicProperties:{position:true,rotation:true,color:true}});this.root.addChild(this.layer);
      this.renderer=renderer;
    }catch{
      this.renderer?.destroy();this.renderer=null;
      const replacement=this.doc.createElement('canvas');replacement.className=this.canvas.className;replacement.hidden=this.canvas.hidden;replacement.setAttribute('aria-hidden','true');
      this.canvas.replaceWith(replacement);this.canvas=replacement;this.pen=replacement.getContext('2d');
    }
    this.resize();
  }
  resize(){
    const width=this.win.innerWidth,height=this.win.innerHeight;
    if(this.renderer)this.renderer.resize(width,height);
    else if(this.pen){const ratio=Math.min(2,this.win.devicePixelRatio||1);this.canvas.width=Math.round(width*ratio);this.canvas.height=Math.round(height*ratio);this.pen.setTransform(ratio,0,0,ratio,0,0);}
  }
  setMaterial(source,cells,opacity){
    this.cells=cells;this.snapshot=source;this.opacity=opacity;
    if(!this.renderer)return;
    const previousTextures=this.textures,previousSource=this.textureSource;
    this.layer.removeParticles();this.textures=[];
    const {CanvasSource,Texture,Rectangle,Particle}=this.pixi;
    const gutter=2,slotW=Math.max(1,...cells.map(c=>c.sw))+gutter*2,slotH=Math.max(1,...cells.map(c=>c.sh))+gutter*2;
    const columns=Math.max(1,Math.floor(2048/slotW)),atlas=this.doc.createElement('canvas');
    atlas.width=columns*slotW;atlas.height=Math.max(slotH,Math.ceil(cells.length/columns)*slotH);
    const pen=atlas.getContext('2d');
    cells.forEach((cell,i)=>pen.drawImage(source,cell.sx,cell.sy,cell.sw,cell.sh,(i%columns)*slotW+gutter,Math.floor(i/columns)*slotH+gutter,cell.sw,cell.sh));
    this.atlas=atlas;this.textureSource=new CanvasSource({resource:atlas,scaleMode:'linear',autoGenerateMipmaps:false});
    this.particles=cells.map((cell,i)=>{
      const texture=new Texture({source:this.textureSource,frame:new Rectangle((i%columns)*slotW,Math.floor(i/columns)*slotH,cell.sw+gutter*2,cell.sh+gutter*2)});this.textures.push(texture);
      const particle=new Particle({texture,anchorX:(cell.cx+gutter)/(cell.sw+gutter*2),anchorY:(cell.cy+gutter)/(cell.sh+gutter*2),scaleX:cell.scaleX,scaleY:cell.scaleY,x:cell.x,y:cell.y});
      this.layer.addParticle(particle);return particle;
    });
    this.layer.texture=this.textures[0]??null;this.layer.update();
    this.renderer.render({container:this.root});
    for(const texture of previousTextures)texture.destroy();previousSource?.destroy();
  }
  draw(values,overrides=new Map()){
    if(!values)return;
    if(this.renderer){
      this.particles.forEach((particle,i)=>{const p=overrides.get(i);particle.x=p?.x??values[i*3];particle.y=p?.y??(values[i*3+1]+this.offsetY);particle.rotation=p?.angle??values[i*3+2];particle.alpha=this.visibleIndices&&!this.visibleIndices.has(i)?0:this.opacity*(p?.alpha??1);});
      this.renderer.render({container:this.root});return;
    }
    const pen=this.pen;if(!pen||!this.snapshot)return;
    pen.clearRect(0,0,this.win.innerWidth,this.win.innerHeight);
    this.cells.forEach((cell,i)=>{
      if(this.visibleIndices&&!this.visibleIndices.has(i))return;
      const p=overrides.get(i),alpha=this.opacity*(p?.alpha??1);if(alpha<=0)return;
      pen.save();pen.globalAlpha=alpha;pen.translate(p?.x??values[i*3],p?.y??(values[i*3+1]+this.offsetY));pen.rotate(p?.angle??values[i*3+2]);
      pen.drawImage(this.snapshot,cell.sx,cell.sy,cell.sw,cell.sh,-cell.cx*cell.scaleX,-cell.cy*cell.scaleY,cell.sw*cell.scaleX,cell.sh*cell.scaleY);pen.restore();
    });
  }
  retheme(ink){
    if(!/^#[\da-f]{6}$/i.test(ink))return;
    for(const canvas of [this.snapshot,this.atlas])if(canvas){const pen=canvas.getContext('2d');pen.globalCompositeOperation='source-in';pen.fillStyle=ink;pen.fillRect(0,0,canvas.width,canvas.height);pen.globalCompositeOperation='source-over';}
    this.textureSource?.update();
  }
  destroy(){this.disposed=true;this.root?.destroy({children:true});for(const texture of this.textures)texture.destroy();this.textureSource?.destroy();this.renderer?.destroy();this.canvas.remove();}
}
