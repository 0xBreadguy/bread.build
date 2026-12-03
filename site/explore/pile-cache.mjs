// Bump when portrait assets, capture geometry, collision rules or saved state change.
export const PILE_CACHE_VERSION='native-pile-2026-10-31-2';
const DATABASE='bread-glyph-piles',VISUALS='visuals',PHYSICS='physics',ENTRIES='entries',STORES=[VISUALS,PHYSICS,ENTRIES];
const MAX_BYTES=24*1024*1024,MAX_ENTRIES=8;
export const pileCacheKey=({width,height,dpr=1,settings,reduced=false,agent=''})=>JSON.stringify([PILE_CACHE_VERSION,width,height,dpr,settings,reduced,agent]);
const finiteArray=(values,length)=>values instanceof Float32Array&&values.length===length&&values.every(Number.isFinite);
function validVisual(record,key){
  if(!record||record.key!==key||record.version!==PILE_CACHE_VERSION||!Array.isArray(record.cells)||!record.cells.length||record.cells.length>12000)return false;
  const n=record.cells.length;
  return Number.isFinite(record.created)&&Number.isFinite(record.width)&&record.width>0&&Number.isFinite(record.height)&&record.height>0&&record.source instanceof Blob&&record.source.size>0&&record.source.size<MAX_BYTES
    &&finiteArray(record.home,n*3)&&finiteArray(record.values,n*3)&&record.opacity>0&&record.opacity<=1
    &&record.cells.every(cell=>['sx','sy','sw','sh','cx','cy','x','y','w','h','scaleX','scaleY'].every(key=>Number.isFinite(cell[key]))&&cell.sw>0&&cell.sh>0&&Array.isArray(cell.hull)&&cell.hull.length>=6&&cell.hull.every(Number.isFinite));
}
function validPhysics(saved,record){
  return !!saved&&saved.bytes instanceof Uint8Array&&saved.bytes.length>0&&saved.bytes.length<MAX_BYTES&&saved.version===1&&saved.width===record.width&&saved.height===record.height
    &&Number.isFinite(saved.elapsed)&&Number.isFinite(saved.accumulator)&&Array.isArray(saved.bodies)&&saved.bodies.length===record.cells.length&&saved.bodies.every(Number.isFinite)&&Array.isArray(saved.walls)&&saved.walls.length===3&&saved.walls.every(Number.isFinite);
}
export const validPile=(record,key)=>validVisual(record,key)&&(!record.physics||validPhysics(record.physics,record));
// Conservative payload estimate; browser-specific IndexedDB overhead is additional.
const pileBytes=record=>record.source.size+record.home.byteLength+record.values.byteLength+JSON.stringify(record.cells).length*2+2048
  +(record.physics?record.physics.bytes.byteLength+(record.physics.bodies.length+record.physics.walls.length)*8:0);
export class PileCache{
  constructor({indexedDB=globalThis.indexedDB,readTimeout=500,writeTimeout=10000,byteBudget=MAX_BYTES,maxEntries=MAX_ENTRIES,now=Date.now,name=DATABASE}={}){
    Object.assign(this,{indexedDB,readTimeout,writeTimeout,byteBudget,maxEntries,now,name});
  }
  async database(){
    if(!this.indexedDB)return null;
    // A slow open may outlive the first read's budget. Keep that connection
    // attempt so a later background write can still populate the cache.
    if(!this.opening)this.opening=new Promise(resolve=>{
      let request;
      try{
        request=this.indexedDB.open(this.name,2);
        request.onupgradeneeded=()=>{
          const db=request.result;
          // Old whole-record entries use a different material/schema version.
          if(db.objectStoreNames.contains('piles'))db.deleteObjectStore('piles');
          for(const name of STORES)if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:'key'});
        };
        request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();this.opening=null;};resolve(db);};
        request.onerror=()=>{this.opening=null;resolve(null);};
      }catch{resolve(null);}
    });
    return this.opening;
  }
  transact(mode,run,names=STORES){
    return new Promise(resolve=>{
      let transaction,result=null,done=false;
      const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value);};
      const timer=setTimeout(()=>{try{transaction?.abort();}catch{}finish(null);},mode==='readonly'?this.readTimeout:this.writeTimeout);
      this.database().then(db=>{
        if(done)return;
        if(!db){finish(null);return;}
        try{
          transaction=db.transaction(names,mode);const store=transaction.objectStore(names[0]);
          transaction.oncomplete=()=>finish(result);transaction.onerror=transaction.onabort=()=>finish(null);
          run(store,value=>{result=value;},transaction);
        }catch{finish(null);}
      }).catch(()=>finish(null));
    });
  }
  async read(key){
    const found=await this.transact('readonly',(store,result)=>{const request=store.get(key);request.onsuccess=()=>result({record:request.result});},[VISUALS]);
    const record=found?.record;
    if(validVisual(record,key)&&typeof record.revision==='string'&&typeof record.hasPhysics==='boolean'){
      this.lastReadReason='hit';return record;
    }
    this.lastReadReason=!found?'storage-unavailable':record?'invalid':'not-found';
    if(record)void this.remove(key,record.revision);return null;
  }
  async readPhysics(record){
    const saved=await this.transact('readonly',(store,result)=>{const request=store.get(record.key);request.onsuccess=()=>result(request.result);},[PHYSICS]);
    return saved?.revision===record.revision&&validPhysics(saved.physics,record)?saved.physics:null;
  }
  touch(record){
    return this.transact('readwrite',(store,result)=>{
      const request=store.get(record.key);
      request.onsuccess=()=>{const entry=request.result;if(entry?.revision===record.revision){store.put({...entry,accessed:this.now()});result(true);}};
    },[ENTRIES]);
  }
  async write(record){
    if(!validPile(record,record.key))return false;
    const bytes=pileBytes(record);if(bytes>this.byteBudget||this.maxEntries<1)return false;
    const revision=globalThis.crypto.randomUUID(),{physics,...visual}=record;
    return !!await this.transact('readwrite',(store,result,transaction)=>{
      const snapshots=transaction.objectStore(PHYSICS),entries=transaction.objectStore(ENTRIES);
      store.put({...visual,revision,hasPhysics:!!physics});
      if(physics)snapshots.put({key:record.key,revision,physics});else snapshots.delete(record.key);
      entries.put({key:record.key,revision,bytes,accessed:this.now()});
      // Enumerate only small metadata records, never clone every world/PNG.
      const request=entries.getAll();
      request.onsuccess=()=>{
        let total=0,count=0;
        const records=request.result.sort((a,b)=>b.accessed-a.accessed||Number(b.key===record.key)-Number(a.key===record.key));
        for(const entry of records){
          if(count<this.maxEntries&&total+entry.bytes<=this.byteBudget){total+=entry.bytes;count++;}
          else{store.delete(entry.key);snapshots.delete(entry.key);entries.delete(entry.key);}
        }
        result(true);
      };
    });
  }
  remove(key,revision){
    return this.transact('readwrite',(store,result,transaction)=>{
      const request=store.get(key);
      request.onsuccess=()=>{
        if(revision&&request.result?.revision!==revision)return;
        for(const name of STORES)transaction.objectStore(name).delete(key);result(true);
      };
    });
  }
}
export const canvasBlob=canvas=>new Promise(resolve=>{try{canvas.toBlob(resolve,'image/png');}catch{resolve(null);}});
export async function sourceCanvas(win,doc,blob){
  // Decode bytes directly: an img blob URL is blocked by the deployed img-src
  // policy even though the cached bytes originated from our own canvas.
  const bitmap=await win.createImageBitmap(blob);
  try{
    const canvas=doc.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
    const pen=canvas.getContext('2d');if(!pen)throw Error('Cached glyph material unavailable');pen.drawImage(bitmap,0,0);return canvas;
  }finally{bitmap.close();}
}
