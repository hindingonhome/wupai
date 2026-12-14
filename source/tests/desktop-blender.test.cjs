const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const bridge = require('../desktop/blender-bridge.cjs');

test('a disconnected Blender leaves no import for a future session', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'wupai-bridge-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await assert.rejects(bridge.sendModel(root,'stl',Buffer.from('solid x')), /Blender/);
  assert.deepEqual(await fs.readdir(root),[]);
});

test('the sender waits for an actual successful import acknowledgement', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'wupai-bridge-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const receiver = path.join(root,randomUUID());
  await fs.mkdir(receiver);
  await fs.writeFile(path.join(receiver,'heartbeat'),String(process.pid));
  const data = Buffer.from('solid x');
  const pending = bridge.sendModel(root,'stl',data);
  let acknowledged = false;
  pending.then(()=>{acknowledged=true;});
  let ready;
  for(let i=0;i<80&&!ready;i++){
    await new Promise(resolve=>setTimeout(resolve,25));
    ready=(await fs.readdir(receiver)).find(name=>name.endsWith('.ready'));
  }
  assert.ok(ready);
  assert.equal(acknowledged,false);
  const claimed=path.join(receiver,ready.replace('.ready','.working'));
  await fs.rename(path.join(receiver,ready),claimed);
  assert.deepEqual(await fs.readFile(path.join(claimed,'model.stl')),data);
  await fs.writeFile(path.join(claimed,'result.json'),JSON.stringify({imported:2}));
  assert.deepEqual(await pending,{imported:2});
  assert.deepEqual(await fs.readdir(receiver),['heartbeat']);
});

test('ambiguous or expired receiver identities cannot redirect the model', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'wupai-bridge-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  for(const name of ['Clay','Brass']){
    const directory=path.join(root,randomUUID());
    await fs.mkdir(directory);
    await fs.writeFile(path.join(directory,'heartbeat'),String(process.pid));
    await fs.writeFile(path.join(directory,'scene.txt'),name);
  }
  const sessions=await bridge.receivers(root);
  assert.deepEqual(sessions.map(item=>item.title).sort(),['Brass','Clay']);
  for(const target of [undefined,randomUUID(),'../outside'])
    await assert.rejects(bridge.sendModel(root,'glb',Buffer.alloc(4),'test',target),/选择目标/);
  for(const item of sessions)assert.deepEqual((await fs.readdir(item.directory)).sort(),['heartbeat','scene.txt']);
});

test('source transforms survive preview normalization', async () => {
  const THREE=await import('three');
  const {normalizeArtifact}=await import('../models.mjs');
  const scene = new THREE.Group();
  scene.position.set(10,11,12);scene.scale.set(2,3,4);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(2,4,6)));
  const before=scene.matrix.clone();scene.updateMatrix();before.copy(scene.matrix);
  const wrapper=normalizeArtifact(scene);
  assert.equal(wrapper.getObjectById(scene.id),scene);
  assert.deepEqual(scene.matrix.elements,before.elements);
  assert.ok(Math.abs(new THREE.Box3().setFromObject(wrapper).max.z-.9)<1e-6);
});

test('Blender is located from registered installations, with the newest version first', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'wupai-discovery-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  for (const version of ['4.2', '4.12', '4.9']) {
    const dir=path.join(root,'Blender Foundation','Blender '+version);
    await fs.mkdir(dir,{recursive:true});
    await fs.writeFile(path.join(dir,'blender.exe'),'',{mode:0o755});
  }
  assert.equal(await bridge.findBlender({platform:'win32',env:{ProgramFiles:root}}),
    path.join(root,'Blender Foundation','Blender 4.12','blender.exe'));
});
