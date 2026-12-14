const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const preview=require('../desktop/blend-preview.cjs');

test('Blender reader rejects unrelated data and enforces its output and source bounds',()=>{
  assert.equal(preview.inputLimit,256*1024**2);
  assert.equal(preview.outputLimit,100*1024**2);
  assert.throws(()=>preview.validate(Buffer.from('not a Blender model document')),/文件头/);
});

test('installed Blender converts visible static geometry, embedded and sibling color maps',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'wupai-blend-test-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const blender=await preview.availableReader(dir);
  if(!blender)return t.skip('Requires a local Blender installation');
  const input=path.join(dir,'fixture.blend'), fixture=path.join(__dirname,'fixtures','create-blend.py');

  await promisify(execFile)(blender,['--background','--factory-startup','--disable-autoexec','--python-exit-code','22','--python',fixture,'--',dir],{windowsHide:true,timeout:60000});
  const data=await fs.readFile(input);
  const withImages=await preview.convertBlend(dir,data,input);
  function json(glb){return JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));}
  const gltf=json(withImages);
  assert.equal(gltf.meshes.length,2);
  assert.equal(gltf.images.length,2);
  assert.ok(gltf.images.every(i=>i.bufferView!==undefined&&i.uri===undefined));
  assert.equal(gltf.cameras,undefined);
  assert.equal(gltf.animations,undefined);
  assert.ok(gltf.nodes.every(n=>!n.name?.startsWith('Hidden')));
  const packedOnly=json(await preview.convertBlend(dir,data));
  assert.equal(packedOnly.images.length,1);
  const compressed=await fs.readFile(path.join(dir,'compressed.blend'));
  const fromCompressed=json(await preview.convertBlend(dir,compressed,path.join(dir,'compressed.blend')));
  assert.equal(fromCompressed.meshes.length,2);
  assert.equal(fromCompressed.images.length,2);
  assert.deepEqual(await fs.readFile(input),data);
});
