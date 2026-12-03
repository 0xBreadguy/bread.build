export class GlyphPhysics{
  constructor({win=window}={}){this.win=win;this.worker=null;this.serial=0;this.pending=new Map();this.disposed=false;}
  warm(){
    if(this.ready)return this.ready;
    this.worker=new this.win.Worker(new URL('./physics-worker.mjs',import.meta.url),{type:'module',name:'Bread glyph physics'});
    this.worker.onmessage=({data})=>{const job=this.pending.get(data.id);if(!job)return;this.pending.delete(data.id);this.win.clearTimeout(job.timer);data.error?job.reject(Error(data.error)):job.resolve(data);};
    this.worker.onerror=()=>this.fail(Error('Glyph physics unavailable'));
    this.ready=this.request('warm');return this.ready;
  }
  request(type,args={},transfer=[]){
    if(this.disposed)return Promise.reject(Error('Glyph physics disposed'));
    return new Promise((resolve,reject)=>{
      const id=++this.serial,timer=this.win.setTimeout(()=>{this.pending.delete(id);reject(Error('Glyph physics timed out'));},20000);
      this.pending.set(id,{resolve,reject,timer});
      this.worker.postMessage({id,type,...args},args.buffer?[args.buffer,...transfer]:transfer);
    });
  }
  fail(error){for(const job of this.pending.values()){this.win.clearTimeout(job.timer);job.reject(error);}this.pending.clear();}
  destroy(){this.disposed=true;this.worker?.terminate();this.fail(Error('Glyph physics disposed'));}
}
