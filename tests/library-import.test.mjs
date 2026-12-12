import test from 'node:test';
import assert from 'node:assert/strict';
import * as ui from '../collection-ui.mjs';
import {CollectionStore} from '../collection-store.mjs';

test('overlapping batches persist each supported file once, preserve successes and tolerate an unavailable thumbnail', async () => {
  assert.equal(typeof ui.createModelImporter, 'function');
  const store = new CollectionStore({write:async () => {}});
  const order = [];
  let pending = 0, captures = 0;
  const importFiles = ui.createModelImporter({
    async inspectMesh(file) {
      assert.equal(++pending, 1);
      order.push(file.name);
      await new Promise(resolve => setTimeout(resolve, 5));
      --pending;
      if(file.name==='damaged.glb')throw Error('Invalid geometry');
      if(++captures===2)return null;
      return new Blob(['preview'], {type:'image/png'});
    },
    persist: (target, model) => store.addModel(target, model)
  });
  const file = name => new File([name], name);
  const [first, second] = await Promise.all([
    importFiles(['first.stl','ignore.txt','damaged.glb'].map(file)),
    importFiles([file('second.gltf')])
  ]);
  assert.deepEqual(order, ['first.stl','damaged.glb','second.gltf']);
  assert.equal(first.imported, 1);
  assert.deepEqual(first.failed.map(e => e.filename), ['ignore.txt','damaged.glb']);
  assert.equal(second.imported, 1);
  assert.equal(captures, 2);
  assert.deepEqual(store.state.models.map(m => m.name), ['first','second']);
  assert.equal(await store.state.models[0].thumbnail.text(), 'preview');
  assert.equal(store.state.models[1].thumbnail, undefined);
});

test('one OBJ selected with MTL and texture stays one card with recoverable original and portable resources',async()=>{
  const store=new CollectionStore({write:async()=>{}});
  const source=new File(['mtllib paint.mtl'],'vessel.obj'), paint=new File(['newmtl clay'],'paint.mtl'), image=new File(['color'],'paint.png');
  const {unzipSync}=await import('../vendor/package/examples/jsm/libs/fflate.module.js');
  const importer=ui.createModelImporter({inspectMesh:async(file)=>{
    assert.equal(file.name,'vessel.zip');
    assert.deepEqual(Object.keys(unzipSync(new Uint8Array(await file.arrayBuffer()))).sort(),['paint.mtl','paint.png','vessel.obj']);
    return new Blob(['thumb'],{type:'image/webp'});
  },persist:(target,model)=>store.addModel(target,model)});
  assert.deepEqual(await importer([paint,source,image]),{imported:1,failed:[]});
  const model=store.state.models[0];
  assert.equal(model.blob,source);
  assert.equal(model.companion.filename,'vessel.zip');
});

test('an unsupported scene with loose dependencies remains recoverable as one complete archive',async()=>{
  const store=new CollectionStore({write:async()=>{}});
  const importer=ui.createModelImporter({inspectMesh:async()=>{throw Error('unsupported mesh');},persist:(target,model)=>store.addModel(target,model)});
  const files=[new File(['bad scene'],'scene.fbx'),new File(['original pixels'],'image.png')];
  assert.equal((await importer(files)).imported,1);
  const model=store.state.models[0];
  assert.ok(model.archivedOnly);assert.equal(model.filename,'scene.zip');
  const {unzipSync}=await import('../vendor/package/examples/jsm/libs/fflate.module.js');
  const entries=unzipSync(new Uint8Array(await model.blob.arrayBuffer()));
  assert.equal(new TextDecoder().decode(entries['image.png']),'original pixels');
});

test('native project geometry is inspected locally and unsupported originals remain recoverable',async()=>{
  const store=new CollectionStore({write:async()=>{}}),seen=[];
  const importer=ui.createModelImporter({inspectMesh:async(file,onCatalog)=>{
    seen.push(file.name);
    if(file.name==='unknown.ztl')throw Error('unsupported tool layout');
    onCatalog({names:['vase'],textured:false});
    return null;
  },persist:(target,model)=>store.addModel(target,model)});
  const originals=['vase.ztl','scan.max','unknown.ztl'].map(name=>new File(['model'],name));
  assert.deepEqual(await importer(originals),{imported:3,failed:[]});
  assert.deepEqual(seen,originals.map(f=>f.name));
  const [vase,scan,unknown]=store.state.models;
  assert.ok(!vase.archivedOnly && !scan.archivedOnly);
  assert.equal(unknown.blob,originals[2]);
  assert.equal(unknown.archivedOnly,true);
  assert.equal(unknown.previewIssue,'unsupported tool layout');
});
