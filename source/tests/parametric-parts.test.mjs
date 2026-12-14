import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {defaultPart,partTypes,validatePart} from '../part-recipe.mjs';
import {partGeometry} from '../part-geometry.mjs';
import {CollectionStore,UNCATEGORIZED} from '../collection-store.mjs';
import {encodeBackup,decodeBackup} from '../library-backup.mjs';

for (const kind of Object.keys(partTypes)) test(kind+' generates a closed outward-facing solid',()=>{
  const geometry=partGeometry(defaultPart(kind)),position=geometry.attributes.position, index=geometry.index;
  const edges=new Map(), cross=new Vector3();
  let volume=0;
  for (let i=0;i<(index?.count??position.count);i+=3) {
    const vertices=[0,1,2].map(offset=>new Vector3().fromBufferAttribute(position,index?index.getX(i+offset):i+offset));
    const keys=vertices.map(v=>v.toArray().map(n=>Math.round(n*1e4)).join(','));
    if (new Set(keys).size<3) continue;
    volume+=vertices[0].dot(cross.crossVectors(vertices[1],vertices[2]))/6;
    for (let n=0;n<3;n++) {
      const a=keys[n],b=keys[(n+1)%3],key=a<b?a+'|'+b:b+'|'+a;
      edges.set(key,(edges.get(key)||0)+(a<b?1:-1));
    }
  }
  assert.ok(volume>0);
  assert.ok([...edges.values()].every(value=>value===0),'no open boundaries or reversed faces');
  geometry.dispose();
});

test('dimensional constraints reject invalid edits and malformed backups',()=>{
  for (const [kind,overrides] of [['tube',{bore:32}],['torus',{section:20}],['roundedBox',{radius:22}],['prism',{sides:3.3}],['stretchRod',{grip:36}]]) {
    const draft=defaultPart(kind);Object.assign(draft.dimensions,overrides);
    assert.throws(()=>validatePart(draft));
  }
  const draft=defaultPart();draft.center.x=Infinity;
  assert.throws(()=>validatePart(draft));
});

test('re-edit, conflict, undo, backup and reload preserve the part and other records',async()=>{
  let saved;
  const storage={read:async()=>saved,write:async value=>{saved=value;}};
  const store=new CollectionStore(storage), first=defaultPart('tube'), other=new Blob(['imported']);
  const imported=await store.addModel(UNCATEGORIZED,{name:'Original',filename:'original.glb',blob:other});
  const blob=new Blob(['part']),id=await store.addModel(UNCATEGORIZED,{name:'Pipe',filename:'pipe.glb',blob,part:first});
  const next=defaultPart('tube');next.dimensions.bore=12;next.center={x:11,y:-12,z:13};
  const update={name:'Pipe',filename:'pipe.glb',blob:new Blob(['revised']),part:next};
  await store.updatePart(id,blob,update);
  assert.throws(()=>store.updatePart(id,blob,update));
  await store.undo();assert.deepEqual(store.state.models[1].part,first);
  await store.redo();assert.deepEqual(store.state.models[1].part,next);
  const loaded=await new CollectionStore(storage).open();
  const {state}=await decodeBackup(encodeBackup(loaded.state,{}));
  assert.deepEqual(state.models.map(m=>m.id),[imported,id]);
  assert.equal(await state.models[0].blob.text(),'imported');
  assert.deepEqual(state.models[1].part,next);
  assert.equal(await state.models[1].blob.text(),'revised');
});
