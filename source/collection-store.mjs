import {originalMeshRevision,modelFormat,previewLimit,sourceLimit,libraryLimit} from './model-formats.mjs';
import {validatePart} from './part-recipe.mjs';
export const thumbnailVersion = 3;
export const collectionLimit = 100;
export const UNCATEGORIZED = 'default:uncategorized';
const legacyShelf = id => id === 'fruit' || id === 'objects';
const empty = () => ({version: 1, collections: [], models: []});
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id) && !legacyShelf(id);
const text = (s, max) => typeof s === 'string' && s.trim().length > 0 && s.length <= max;
export const validThumbnail = blob => blob instanceof Blob && blob.size > 0 && blob.size <= 256 * 1024 && ['image/png','image/jpeg','image/webp'].includes(blob.type);

const lengthUnits = new Set(['mm','cm','m','in']);
const validMeasurementUnits = settings => settings && (settings.assign==='' || lengthUnits.has(settings.assign)) && lengthUnits.has(settings.display);

// Records retain insertion order for "recently added"; browsing uses the per-shelf order.
export function orderedShelfModels(models,collectionId){
  return models.filter(model=>model.collectionId===collectionId).sort((a,b)=>
    (a.shelfOrder??Number.MAX_SAFE_INTEGER)-(b.shelfOrder??Number.MAX_SAFE_INTEGER));
}
export function validateState(state) {
  if (!state || state.version !== 1 || !Array.isArray(state.collections) || !Array.isArray(state.models) || state.collections.length > collectionLimit || state.models.length > 2000) throw Error('派库格式无效');
  const shelves = new Set([UNCATEGORIZED]);
  const collections = state.collections.map(c => {
    if (!validId(c.id) || shelves.has(c.id) || !text(c.name, 80)) throw Error('栏目格式无效');
    shelves.add(c.id);
    return {...c};
  });
  let bytes = 0;
  const ids = new Set();
  const models = state.models.map(model => {
    const collectionId = legacyShelf(model.collectionId) ? UNCATEGORIZED : model.collectionId;
    if (!validId(model.id) || ids.has(model.id) || !shelves.has(collectionId) || !text(model.name, 120) || !text(model.filename, 240) || !modelFormat(model.filename) || !(model.blob instanceof Blob) || !model.blob.size || model.blob.size > sourceLimit || typeof model.description !== 'string' || model.description.length > 2000) throw Error('模型格式无效');
    if(model.renamed!=null && typeof model.renamed!=='boolean')throw Error('模型格式无效');
    if(model.measurementUnits!=null && !validMeasurementUnits(model.measurementUnits))throw Error('模型测量单位无效');
    if(model.shelfOrder!=null && (!Number.isSafeInteger(model.shelfOrder)||model.shelfOrder<0))throw Error('栏目顺序无效');
    if(model.catalog!=null){
      const c=model.catalog;
      if(!Array.isArray(c.names)||c.names.length>32||c.names.some(n=>typeof n!=='string'||n.length>96)||typeof c.textured!=='boolean'||(c.shape!=null && (typeof c.shape!=='string'||!/^\d{1,2}-\d{1,2}-\d{1,2}-[0-9a-f]{16}$/.test(c.shape))))throw Error('模型分类数据无效');
    }
    if (model.thumbnail != null && !validThumbnail(model.thumbnail)) throw Error('模型缩略图无效');
    if(model.archivedOnly != null && typeof model.archivedOnly !== 'boolean')throw Error('模型归档标记无效');
    if(model.companion != null){
      const other=model.companion;
      if(!text(other.filename,240)||!modelFormat(other.filename)?.preview||!(other.blob instanceof Blob)||!other.blob.size||other.blob.size>previewLimit)throw Error('关联预览无效');
      bytes+=other.blob.size;
    }
    ids.add(model.id);
    bytes += model.blob.size;
    return model.part!=null ? {...model,collectionId,part:validatePart(model.part)} : {...model,collectionId};
  });
  if (bytes > libraryLimit) throw Error('派库超过 2 GiB，请分库保存');
  return {...state, collections, models};
}
export function indexedCollectionStorage() {
  let db,connecting,revision=0;
  const connect=()=>db?Promise.resolve(db):(connecting??=new Promise((resolve,reject)=>{
    const request=indexedDB.open('wupai-personal-library',1);
    let blocked=false;
    request.onblocked=()=>{
      blocked=true;
      reject(new DOMException('请关闭正在使用同一派库的其他物派窗口，然后重试。','LibraryBlocked'));
    };
    request.onupgradeneeded=()=>{
      if(blocked)request.transaction.abort();
      else request.result.createObjectStore('library');
    };
    request.onsuccess=()=>{
      const connection=request.result;
      if(blocked){connection.close();return;}
      db=connection;
      const forget=()=>{if(db===connection)db=null;};
      connection.onversionchange=()=>{connection.close();forget();};
      connection.onclose=forget;
      resolve(connection);
    };
    request.onerror=()=>reject(request.error);
  }).finally(()=>{connecting=null;}));
  return {
    async read(){
      const database=await connect();
      return new Promise((resolve,reject)=>{
        const tx=database.transaction('library'), records=tx.objectStore('library');
        const state=records.get('state'),current=records.get('revision');
        tx.oncomplete=()=>{revision=current.result||0;resolve(state.result);};
        tx.onabort=tx.onerror=()=>reject(tx.error||Error('派库读取失败'));
      });
    },
    async write(value){
      const database=await connect();
      return new Promise((resolve,reject)=>{
        const tx=database.transaction('library','readwrite'),records=tx.objectStore('library');
        const current=records.get('revision');
        let conflict;
        current.onsuccess=()=>{
          if((current.result||0)!==revision){
            conflict=Error('其他窗口已更新派库，请刷新后重试。');conflict.name='LibraryWriteConflict';tx.abort();return;
          }
          records.put(value,'state');
          records.put(revision+1,'revision');
        };
        tx.oncomplete=()=>{revision++;resolve();};
        tx.onabort=tx.onerror=()=>reject(conflict||tx.error||Error('本地保存失败'));
      });
    }
  };
}

export class CollectionStore{
 constructor(storage=indexedCollectionStorage()){this.storage=storage;this.state=empty();this.past=[];this.future=[];this.unlocked=new Set();this.busy=false;}
 async open() {
   const saved = await this.storage.read();
   if (!saved) return this;
   this.state = validateState(saved);
   if (saved.models.some(m => legacyShelf(m.collectionId))) {
     try { await this.storage.write(this.state); }
     catch (error) {
       if (error.name !== 'LibraryWriteConflict') throw error;
       this.state = validateState(await this.storage.read());
     }
   }
   return this;
 }
 unlock(id){if(!this.state.collections.some(c=>c.id===id))throw Error('默认栏目不能解锁');this.unlocked.has(id)?this.unlocked.delete(id):this.unlocked.add(id);}
 requireEditable(id){if(!this.state.collections.some(c=>c.id===id)||!this.unlocked.has(id))throw Error('请先解锁自建栏目');}
 async commit(next,history=true){if(this.busy)throw Error('正在保存，请稍候');this.busy=true;try{next=validateState(next);await this.storage.write(next);if(history){this.past.push(this.state);if(this.past.length>20)this.past.shift();this.future=[];}this.state=next;}finally{this.busy=false;}}
 async addCollection(name){if(!text(name,80))throw Error('栏目名称需为 1–80 字');const id='c_'+crypto.randomUUID();await this.commit({...this.state,collections:[...this.state.collections,{id,name:name.trim()}]});return id;}
 rename(id,name){this.requireEditable(id);if(!text(name,80))throw Error('栏目名称需为 1–80 字');return this.commit({...this.state,collections:this.state.collections.map(c=>c.id===id?{...c,name:name.trim()}:c)});}
 removeCollection(id){this.requireEditable(id);return this.commit({...this.state,collections:this.state.collections.filter(c=>c.id!==id),models:this.state.models.filter(m=>m.collectionId!==id)});}
 async addModel(collectionId, {name, filename, blob, part, thumbnail, companion, generatedPreview, catalog, previewIssue, originalMeshVersion, archivedOnly=false, description='', id='m_'+crypto.randomUUID()}) {
   if (legacyShelf(collectionId)) collectionId = UNCATEGORIZED;
   const model = {id, collectionId, name, filename, blob, description};
   if (part) model.part=validatePart(part);
   if (originalMeshVersion===originalMeshRevision) model.originalMeshVersion=originalMeshVersion;
   if (companion) model.companion = companion;
   if (generatedPreview && companion) model.generatedPreview=true;
   if (catalog) model.catalog = catalog;
   if (thumbnail) { model.thumbnail = thumbnail; model.thumbnailVersion = thumbnailVersion; }
   if (archivedOnly) model.archivedOnly = true;
   if (previewIssue) model.previewIssue = previewIssue;
   await this.commit({...this.state, models:[...this.state.models,model]});
   return id;
 }
 updatePart(id,originalBlob,{name,filename,blob,part}) {
   const current=this.state.models.find(model=>model.id===id);
   if (!current?.part || current.blob!==originalBlob) throw Error('基础件已更改，请重新打开。');
   const updated={...current,name,filename,blob,part:validatePart(part)};
   for (const field of ['thumbnail','thumbnailVersion','catalog','companion','generatedPreview','previewIssue','archivedOnly','originalMeshVersion']) delete updated[field];
   return this.commit({...this.state,models:this.state.models.map(model=>model.id===id?updated:model)});
 }
 attachPreview(id, file, thumbnail, generated=false, catalog){
   if(!this.state.models.some(m=>m.id===id))throw Error('模型不存在');
   return this.commit({...this.state,models:this.state.models.map(m=>m.id===id?{...m,companion:{filename:file.name,blob:file},generatedPreview:generated,thumbnail,catalog,measurementUnits:undefined,thumbnailVersion:thumbnail ? thumbnailVersion : undefined}:m)});
 }
 setMeasurementUnit(id, source, settings){
   const model=this.state.models.find(item=>item.id===id);
   if(!model || (model.companion?.blob||model.blob)!==source)throw Error('预览模型已更改，请重新打开测量。');
   if(!validMeasurementUnits(settings))throw Error('模型测量单位无效');
   const {assign,display}=settings;
   if((model.measurementUnits?.assign||'')===assign && (model.measurementUnits?.display||'mm')===display)return;
   const updated={...model,measurementUnits:{assign,display}};
   return this.commit({...this.state,models:this.state.models.map(item=>item.id===id?updated:item)});
 }
 async cacheOriginalInspection(id,source,{thumbnail,catalog,issue}){
   const model=this.state.models.find(m=>m.id===id);
   if(this.busy || !model || model.blob!==source || model.companion)return false;
   const updated={...model,originalMeshVersion:originalMeshRevision};
   if(issue)updated.previewIssue=issue;
   else{
     delete updated.archivedOnly;delete updated.previewIssue;
     if(catalog)updated.catalog=catalog;
   }
   if(validThumbnail(thumbnail)){updated.thumbnail=thumbnail;updated.thumbnailVersion=thumbnailVersion;}
   await this.commit({...this.state,models:this.state.models.map(m=>m.id===id?updated:m)},false);
   return true;
 }
 async cacheThumbnail(id, source, thumbnail, readableMesh=false,catalog) {
   if (this.busy || !validThumbnail(thumbnail)) return false;
   const model = this.state.models.find(item=>item.id===id);
   if (!model || (model.companion?.blob || model.blob) !== source) return false;
   const updated = {...model, thumbnail, thumbnailVersion};
   if(catalog)updated.catalog=catalog;
   if (readableMesh && !model.companion) {delete updated.archivedOnly;delete updated.previewIssue;}
   await this.commit({...this.state, models:this.state.models.map(item=>item.id===id ? updated : item)},false);
   return true;
 }
 moveModel(id,collectionId){
   if(this.state.models.some(m=>m.id===id && m.collectionId===collectionId))return;
   return this.placeModel({id,targetCollectionId:collectionId,placement:'end'});
 }
 fileModels(confirmed,{collectionId,name}){
   const current=new Map(this.state.models.map(model=>[model.id,model]));
   const moving=new Set();
   for(const record of confirmed){
     const model=current.get(record.id);
     if(!model || model.blob!==record.blob || model.collectionId!==record.collectionId)throw Error('精选结果已更改，请重新确认。');
     if(model.collectionId!==collectionId)moving.add(model.id);
   }
   if(!moving.size)return;
   let collections=this.state.collections;
   if(collectionId){
     if(!collections.some(c=>c.id===collectionId))throw Error('栏目不存在');
   }else{
     if(!text(name,80))throw Error('栏目名称需为 1–80 字');
     collectionId='c_'+crypto.randomUUID();
     collections=[...collections,{id:collectionId,name:name.trim()}];
   }
   const order=[...orderedShelfModels(this.state.models,collectionId).map(model=>model.id),...moving];
   const ranks=new Map(order.map((id,i)=>[id,i]));
   const models=this.state.models.map(model=>ranks.has(model.id)?{...model,collectionId,shelfOrder:ranks.get(model.id)}:model);
   return this.commit({...this.state,collections,models}).then(()=>collectionId);
 }
 placeModel({id,collectionId,targetCollectionId,targetId=null,placement='end'}){
   const model=this.state.models.find(m=>m.id===id);
   if(!model || (collectionId && model.collectionId!==collectionId))throw Error('素材位置已更改，请重试。');
   if(targetCollectionId!==UNCATEGORIZED && !this.state.collections.some(c=>c.id===targetCollectionId))throw Error('栏目不存在');
   if(!['before','after','end'].includes(placement))throw Error('素材位置无效');
   if(id===targetId)return;
   const original=orderedShelfModels(this.state.models,targetCollectionId);
   const ordered=original.filter(m=>m.id!==id);
   let insertion=ordered.length;
   if(placement!=='end'){
     const anchor=ordered.findIndex(m=>m.id===targetId);
     if(anchor<0)throw Error('目标素材已移动，请重试。');
     insertion=anchor+Number(placement==='after');
   }
   ordered.splice(insertion,0,model);
   if(original.length===ordered.length && ordered.every((m,i)=>m.id===original[i].id))return;
   const ranks=new Map(ordered.map((m,i)=>[m.id,i]));
   const models=this.state.models.map(m=>ranks.has(m.id)?{...m,collectionId:targetCollectionId,shelfOrder:ranks.get(m.id)}:m);
   return this.commit({...this.state,models});
 }
 removeModel(id,{confirmedSource}={}){
   const model=this.state.models.find(m=>m.id===id);
   if(!model)throw Error('模型不存在');
   if(confirmedSource===undefined)this.requireModelEditable(model);
   else if(confirmedSource!==model.blob)throw Error('原件已更改，请重新确认。');
   return this.commit({...this.state,models:this.state.models.filter(m=>m.id!==id)});
 }
 requireModelEditable(model){if(model.collectionId===UNCATEGORIZED){if(!this.unlocked.has('imports:'+model.collectionId))throw Error('请先解锁导入模型');}else this.requireEditable(model.collectionId);}
 editModel(id,{name,description},preview){
   const model=this.state.models.find(m=>m.id===id);
   if(!model)throw Error('模型不存在');
   if(preview){
     if(model.blob!==preview.blob || model.companion?.blob!==preview.companion?.blob || model.name!==preview.name)throw Error('模型已更改，请重新打开。');
   }else this.requireModelEditable(model);
   const updated={...model,name,description:description??model.description};
   if(name!==model.name)updated.renamed=true;
   return this.commit({...this.state,models:this.state.models.map(m=>m.id===id?updated:m)});
 }
 async undo(){if(!this.past.length)return;const target=this.past.at(-1),current=this.state;await this.commit(target,false);this.past.pop();this.future.push(current);}
 async redo(){if(!this.future.length)return;const target=this.future.at(-1),current=this.state;await this.commit(target,false);this.future.pop();this.past.push(current);}
 restore(state){return this.commit(validateState(state));}
}
