import {initPhysics,GlyphWorld} from './physics-core.mjs';

let simulation=null;
const ready=initPhysics();
self.onmessage=async({data})=>{
  const {id,type,...args}=data;
  try{
    await ready;
    if(type==='save'){
      const saved=simulation?.save();if(!saved)throw Error('No pile to save');
      self.postMessage({id,saved},[saved.bytes.buffer]);return;
    }
    if(type==='restore'){
      const restored=GlyphWorld.restore(args.saved,args.cells);simulation?.destroy();simulation=restored;
    }
    if(type==='create'){simulation?.destroy();simulation=new GlyphWorld(args.cells,args.width,args.height,{held:args.held});}
    if(type==='step'){if(args.brush)simulation?.brush(args.brush);if(args.drag)simulation?.moveDrag(args.drag);simulation?.step(args.seconds);}
    if(type==='drag-start')simulation?.startDrag(args);
    if(type==='drag-end')simulation?.endDrag(args);
    if(type==='take')simulation?.take(args.indices);
    if(type==='release')simulation?.release(args.indices);
    if(type==='put')simulation?.put(args.entries);
    if(type==='resize')simulation?.resize(args.width,args.height);
    if(type==='bread-add')simulation?.addBread(args);
    if(type==='bread-remove')simulation?.removeBread(args.token);
    if(type==='settle')for(let i=0;i<360;i++){simulation?.step(1/60);if(i%30===29){const state=simulation.snapshot();if(!state.awake||(i>120&&state.maxSpeed<2&&state.maxSpin<.2))break;}}
    if(type==='destroy'){simulation?.destroy();simulation=null;}
    const state=simulation?.snapshot(args.buffer);
    if(state)self.postMessage({id,...state},[state.values.buffer]);else self.postMessage({id,ready:true});
  }catch(error){self.postMessage({id,error:String(error.message??error)});}
};
