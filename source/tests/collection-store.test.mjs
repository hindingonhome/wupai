import test from 'node:test';
import assert from 'node:assert/strict';
import {CollectionStore,orderedShelfModels,validateState,thumbnailVersion} from '../collection-store.mjs';
import {originalExportName,namedExport} from '../model-formats.mjs';
const storage=()=>({value:null,async read(){return this.value},async write(value){this.value=structuredClone(value)}});
test('a preview rename retains source identity and rejects stale edits',async()=>{
  const store=new CollectionStore(storage());await store.open();
  const id=await store.addModel('default:uncategorized',{name:'马',filename:'Horse.ZIP',description:'艺术参考',blob:new Blob(['mesh and resources'])});
  const first=store.state.models[0];
  assert.equal(originalExportName(first),'Horse.ZIP');
  await store.editModel(id,{name:'CON.zip'},first);
  const record=store.state.models[0];
  assert.equal(record.description,first.description);assert.equal(record.blob,first.blob);
  assert.equal(originalExportName(record),'_CON.ZIP');
  assert.throws(()=>store.editModel(id,{name:'obsolete'},first),/模型已更改/);
  assert.throws(()=>store.editModel(id,{name:'locked'}),/解锁/);
  await store.undo();assert.equal(originalExportName(store.state.models[0]),'Horse.ZIP');
  assert.equal(namedExport('A:* .','.glb'),'A--.glb');
  assert.ok(Buffer.byteLength(namedExport('馬'.repeat(120),'.png'))<=255);
});
test('built-in collections cannot be edited or removed',async()=>{const s=new CollectionStore(storage());await s.open();assert.throws(()=>s.rename('fruit','changed'));assert.throws(()=>s.removeCollection('fruit'));assert.throws(()=>s.unlock('fruit'));});
test('custom collections are locked, removable only after unlock, with undo and redo',async()=>{const s=new CollectionStore(storage());await s.open();const id=await s.addCollection('扫描藏品');assert.throws(()=>s.removeCollection(id));s.unlock(id);await s.removeCollection(id);assert.equal(s.state.collections.length,0);await s.undo();assert.equal(s.state.collections[0].name,'扫描藏品');await s.undo();assert.equal(s.state.collections.length,0);await s.redo();assert.equal(s.state.collections.length,1);});
test('model blobs survive reload, removal and undo',async()=>{const db=storage(),s=new CollectionStore(db);await s.open();const id=await s.addCollection('瓷器');s.unlock(id);const model=await s.addModel(id,{name:'杯',filename:'cup.glb',blob:new Blob(['test'])});const reloaded=new CollectionStore(db);await reloaded.open();assert.equal(await reloaded.state.models[0].blob.text(),'test');assert.throws(()=>reloaded.removeModel(model));reloaded.unlock(id);await reloaded.removeModel(model);assert.equal(reloaded.state.models.length,0);await reloaded.undo();assert.equal(await reloaded.state.models[0].blob.text(),'test');});
test('failed persistence leaves prior state intact',async()=>{const db=storage(),s=new CollectionStore(db);await s.open();db.write=async()=>{throw Error('quota')};await assert.rejects(s.addCollection('失败'));assert.equal(s.state.collections.length,0);});
test('backup schema rejects invalid references and duplicates',()=>{assert.throws(()=>validateState({version:1,collections:[{id:'a',name:'A'},{id:'a',name:'B'}],models:[]}));assert.throws(()=>validateState({version:1,collections:[],models:[{id:'m',collectionId:'missing'}]}));});
test('restoring validated state is undoable',async()=>{const s=new CollectionStore(storage());await s.open();await s.addCollection('原有');await s.restore({version:1,collections:[{id:'new',name:'新库'}],models:[]});assert.equal(s.state.collections[0].name,'新库');await s.undo();assert.equal(s.state.collections[0].name,'原有');});

const legacyState = () => ({
  version: 1,
  collections: [{id: 'uncategorized', name: '自己的同名旧架'}],
  models: ['fruit', 'objects', 'uncategorized'].map((collectionId, i) => ({
    id: 'legacy_' + i, collectionId, name: '器物 ' + i, filename: 'archive.glb',
    description: '保留说明', blob: new Blob([new Uint8Array([i, 255])])
  }))
});

test('legacy imports migrate once and keep user shelf IDs, model IDs, metadata and original bytes', async () => {
  const db = storage();
  db.value = legacyState();
  const store = await new CollectionStore(db).open();
  assert.deepEqual(db.value.models.map(m => m.collectionId), ['default:uncategorized', 'default:uncategorized', 'uncategorized']);
  assert.deepEqual(store.state.models.map(m => m.id), ['legacy_0', 'legacy_1', 'legacy_2']);
  assert.equal(store.state.models[1].name, '器物 1');
  assert.deepEqual([...new Uint8Array(await store.state.models[1].blob.arrayBuffer())], [1, 255]);
  db.write = () => { throw Error('an already migrated state may be opened read-only'); };
  const reopened = await new CollectionStore(db).open();
  assert.deepEqual(reopened.state.collections, [{id: 'uncategorized', name: '自己的同名旧架'}]);
  assert.equal(reopened.past.length, 0);
});

test('moving models between custom shelves and uncategorized keeps the original and is undoable', async () => {
  const store = await new CollectionStore(storage()).open();
  await store.restore(legacyState());
  await store.moveModel('legacy_0', 'uncategorized');
  const moved = store.state.models[0];
  assert.equal(moved.collectionId, 'uncategorized');
  assert.equal(moved.name, '器物 0');
  await store.moveModel('legacy_0', 'default:uncategorized');
  assert.equal(store.state.models[0].collectionId, 'default:uncategorized');
  await store.undo();
  assert.strictEqual(store.state.models[0].blob, moved.blob);
  assert.equal(store.state.models[0].collectionId, 'uncategorized');
});

test('refreshing a thumbnail preserves original bytes, history and a replacement preview',async()=>{
  const store=await new CollectionStore(storage()).open();
  const source=new File(['original'],'print.fbx'), thumb=new Blob(['preview'],{type:'image/webp'});
  const shelf=await store.addCollection('打印件');
  const id=await store.addModel(shelf,{filename:source.name,name:'打印件',blob:source,archivedOnly:true});
  const depth=store.past.length;
  assert.equal(await store.cacheThumbnail(id,source,thumb,true),true);
  assert.equal(store.past.length,depth);
  assert.equal(store.state.models[0].archivedOnly,undefined);
  assert.equal(store.state.models[0].thumbnailVersion,thumbnailVersion);
  const file=new File(['other mesh'],'other.obj');
  await store.attachPreview(id,file,thumb);
  assert.equal(await store.cacheThumbnail(id,source,thumb,true),false);
  assert.equal(store.state.models[0].blob,source);
  await store.undo();
  assert.equal(store.state.models[0].companion,undefined);
  assert.equal(store.state.models[0].thumbnail,thumb);
});

test('measurement assignments follow their preview, survive undo, and reject stale source or invalid units',async()=>{
  const store=await new CollectionStore(storage()).open();
  const mesh=new File(['sample'],'sample.stl'),shelf=await store.addCollection('Prints');
  const id=await store.addModel(shelf,{name:'Sample',filename:mesh.name,blob:mesh});
  assert.equal(store.state.models[0].measurementUnits,undefined);
  await store.setMeasurementUnit(id,mesh,{assign:'mm',display:'cm'});
  const updated=store.state.models[0];assert.equal(updated.blob,mesh);
  assert.deepEqual(updated.measurementUnits,{assign:'mm',display:'cm'});
  const second=new CollectionStore(store.storage);await second.open();
  assert.deepEqual(second.state.models[0].measurementUnits,updated.measurementUnits);
  const preview=new File(['another'],'other.obj');
  await store.attachPreview(id,preview);
  assert.equal(store.state.models[0].measurementUnits,undefined);
  assert.throws(()=>store.setMeasurementUnit(id,mesh,{assign:'mm',display:'cm'}));
  assert.throws(()=>store.setMeasurementUnit(id,preview,{assign:'yd',display:'cm'}));
  await store.undo();assert.deepEqual(store.state.models[0].measurementUnits,updated.measurementUnits);
  await store.undo();assert.equal(store.state.models[0].measurementUnits,undefined);
  await store.redo();assert.deepEqual(store.state.models[0].measurementUnits,updated.measurementUnits);
});

test('relative placement persists across shelves, undo and refresh without changing import chronology',async()=>{
  const db=storage(),store=await new CollectionStore(db).open(),one=await store.addCollection('一'),two=await store.addCollection('二');
  const blobs=['A','B','C','D'].map(n=>new File([n],n+'.obj'));
  const ids=[];
  for(const [i,blob] of blobs.entries())ids.push(await store.addModel(i===3?two:one,{name:blob.name[0],filename:blob.name,blob}));
  const names=(s,id)=>orderedShelfModels(s.state.models,id).map(m=>m.name).join('');
  await store.placeModel({id:ids[2],collectionId:one,targetCollectionId:one,targetId:ids[0],placement:'before'});
  assert.equal(names(store,one),'CAB');
  await store.placeModel({id:ids[1],collectionId:one,targetCollectionId:two,targetId:ids[3],placement:'after'});
  assert.equal(names(store,two),'DB');
  assert.deepEqual(store.state.models.map(m=>m.id),ids);
  assert.equal(names(await new CollectionStore(db).open(),two),'DB');
  await store.undo();assert.equal(names(store,one),'CAB');assert.equal(names(store,two),'D');
  assert.throws(()=>store.placeModel({id:ids[1],collectionId:two,targetCollectionId:one,placement:'end'}));
  const depth=store.past.length;
  await store.placeModel({id:ids[1],collectionId:one,targetCollectionId:one,placement:'end'});
  assert.equal(store.past.length,depth);
});
