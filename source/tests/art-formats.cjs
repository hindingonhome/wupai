const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

function chunk3ds(id,...parts){
  const body=Buffer.concat(parts),header=Buffer.alloc(6);
  header.writeUInt16LE(id);
  header.writeUInt32LE(6+body.length,2);
  return Buffer.concat([header,body]);
}
function tds(){
  const points=Buffer.alloc(38);
  points.writeUInt16LE(3);
  [0,0,0,2,0,0,0,3,0].forEach((x,i)=>points.writeFloatLE(x,2+i*4));
  const faces=Buffer.alloc(10);
  [1,0,1,2,7].forEach((v,i)=>faces.writeUInt16LE(v,i*2));
  const object=chunk3ds(0x4000,Buffer.from('Triangle\0'),chunk3ds(0x4100,chunk3ds(0x4110,points),chunk3ds(0x4120,faces)));
  return chunk3ds(0x4d4d,chunk3ds(0x3d3d,object));
}
function goz(){
  const header=Buffer.alloc(32,46);header.write('GoZb 1.0 ZBrush GoZ Binary');
  const data=(tag,count,payload)=>{
    const h=Buffer.alloc(16);h.writeUInt32LE(tag);h.writeUInt32LE(16+payload.length,4);h.writeUInt32LE(count,8);
    return Buffer.concat([h,payload]);
  };
  const vertices=Buffer.from(new Float32Array([0,0,0,2,0,0,0,3,0]).buffer);
  const face=Buffer.from(new Uint32Array([0,1,2,0xffffffff]).buffer);
  const uvs=Buffer.from(new Float32Array([0,0,1,0,0,1,0,1]).buffer);
  const paint=Buffer.from([0,0,255,255,0,255,0,255,255,0,0,255]);
  return Buffer.concat([header,data(1,1,Buffer.from('GoZMesh_Triangle')),data(10001,3,vertices),
    data(20001,1,face),data(25001,1,uvs),data(35001,3,paint),Buffer.alloc(16)]);
}
const ply=Buffer.from('ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0 255 0 0\n2 0 0 0 255 0\n0 3 0 0 0 255\n3 0 1 2\n');
const obj=Buffer.from('o Study\nv 0 0 0\nv 2 0 0\nv 0 3 0\nvt 0 0\nvt 1 0\nvt 0 1\nf 1/1 2/2 3/3\n');
const ztl=Buffer.from([90,84,76,0,255,119,8,2]); // Opaque archive payload, never parsed.

async function modelFixtures(){
  const {zipSync}=await import('../vendor/package/examples/jsm/libs/fflate.module.js');
  const zip=zipSync({
    'sculpture/study.obj':Buffer.from('mtllib mats/study.mtl\nusemtl Paint\n'+obj.toString().replace('o Study\n','')),
    'sculpture/mats/study.mtl':Buffer.from('newmtl Paint\nKd 1 1 1\nmap_Kd ../color/paint.png\n'),
    'sculpture/color/paint.png':Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGP4z8DA8J8BAAf/Af8Bf4mnAAAAAElFTkSuQmCC','base64')
  });
  return {'Wavefront.obj':obj,'Stanford.ply':ply,'Studio.3ds':tds(),'Sculpt.goz':goz(),
    'Draco.glb':await fs.readFile(path.join(__dirname,'fixtures/compact-draco.glb')),
    'Meshopt.glb':await fs.readFile(path.join(__dirname,'fixtures/compact-meshopt.glb')),
    'Rhino.3dm':await fs.readFile(path.join(__dirname,'fixtures/rhino-triangle.3dm')),
    'Textured.zip':Buffer.from(zip),'Tool.ztl':ztl};
}

async function exerciseFormats(page,desktopDownloads){
  const fixtures=await modelFixtures();
  await page.waitForFunction(()=>typeof document.querySelector('#fruit-file')?.onchange==='function'&&!document.querySelector('#fruit-file').disabled);
  await page.locator('#fruit-file').setInputFiles(Object.entries(fixtures).map(([name,buffer])=>({name,mimeType:'application/octet-stream',buffer})));
  await page.waitForFunction(n=>document.querySelectorAll('[data-model-id]').length===n,Object.keys(fixtures).length,{timeout:120000});
  await page.evaluate(async()=>{window.formatTestViewer=globalThis.SAFARI_VIEWER || (await import('./app.mjs')).viewer;});
  for(const [name] of Object.entries(fixtures).filter(([name])=>!name.endsWith('.ztl'))){
    const record=page.locator('[data-model-id]').filter({hasText:name.split('.')[0]}).first();
    await record.click();
    await page.waitForFunction(name=>formatTestViewer.root?.sourceFile?.name===name&&!formatTestViewer.switching,name,{timeout:20000});
    const result=await page.evaluate(async()=>{
      const v=formatTestViewer;
      const {format,bytes}=await v.blenderPayload(v.root.sourceFile);
      const glb=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      const json=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+glb.getUint32(12,true))));
      return {format,verts:v.meshes.map(m=>m.geometry.attributes.position.count),
        colors:v.meshes.some(m=>!!m.geometry.attributes.color),uv:v.meshes.some(m=>!!m.geometry.attributes.uv),
        maps:v.meshes.flatMap(m=>[m.material].flat().filter(mat=>mat?.map?.image).map(mat=>[mat.map.image.width,mat.map.image.height])),
        scales:json.nodes.map(n=>n.scale?.[0]??(n.matrix?Math.hypot(...n.matrix.slice(0,3)):1)),
        embedded:json.images?.some(i=>i.bufferView!==undefined)};
    });
    assert.equal(result.format,'glb',name);
    assert.ok(result.verts.some(v=>v>=3),name);
    if(name.endsWith('.ply')||name.endsWith('.goz'))assert.equal(result.colors,true,name);
    if(name.endsWith('.goz'))assert.equal(result.uv,true);
    if(name.endsWith('.3dm'))assert.ok(result.scales.some(s=>Math.abs(s-.001)<1e-8),'Rhino millimetres export as glTF metres');
    if(name.endsWith('.zip')){
      assert.deepEqual(result.maps,[[2,1]]);assert.equal(result.embedded,true);
      await require('./desktop-library-flow.cjs').openExport(page);
      let exported;
      if(desktopDownloads){
        await page.locator('#export-model-glb').click();
        await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已导出通用 GLB'));
        exported=await fs.readFile(path.join(desktopDownloads,'Textured.glb'));
      }else{
        const event=page.waitForEvent('download');
        await page.locator('#export-model-glb').click();
        exported=await fs.readFile(await (await event).path());
      }
      await page.locator('#close-view').click();
      assert.equal(exported.readUInt32LE(0),0x46546c67);
      const model=JSON.parse(exported.subarray(20,20+exported.readUInt32LE(12)).toString());
      assert.ok(model.images?.some(image=>Number.isInteger(image.bufferView)),'the downloaded GLB embeds the texture');
    }
    await page.locator('#back-to-library').click();
  }
  const archived=page.locator('[data-model-id]').filter({hasText:'Tool'}).first();
  await archived.click();
  await page.locator('.archive-details input[type=file]').setInputFiles({name:'Tool-preview.obj',mimeType:'application/octet-stream',buffer:obj});
  await page.waitForFunction(()=>!document.querySelector('.archive-details[open]'));
  await page.reload();
  await archived.click();
  await page.locator('.archive-details').getByRole('button',{name:'打开关联预览'}).click();
  await page.waitForFunction(()=>document.querySelector('#library-home').hidden);
  await page.locator('#view-toggle').click();
  await page.locator('#backup-section summary').click();
  let backupBytes;
  if(desktopDownloads){
    await page.locator('#save-library').click();
    await page.waitForFunction(()=>document.querySelector('#preferences-message').textContent.includes('已导出'));
    backupBytes=await fs.readFile(path.join(desktopDownloads,'Wupai-Library.wupai'));
  }else{
    const event=page.waitForEvent('download');
    await page.locator('#save-library').click();
    backupBytes=await fs.readFile(await (await event).path());
  }
  const {decodeBackup}=await import('../library-backup.mjs');
  const {state}=await decodeBackup(new Blob([backupBytes]));
  for(const [name,buffer] of Object.entries(fixtures)){
    const record=state.models.find(m=>m.filename===name);assert.ok(record,name);
    assert.deepEqual(Buffer.from(await record.blob.arrayBuffer()),buffer,name);
    if(name.endsWith('.ztl')){assert.equal(record.companion.filename,'Tool-preview.obj');assert.deepEqual(Buffer.from(await record.companion.blob.arrayBuffer()),obj);}
  }
}

module.exports={exerciseFormats,modelFixtures};
if(require.main===module){
  const {chromium}=require('playwright');
  (async()=>{
    const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try{
      const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.goto(process.env.WUPAI_TEST_URL||'http://127.0.0.1:8765');
      await exerciseFormats(page);
      assert.deepEqual(errors,[]);
      console.log('PASS OBJ, PLY, 3DS, GoZ, 3DM, textured ZIP, Blender payload, ZTL companion and original backup bytes');
    }finally{await browser.close();}
  })().catch(e=>{console.error(e);process.exitCode=1});
}
