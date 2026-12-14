import test from 'node:test';import assert from 'node:assert/strict';
import {encodeWork,decodeWork,validateWork} from '../work-project.mjs';
const work=()=>({schemaVersion:1,id:'work_1',name:'我的苹果',updatedAt:123,object:{id:'apple',name:'苹果',description:''},surface:{id:'production',settings:{repeat:3,angle:0,offsetX:0,offsetY:0,color:'#ffffff',roughness:.26,metalness:0,projection:'uv',fruitFlow:true,solid:false,original:false,mangoLacquer:false,lacquerVase:false,fruitProfile:'apple-production',paletteId:'warm'}},assets:{}});
test('editable works round-trip actual parameters without changing legacy backup format',async()=>{const original=work(),decoded=await decodeWork(encodeWork(original));assert.equal(decoded.name,original.name);assert.deepEqual(decoded.surface,original.surface);assert.equal(new TextDecoder().decode(await encodeWork(original).slice(0,8).arrayBuffer()),'WUPWORK1');});
test('hundredth density survives saving and opening a work',async()=>{const input=work();input.surface.settings.repeat=1.37;const decoded=await decodeWork(encodeWork(input));assert.equal(decoded.surface.settings.repeat,1.37);});
test('self-contained custom model remains binary-identical in work file',async()=>{const input=work();input.object={id:'custom:scan_1',name:'扫描件',filename:'scan.glb',description:'自己扫描'};input.assets.model=new Blob(['model-bytes']);const decoded=await decodeWork(encodeWork(input));assert.equal(await decoded.assets.model.text(),'model-bytes');});
test('invalid, future and truncated work files are rejected',async()=>{assert.throws(()=>validateWork({...work(),schemaVersion:99}));const bad=work();bad.surface.settings.repeat=Infinity;assert.throws(()=>validateWork(bad));const file=encodeWork(work());await assert.rejects(decodeWork(file.slice(0,file.size-1)));await assert.rejects(decodeWork(new Blob(['WUPAI001not-a-work'])));});
test('work cannot reference missing custom model or unknown built-in object',()=>{const a=work();a.object.id='custom:missing';assert.throws(()=>validateWork(a));const b=work();b.object.id='not-an-object';assert.throws(()=>validateWork(b));});
test('legacy profile identifiers round-trip while inherited object keys are rejected',async()=>{
  const input=work();
  input.surface.id='vase-profile:banana-blue';
  input.surface.settings.vaseProfile='pomegranate-production';
  assert.deepEqual((await decodeWork(encodeWork(input))).surface,input.surface);
  input.surface.id='vase-profile:constructor';
  assert.throws(()=>validateWork(input),/类型不支持/);
  input.surface.id='production';
  input.surface.settings.fruitProfile='__proto__';
  assert.throws(()=>validateWork(input),/配色不存在/);
});
