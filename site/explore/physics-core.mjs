import RAPIER from '../vendor/rapier2d-0.21.0.mjs';
import {breadPeekPose,clipBreadHull,BREAD_PEEK_SECONDS} from './bread-emergence.mjs';

let ready;
export const initPhysics=()=>ready??=(async()=>{
  const url=new URL('../vendor/rapier2d-0.21.0.wasm',import.meta.url);
  const input=typeof process!=='undefined'&&process.versions?.node?(await import('node:fs/promises')).readFile(url):url;
  await RAPIER.init(await input);
})();
export const PHYSICS_STEP=1/120;

export class GlyphWorld{
  constructor(cells,width,height,{held=false}={}){
    this.cells=cells;this.width=width;this.height=height;this.elapsed=0;this.accumulator=0;this.pushCount=0;
    this.world=new RAPIER.World({x:0,y:1100});this.world.lengthUnit=12;
    this.world.timestep=PHYSICS_STEP;this.world.numSolverIterations=6;
    this.world.integrationParameters.normalizedAllowedLinearError=.0005;
    this.bodies=cells.map(cell=>{
      const body=this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(cell.x,cell.y)
        .setLinearDamping(.08).setAngularDamping(3).setCanSleep(true).setCcdEnabled(true));
      const shape=cell.hull?.length>=6?RAPIER.ColliderDesc.convexHull(new Float32Array(cell.hull)):RAPIER.ColliderDesc.cuboid(Math.max(.4,cell.w/2),Math.max(.4,cell.h/2));
      this.world.createCollider(shape.setFriction(.72).setRestitution(.025).setDensity(1),body);
      if(held)body.setEnabled(false);
      return body;
    });
    this.walls=[];this.bounds(width,height);
  }
  save(){
    if(this.bread||this.drag||this.bodies.some(body=>!body.isEnabled()))throw Error('Pile is in use');
    return {version:1,bytes:this.world.takeSnapshot(),bodies:this.bodies.map(body=>body.handle),walls:this.walls.map(wall=>wall.handle),
      width:this.width,height:this.height,elapsed:this.elapsed,accumulator:this.accumulator,pushCount:this.pushCount};
  }
  static restore(saved,cells){
    if(saved?.version!==1||!(saved.bytes instanceof Uint8Array)||saved.bodies?.length!==cells.length||saved.walls?.length!==3)throw Error('Invalid pile snapshot');
    const world=RAPIER.World.restoreSnapshot(saved.bytes);if(!world)throw Error('Unable to restore pile');
    try{
      const pile=Object.assign(Object.create(GlyphWorld.prototype),{world,cells,width:saved.width,height:saved.height,elapsed:saved.elapsed,accumulator:saved.accumulator,pushCount:saved.pushCount});
      pile.bodies=saved.bodies.map(handle=>world.getRigidBody(handle));pile.walls=saved.walls.map(handle=>world.getCollider(handle));
      if(pile.bodies.some(body=>!body||!body.isEnabled())||pile.walls.some(wall=>!wall))throw Error('Incomplete pile snapshot');
      return pile;
    }catch(error){world.free();throw error;}
  }
  bounds(width,height){
    this.width=width;this.height=height;
    for(const collider of this.walls)this.world.removeCollider(collider,true);
    this.walls=[
      RAPIER.ColliderDesc.cuboid(width/2+40,20).setTranslation(width/2,height+20-3),
      RAPIER.ColliderDesc.cuboid(20,height*2).setTranslation(-20,height/2),
      RAPIER.ColliderDesc.cuboid(20,height*2).setTranslation(width+20,height/2),
    ].map(shape=>this.world.createCollider(shape.setFriction(.8).setRestitution(.02)));
  }
  step(seconds){
    this.accumulator+=Math.min(.05,Math.max(0,seconds));
    while(this.accumulator>=PHYSICS_STEP){
      this.advanceBread();this.advanceDrag();this.world.step();
      this.accumulator-=PHYSICS_STEP;this.elapsed+=PHYSICS_STEP;
    }
  }
  addBread({token,x,startY,endY,surfaceY,width,height,hulls}){
    if(![x,startY,endY,surfaceY,width,height].every(Number.isFinite)||width<=0||height<=0||!hulls?.length)throw Error('Invalid Bread body');
    this.removeBread();
    for(const hull of hulls)if(hull.length<6||hull.length>256||!hull.every(Number.isFinite))throw Error('Invalid Bread silhouette');
    const pivot={x:width/2,y:height*.72},body=this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x+pivot.x,startY+pivot.y));
    this.bread={token,body,x,startY,endY,surfaceY,width,height,pivot,hull:hulls[0],time:0,pose:breadPeekPose(0)};
    this.updateBreadCollider();
  }
  updateBreadCollider(){
    const bread=this.bread;if(!bread)return;
    const y=bread.startY+(bread.endY-bread.startY)*bread.pose.reveal;
    const depth=Math.round((bread.surfaceY-y)*4)/4;
    if(depth===bread.depth)return;bread.depth=depth;
    const hull=clipBreadHull(bread.hull,depth);
    if(hull.length<6){bread.collider?.setEnabled(false);return;}
    const local=hull.map((value,i)=>value-(i%2?bread.pivot.y:bread.pivot.x));
    const shape=RAPIER.ColliderDesc.convexHull(new Float32Array(local));
    if(!shape){bread.collider?.setEnabled(false);return;}
    if(bread.collider){bread.collider.setShape(shape.shape);bread.collider.setEnabled(true);}
    else bread.collider=this.world.createCollider(shape.setFriction(.12).setRestitution(0),bread.body);
  }
  advanceBread(){
    const bread=this.bread;if(!bread)return;
    bread.time+=PHYSICS_STEP;bread.pose=breadPeekPose(bread.time);
    if(bread.pose.phase==='hidden'){
      this.finishedBread={token:bread.token,x:bread.x,y:bread.startY,phase:'hidden',progress:1,yaw:0,angle:0};
      this.world.removeRigidBody(bread.body);this.bread=null;return;
    }
    const y=bread.startY+(bread.endY-bread.startY)*bread.pose.reveal;
    bread.body.setNextKinematicTranslation({x:bread.x+bread.pivot.x,y:y+bread.pivot.y});
    bread.body.setNextKinematicRotation(bread.pose.angle);this.updateBreadCollider();
  }
  removeBread(token){
    if(this.finishedBread&&(token===undefined||this.finishedBread.token===token))this.finishedBread=null;
    if(!this.bread||(token!==undefined&&this.bread.token!==token))return;
    this.world.removeRigidBody(this.bread.body);this.bread=null;
  }
  snapshot(buffer){
    const count=this.bodies.length,values=buffer?.byteLength===count*12?new Float32Array(buffer):new Float32Array(count*3);
    let awake=0,energy=0,maxSpeed=0,maxSpin=0;
    this.bodies.forEach((body,i)=>{
      const p=body.translation();values[i*3]=p.x;values[i*3+1]=p.y;values[i*3+2]=body.rotation();
      if(body.isEnabled()&&!body.isSleeping()){awake++;const v=body.linvel(),squared=v.x*v.x+v.y*v.y;energy+=squared;maxSpeed=Math.max(maxSpeed,Math.sqrt(squared));maxSpin=Math.max(maxSpin,Math.abs(body.angvel()));}
    });
    const active=this.bread,position=active?.body.translation();
    const bread=active?{token:active.token,x:position.x-active.pivot.x,y:position.y-active.pivot.y,width:active.width,height:active.height,
      ...active.pose,angle:active.body.rotation(),progress:Math.min(1,active.time/BREAD_PEEK_SECONDS)}:this.finishedBread??null;
    return {values,awake,elapsed:this.elapsed,speed:Math.sqrt(energy/Math.max(1,awake)),maxSpeed,maxSpin,pushCount:this.pushCount,bread};
  }
  brush({x,y,dx,dy}){
    if(![x,y,dx,dy].every(Number.isFinite))return;
    const travel=Math.hypot(dx,dy);if(travel<.25)return;
    // A soft, swept 36px brush. Limit long pointer jumps, mass-normalize the
    // impulse, and leave the existing contact solver responsible for the shove.
    const ux=dx/travel,uy=dy/travel,length=Math.min(60,travel),radius=36;
    const ax=x-ux*length,ay=y-uy*length;
    for(const body of this.bodies){
      if(!body.isEnabled())continue;
      const p=body.translation(),along=Math.max(0,Math.min(length,(p.x-ax)*ux+(p.y-ay)*uy));
      const rx=p.x-(ax+ux*along),ry=p.y-(ay+uy*along),distance=Math.hypot(rx,ry);
      if(distance>=radius)continue;
      const velocity=body.linvel();if(Math.hypot(velocity.x,velocity.y)>90)continue;
      const strength=Math.min(34,travel*.9)*(1-distance/radius)**2;
      const vx=Math.max(-55,Math.min(55,velocity.x+(ux*.75+rx/Math.max(1,distance)*.45)*strength));
      const vy=Math.max(-28,velocity.y+(uy*.35+ry/Math.max(1,distance)*.25)*strength);
      body.applyImpulse({x:(vx-velocity.x)*body.mass(),y:(vy-velocity.y)*body.mass()},true);this.pushCount++;
    }
  }
  startDrag({token,indices,x,y}){
    if(![x,y].every(Number.isFinite)||!Array.isArray(indices))return;
    this.endDrag();
    const entries=[...new Set(indices)].filter(i=>Number.isInteger(i)&&this.bodies[i]?.isEnabled()).slice(0,12).map(index=>{
      const body=this.bodies[index],p=body.translation();body.wakeUp();
      return {index,dx:p.x-x,dy:p.y-y};
    });
    if(entries.length)this.drag={token,entries,x,y};
  }
  moveDrag({token,x,y}){
    if(this.drag?.token!==token||![x,y].every(Number.isFinite))return;
    this.drag.x=x;this.drag.y=y;
  }
  advanceDrag(){
    if(!this.drag)return;
    for(const {index,dx,dy} of this.drag.entries){
      const body=this.bodies[index];if(!body.isEnabled())continue;
      const p=body.translation(),v=body.linvel(),cell=this.cells[index];
      const x=Math.max(cell.w/2,Math.min(this.width-cell.w/2,this.drag.x+dx));
      const y=Math.max(cell.h/2,Math.min(this.height-4-cell.h/2,this.drag.y+dy));
      // A damped physical spring: retain contacts while following the hand.
      // Counter gravity while held, and bound speed after long pointer jumps.
      let vx=v.x+((x-p.x)*240-v.x*30)*PHYSICS_STEP;
      let vy=v.y+((y-p.y)*240-v.y*30-1100)*PHYSICS_STEP;
      const limit=Math.min(1,1600/Math.max(1,Math.hypot(vx,vy)));
      body.setLinvel({x:vx*limit,y:vy*limit},true);
    }
  }
  endDrag({token,vx=0,vy=0}={}){
    if(!this.drag||(token!==undefined&&token!==this.drag.token))return;
    if(![vx,vy].every(Number.isFinite))vx=vy=0;
    const limit=Math.min(1,1400/Math.max(1,Math.hypot(vx,vy)));
    for(const {index,dy} of this.drag.entries){
      const body=this.bodies[index];body.setLinvel({x:vx*limit,y:vy*limit},true);
      body.setAngvel(Math.max(-6,Math.min(6,-vx*limit*dy*.0003)),true);
    }
    this.drag=null;
  }
  take(indices){if(this.drag?.entries.some(p=>indices.includes(p.index)))this.endDrag();for(const i of indices)this.bodies[i]?.setEnabled(false);}
  release(indices){for(const i of indices){const body=this.bodies[i];if(body&&!body.isEnabled()){body.setEnabled(true);body.wakeUp();}}}
  put(entries){for(const {index,x,y,angle=0}of entries){const body=this.bodies[index];if(!body)continue;body.setTranslation({x,y},false);body.setRotation(angle,false);body.setLinvel({x:0,y:0},false);body.setAngvel(0,false);body.setEnabled(true);body.wakeUp();}}
  resize(width,height){
    this.endDrag();this.removeBread();
    const dx=width/this.width,dy=height-this.height;
    this.bodies.forEach(body=>{const p=body.translation();body.setTranslation({x:Math.min(width-8,Math.max(8,p.x*dx)),y:p.y+dy},true);});
    this.bounds(width,height);
  }
  destroy(){this.world.free();}
}
