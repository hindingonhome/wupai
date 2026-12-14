// node tests/blender-e2e.cjs <path to blender executable>
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {setTimeout:delay} = require('node:timers/promises');
const {receivers}=require('../desktop/blender-bridge.cjs');
const {_electron} = require('playwright');

const repo=path.resolve(__dirname,'..');
const stl='solid object\nfacet normal 0 0 1\nouter loop\nvertex 10 20 30\nvertex 14 20 30\nvertex 10 26 38\nendloop\nendfacet\nendsolid object\n';
function gltf(){
  const values=new Float32Array([0,0,0,2,0,0,0,3,0, 0,0,1,0,0,1]);
  const binary=Buffer.from(values.buffer);
  return JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],
    nodes:[{name:'FixtureParent',translation:[10,11,12],scale:[2,3,4],children:[1]},
      {name:'FixtureChild',translation:[2,5,8],rotation:[0,0,Math.SQRT1_2,Math.SQRT1_2],mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},material:0}]}],
    materials:[{name:'Source color',pbrMetallicRoughness:{baseColorFactor:[0.62,0.07,0.18,1],metallicFactor:0.27,roughnessFactor:0.61,baseColorTexture:{index:0}}}],
    images:[{uri:"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGP4z8DA8J8BAAf/Af8Bf4mnAAAAAElFTkSuQmCC"}],textures:[{source:0}],
    buffers:[{byteLength:binary.length,uri:'data:application/octet-stream;base64,'+binary.toString('base64')}],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:24}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[2,3,0]},
      {bufferView:1,componentType:5126,count:3,type:'VEC2'}]});
}
function binaryGLTF(){
  const json=JSON.parse(gltf()), binary=Buffer.from(json.buffers[0].uri.split(',')[1],'base64');
  delete json.buffers[0].uri;
  const text=Buffer.from(JSON.stringify(json)), chunk=Buffer.alloc(Math.ceil(text.length/4)*4,0x20);
  text.copy(chunk);
  const header=Buffer.alloc(20), binHeader=Buffer.alloc(8);
  header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+chunk.length+binary.length,8);
  header.writeUInt32LE(chunk.length,12);header.write('JSON',16);
  binHeader.writeUInt32LE(binary.length);binHeader.writeUInt32LE(0x004e4942,4);
  return Buffer.concat([header,chunk,binHeader,binary]);
}
function near(a,b) {
  assert.equal(a.length,b.length);
  for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<0.0001,JSON.stringify({a,b}));
}
(async()=>{
  const executable=process.argv[2];
  if(!executable)throw Error('Specify the Blender executable');
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'wupai-blender-e2e-'));
  const inbox=path.join(root,'.wupai-blender-inbox-v1');
  const profile=path.join(root,'profile');
  const env={...process.env,WUPAI_TEST:'1',WUPAI_TEST_PROFILE:profile,WUPAI_TEST_BLENDER_INBOX:inbox,
    WUPAI_TEST_DOWNLOAD_DIR:path.join(root,'downloads'),BLENDER_USER_CONFIG:path.join(root,'blender/config'),
    BLENDER_USER_SCRIPTS:path.join(root,'blender/scripts'),BLENDER_USER_RESOURCES:path.join(root,'blender')};
  let app,background,backgroundExit,log='',coldPID;
  try{
    await fs.mkdir(profile);
    await fs.writeFile(path.join(profile,'blender-path.txt'),path.resolve(executable));
    app=await _electron.launch({args:[repo],env});
    const page=await app.firstWindow();
    const pageErrors=[];
    page.on('pageerror',e=>pageErrors.push(e.message));
    async function importFile(name,data){
      await page.locator('#fruit-file').setInputFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(data)});
      const record=page.locator('[data-model-id]').filter({hasText:name.split('.')[0]}).first();
      await record.waitFor();
      await record.click();
      await page.waitForFunction(()=>SAFARI_VIEWER.root && !SAFARI_VIEWER.switching);
    }
    async function send(){
      await page.keyboard.press('Shift+b');
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Blender 已导入'),undefined,{timeout:180000});
      assert.match(await page.locator('#status').textContent(),/Blender 已导入/);
    }
    await page.waitForFunction(()=>document.querySelector('#fruit-file')?.onchange || globalThis.SAFARI_VIEWER && document.querySelector('#loading').hidden);
    assert.equal(await page.locator('#save-blender-addon').count(),0);
    await importFile('transformed.gltf',gltf());
    await send(); // First click launches an actual new Blender, no add-on installation.
    const cold=await receivers(inbox);
    assert.equal(cold.length,1);
    coldPID=cold[0].pid;
    await page.locator('#back-to-library').click();
    const tile=page.locator('.personal-model').filter({hasText:'transformed'});
    await tile.locator('.imported-model').click({button:'right'});
    await tile.getByRole('menuitem',{name:'发送到 Blender'}).click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Blender 已导入'));
    assert.ok(await page.locator('#library-home').isVisible(),'the library card sends without entering the viewer');
    await tile.locator('[data-model-id]').click();
    await page.waitForFunction(()=>SAFARI_VIEWER.root && !SAFARI_VIEWER.switching);
    assert.deepEqual((await receivers(inbox)).map(x=>x.id),[cold[0].id]);
    process.kill(coldPID);
    coldPID=null;
    for(let i=0;i<50 && (await receivers(inbox)).length;i++)await delay(100);
    background=spawn(executable,['--background','--factory-startup','--python-exit-code','1','--python',path.join(__dirname,'blender-scene-check.py'),'--',root,path.join(repo,'desktop/wupai_blender_bridge.py')],
      {windowsHide:true,env:{...env,WUPAI_BLENDER_INBOX:inbox,USERPROFILE:root,HOME:root}});
    for(const stream of [background.stdout,background.stderr])stream.on('data',d=>{log+=d;});
    backgroundExit=new Promise((resolve,reject)=>{background.once('exit',resolve);background.once('error',reject);});
    for(let i=0;i<200;i++){
      if(background.exitCode!==null)throw Error(log);
      if((await receivers(inbox)).some(x=>x.pid===background.pid))break;
      await delay(100);
    }
    await send();
    await page.locator('#back-to-library').click();
    await importFile('binary-original.glb',binaryGLTF());
    await send();
    await page.locator('#back-to-library').click();
    await importFile('part.stl',stl);
    await send();
    const samples=(await fs.readFile(path.join(root,'scene.jsonl'),'utf8')).trim().split('\n').map(l=>JSON.parse(l));
    assert.equal(samples.length,3);
    const [g,b,s]=samples;
    near(g.origin,[0,0,0]);
    near(b.origin,g.origin);
    assert.doesNotMatch(g.parent||'',/FixtureParent/);
    near([g.metalness,g.roughness],[0,.73]);
    for(const entry of [g,b]){
      for(const axis of [0,1,2]){
        const coordinates=entry.vertices.map(v=>v[axis]);
        near([Math.min(...coordinates),Math.max(...coordinates)],[[-300,300],[0,0],[-300,300]][axis]);
      }
      assert.ok(entry.surfaces.some(map=>map.packed && map.colors.some(([r,g])=>r>0.8&&g<0.1) && map.colors.some(([r,g])=>g>0.8&&r<0.1)));
    }
    near(s.origin,[0,0,0]);
    for(const axis of [0,1,2]){
      const coordinates=s.vertices.map(v=>v[axis]);
      near([Math.min(...coordinates),Math.max(...coordinates)],[[-2,2],[-3,3],[-4,4]][axis]);
    }
    const invalid=await page.evaluate(async()=>{
      try{await wupaiDesktop.sendToBlender('gltf',new TextEncoder().encode('{"buffers":[{"uri":"external.bin"}]}'),'invalid');}
      catch(e){return e.message;}
    });
    assert.match(invalid,/内嵌/);
    assert.deepEqual(pageErrors,[]);
    console.log('PASS Library → new and existing Blender scenes; origin-centered geometry, source dimensions, packed colors, GLB, glTF and unitless STL');
  }catch(e){console.error(log);throw e;}
  finally{
    for(const active of await receivers(inbox)){
      if(active.pid!==background?.pid)try{process.kill(active.pid);}catch{}
    }
    if(coldPID)try{process.kill(coldPID);}catch{}
    await fs.writeFile(path.join(root,'stop'),'');
    if(background){const timer=setTimeout(()=>background.kill(),5000);await backgroundExit;clearTimeout(timer);}
    await app?.close();
    await fs.rm(root,{recursive:true,force:true,maxRetries:8,retryDelay:250});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
