const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const { _electron: electron }=require('playwright');
const {availableReader}=require('../desktop/blend-preview.cjs');

async function readPreview(page){
  await page.waitForFunction(()=>window.SAFARI_VIEWER?.root?.sourceFile?.name==='fixture.glb',null,{timeout:45000});
  return page.evaluate(async ()=>{
    const viewer=window.SAFARI_VIEWER;
    const {bytes}=await viewer.blenderPayload(viewer.root.sourceFile);
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const gltf=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+view.getUint32(12,true))));
    const colors=viewer.meshes.flatMap(mesh=>[mesh.material].flat()).filter(mat=>mat?.map?.image).map(mat=>{
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      canvas.width=canvas.height=1;
      ctx.drawImage(mat.map.image,0,0,1,1);
      return Array.from(ctx.getImageData(0,0,1,1).data).slice(0,3);
    });
    return {colors,embedded:gltf.images?.filter(image=>image.bufferView!==undefined&&!image.uri).length,meshes:gltf.meshes.length};
  });
}

(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'wupai-blend-ui-')),root=path.join(__dirname,'..');
  let app;
  try{
    const blender=await availableReader(temp);
    assert.ok(blender,'Requires a local Blender installation');
    const exe=promisify(execFile);
    await Promise.all([
      exe(blender,['--background','--factory-startup','--disable-autoexec','--python-exit-code','22','--python',path.join(__dirname,'fixtures/create-blend.py'),'--',temp],{windowsHide:true,timeout:60000}),
      exe(process.execPath,['build-safari.cjs','--native','--desktop','--output',path.join(temp,'desktop-web/index.html')],{cwd:root}),
      fs.cp(path.join(root,'desktop'),path.join(temp,'desktop'),{recursive:true}),
      fs.writeFile(path.join(temp,'package.json'),JSON.stringify({name:'wupai-blend-ui',version:'2.0.0',main:'desktop/main.cjs'}))
    ]);
    app=await electron.launch({args:[temp],env:{...process.env,WUPAI_TEST:'1',WUPAI_TEST_PROFILE:path.join(temp,'profile')},timeout:60000});
    const page=await app.firstWindow();
    await page.waitForFunction(()=>typeof document.querySelector('#fruit-file')?.onchange==='function');
    assert.equal(await page.evaluate(()=>window.wupaiDesktop.checkBlendReader()),true);
    await page.locator('#fruit-file').setInputFiles(path.join(temp,'fixture.blend'));
    const card=page.locator('[data-model-id]').filter({hasText:'fixture'}).first();
    await card.click();
    const first=await readPreview(page);
    assert.equal(first.embedded,2);assert.equal(first.meshes,2);
    assert.ok(first.colors.some(([r,g])=>r>240&&g<10));
    assert.ok(first.colors.some(([r,g])=>g>240&&r<10));
    // Block the reader for the rest of the session. Reopening must use IndexedDB.
    await app.evaluate(({ipcMain})=>{
      ipcMain.removeHandler('wupai:blend-reader-convert');
      ipcMain.handle('wupai:blend-reader-convert',()=>{throw Error('Unexpected second conversion');});
    });
    await page.reload();
    await card.click();
    assert.deepEqual(await readPreview(page),first);
    console.log('Desktop import, automatic native preview, embedded export and cached reopen:',first);
  }finally{
    await app?.close();
    await fs.rm(temp,{recursive:true,force:true,maxRetries:5});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
