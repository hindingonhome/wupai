import test from 'node:test';
import assert from 'node:assert/strict';
import {smartCollections} from '../smart-collections.mjs';
import {CollectionStore,UNCATEGORIZED} from '../collection-store.mjs';
const model=(id,filename,extras={})=>({id,name:filename.split('.')[0],filename,description:'',...extras});

test('smart collections derive topics from parts, textures from actual maps, and similar shapes across names',()=>{
 const catalog={shape:'12-3-8-ab12ab12ab12ab12',textured:true,names:['DiningChair07']};
 const items=[model('a','12097.max',{catalog}),model('b','variant.glb',{catalog:{...catalog,names:['Editable_Poly'],textured:false}}),model('c','gear.step')];
 const albums=smartCollections(items);
 const ids=id=>albums.find(a=>a.id===id)?.models.map(m=>m.id);
 assert.deepEqual(ids('subject-家具与器物'),['a']);assert.deepEqual(ids('textures'),['a']);
 assert.deepEqual(albums.find(a=>a.id.startsWith('shape-')).models,items.slice(0,2));
 assert.deepEqual(ids('project'),['a']);assert.deepEqual(ids('print'),['c']);
 assert.deepEqual(ids('recent'),['c','b','a']);
 assert.deepEqual(smartCollections([]),[]);
});
test('confirmed item deletion preserves the shelf lock, original file and undo history',async()=>{
 const db=new CollectionStore({write:async()=>{}});
 const blob=new File(['model'],'lamp.obj');
 const id=await db.addModel(UNCATEGORIZED,{name:'灯',filename:blob.name,blob});
 assert.throws(()=>db.removeModel(id));assert.throws(()=>db.removeModel(id,{confirmedSource:new Blob(['other'])}));
 await db.removeModel(id,{confirmedSource:blob});assert.equal(db.state.models.length,0);assert.equal(db.unlocked.size,0);
 await db.undo();assert.equal(db.state.models[0].blob,blob);assert.equal(await blob.text(),'model');
});

test('unsorted picks follow live shelf membership, including records without inspection data',()=>{
 const first=model('a','chair.obj',{collectionId:UNCATEGORIZED}),second=model('b','b.zip',{collectionId:'custom'});
 assert.deepEqual(smartCollections([first,second]).find(a=>a.id==='unsorted').models,[first]);
 first.collectionId='custom';
 assert.equal(smartCollections([first,second]).some(a=>a.id==='unsorted'),false);
});

test('filing filtered models appends to a shelf once and preserves original bytes, order and recent imports',async()=>{
 const db=new CollectionStore({write:async()=>{}});
 const existing=await db.addCollection('Existing');
 for(const [id,shelf] of [['a',UNCATEGORIZED],['b',existing],['c',UNCATEGORIZED],['d',UNCATEGORIZED]]){
   await db.addModel(shelf,{id,name:id,filename:id+'.obj',blob:new Blob([id])});
 }
 const [a,b,c,d]=db.state.models,depth=db.past.length;
 await db.fileModels([c,b,a,c],{collectionId:existing});
 assert.equal(db.past.length,depth+1);
 assert.deepEqual(db.state.models.map(m=>m.collectionId),[existing,existing,existing,UNCATEGORIZED]);
 assert.deepEqual(db.state.models.slice(0,3).map(m=>m.shelfOrder),[2,0,1]);
 assert.equal(db.state.models[0].blob,a.blob);
 assert.deepEqual(smartCollections(db.state.models).find(a=>a.id==='recent').models.map(m=>m.id),['d','c','b','a']);
 await db.fileModels([db.state.models[0]],{collectionId:existing});
 assert.equal(db.past.length,depth+1);
 await db.undo();
 const target=await db.fileModels([a,c],{name:' New shelf '});
 assert.equal(db.state.collections.at(-1).name,'New shelf');
 assert.deepEqual(db.state.models.map(m=>m.collectionId),[target,existing,target,UNCATEGORIZED]);
 assert.throws(()=>db.fileModels([d,c],{name:'Stale'}),/精选结果已更改/);
 await db.undo();
 assert.deepEqual(db.state.collections.map(c=>c.id),[existing]);
 assert.deepEqual(db.state.models.map(m=>m.collectionId),[UNCATEGORIZED,existing,UNCATEGORIZED,UNCATEGORIZED]);
 await db.redo();assert.equal(db.state.models[2].collectionId,target);
});

test('failed filing can be retried without leaving behind a shelf, moved originals or an undo entry',async()=>{
 const storage={write:async()=>{}},db=new CollectionStore(storage);
 await db.addModel(UNCATEGORIZED,{id:'a',name:'A',filename:'a.obj',blob:new Blob(['a'])});
 const original=db.state,depth=db.past.length;
 storage.write=async()=>{throw Error('full');};
 await assert.rejects(db.fileModels(original.models,{name:'Parts'}),/full/);
 assert.equal(db.state,original);assert.equal(db.past.length,depth);
 storage.write=async()=>{};
 const target=await db.fileModels(original.models,{name:'Parts'});
 assert.equal(db.state.models[0].collectionId,target);assert.equal(db.state.collections.length,1);
 assert.equal(db.past.length,depth+1);
});
