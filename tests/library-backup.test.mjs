import test from 'node:test';import assert from 'node:assert/strict';
import {encodeBackup,decodeBackup,configurationState} from '../library-backup.mjs';
const state={version:1,collections:[{id:'ceramics',name:'瓷器'}],models:[{id:'cup',collectionId:'ceramics',name:'杯',filename:'cup.glb',description:'自己的模型',blob:new Blob(['binary model'])}]};
test('full backup restores original binary model and preferences',async()=>{const file=encodeBackup(state,{language:'en',theme:'dark'});const restored=await decodeBackup(file);assert.equal(await restored.state.models[0].blob.text(),'binary model');assert.equal(restored.preferences.language,'en');});
test('configuration restore preserves existing models and unrelated collections',()=>{const restored=configurationState(state,{collections:[{id:'new',name:'新派'}]});assert.equal(restored.models.length,1);assert.equal(restored.collections.length,2);});
test('corrupted backup is rejected before replacing library',async()=>{await assert.rejects(decodeBackup(new Blob(['not a backup'])));const file=encodeBackup(state,{});await assert.rejects(decodeBackup(file.slice(0,file.size-2)));});

test('backup and settings import map legacy shelves and retain a stored preview after a move', async () => {
  const legacy = {...state, models: [{...state.models[0], collectionId:'objects'}]};
  const merged = configurationState(legacy, {collections: []});
  assert.equal(merged.models[0].collectionId, 'default:uncategorized');
  const withThumbnail = {...merged, models:[{...merged.models[0], thumbnail: new Blob(['image bytes'], {type:'image/jpeg'})}]};
  const backup = await decodeBackup(encodeBackup(withThumbnail, {}));
  assert.equal(await backup.state.models[0].blob.text(), 'binary model');
  assert.equal(await backup.state.models[0].thumbnail.text(), 'image bytes');
  assert.equal(backup.state.models[0].thumbnail.type, 'image/jpeg');
});

test('original v1 binary backups recover legacy fruit and object imports without changing stored bytes', async () => {
  const records = ['fruit','objects'].map((collectionId,i) => ({
    collectionId,id:'legacy_'+i,name:'导入 '+i,filename:'model.glb',description:'原说明',bytes:3
  }));
  const manifest = new TextEncoder().encode(JSON.stringify({
    format:'wupai-library',version:1,collections:[],models:records,preferences:{language:'zh-TW'}
  }));
  const header = new Uint8Array(12);
  header.set(new TextEncoder().encode('WUPAI001'));
  new DataView(header.buffer).setUint32(8,manifest.length,true);
  const data = Uint8Array.of(0,1,255,2,3,254);
  const {state:restored,preferences} = await decodeBackup(new Blob([header,manifest,data]));
  assert.equal(preferences.language,'zh-TW');
  assert.deepEqual(restored.models.map(m=>m.collectionId), ['default:uncategorized','default:uncategorized']);
  assert.deepEqual(restored.models.map(m=>m.id), ['legacy_0','legacy_1']);
  assert.deepEqual([...new Uint8Array(await restored.models[1].blob.arrayBuffer())], [2,3,254]);
});
