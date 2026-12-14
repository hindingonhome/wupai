// Usage: node tests/desktop-max-ui.cjs <licensed MAX sample> [local .3ds sample]
const { _electron:electron }=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs/promises');
const {promisify}=require('node:util');
const exec=promisify(require('node:child_process').execFile);

(async()=>{
 const source=path.resolve(process.argv[2]), threeDS=process.argv[3];
 const label=path.parse(source).name, root=path.resolve(__dirname,'..');
 const job=await fs.mkdtemp(path.join(os.tmpdir(),'wupai-max-ui-'));
 let app;
 try {
   await Promise.all([
     exec(process.execPath,['build-safari.cjs','--native','--desktop','--output',path.join(job,'desktop-web','index.html')],{cwd:root}),
     fs.cp(path.join(root,'desktop'),path.join(job,'desktop'),{recursive:true}),
     fs.writeFile(path.join(job,'package.json'),JSON.stringify({name:'wupai-max-ui',version:'2.0.0',main:'desktop/main.cjs'}))
   ]);
   app=await electron.launch({args:[job],env:{...process.env,WUPAI_TEST:'1',WUPAI_TEST_PROFILE:path.join(job,'profile')},timeout:90000});
   const page=await app.firstWindow();
   async function report(){
     return page.evaluate(async()=>{
       const v=SAFARI_VIEWER, bytes=await v.exportGLB();
       const json=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+new DataView(bytes.buffer,bytes.byteOffset).getUint32(12,true))));
       return {meshes:json.meshes.length,triangles:json.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+json.accessors[p.indices??p.attributes.POSITION].count/3,0),
         images:json.images?.filter(i=>i.bufferView!==undefined)?.length||0,cameras:json.cameras?.length||0};
     });
   }
   await page.waitForFunction(()=>typeof document.querySelector('#fruit-file')?.onchange==='function');
   await app.evaluate(({ipcMain})=>{
     for(const channel of ['wupai:max-reader-convert','wupai:blend-reader-check']){
       ipcMain.removeHandler(channel);ipcMain.handle(channel,()=>{throw Error('External preview engine invoked');});
     }
   });
   await page.locator('#fruit-file').setInputFiles(source);
   const card=page.locator('[data-model-id]').filter({hasText:label}).first();
   if(process.env.WUPAI_MAX_EXPECT_COVER==='1')await card.locator('.stored-preview').waitFor();
   await card.click();await page.waitForFunction(()=>window.SAFARI_VIEWER?.root?.sourceFile?.name.endsWith('.glb'),undefined,{timeout:180000});
   const first=await report();assert.ok(first.meshes && first.triangles>0);assert.equal(first.cameras,0);
   if(process.env.WUPAI_MAX_EXPECT_MAP==='1')assert.ok(first.images,'source color image embedded');
   if(process.env.WUPAI_MAX_SCREENSHOT)await page.screenshot({path:process.env.WUPAI_MAX_SCREENSHOT});
   // Restored libraries store a detached Blob without the OS path of the source file.
   await page.evaluate(()=>new Promise((resolve,reject)=>{
     const req=indexedDB.open('wupai-personal-library',1);
     req.onsuccess=()=>{
       const db=req.result,tx=db.transaction('library','readwrite'),store=tx.objectStore('library'),r=store.get('state');
       r.onsuccess=()=>{
         const state=r.result, original=state.models[0];
         state.models.push({id:'old_max',collectionId:original.collectionId,filename:original.filename,name:'Detached MAX',description:'',blob:new Blob([original.blob]),archivedOnly:true});
         store.put(state,'state');
       };
       tx.oncomplete=()=>{db.close();resolve()};tx.onabort=()=>reject(tx.error);
     };
   }));
   await page.reload();
   await page.locator('[data-model-id="old_max"]').click();
   await page.waitForFunction(()=>window.SAFARI_VIEWER?.root?.sourceFile?.name.endsWith('.max'),undefined,{timeout:180000});
   const restored=await report();assert.equal(restored.triangles,first.triangles);assert.equal(restored.images,0);
   console.log('MAX_DETACHED_MESH_PASS',restored);
   await page.locator('#back-to-library').click();
   await page.locator('[data-model-id="old_max"]').locator('..').getByRole('button',{name:'工程信息'}).click();
   const picker=page.locator('dialog.archive-details input[data-source-picker]');
   const wrong=path.join(job,'different.max');
   await fs.writeFile(wrong,'a different file');
   await picker.setInputFiles(wrong);
   await page.locator('.archive-details').getByText(/同一份 MAX/).waitFor();
   await picker.setInputFiles(source);
   await page.waitForFunction(()=>!document.querySelector('.archive-details[open]')&&window.SAFARI_VIEWER?.root?.sourceFile?.name.endsWith('.glb'),undefined,{timeout:180000});
   assert.deepEqual(await report(),first);
   console.log('MAX_SOURCE_FOLDER_RELINK_PASS');
   await app.evaluate(({ipcMain})=>{
     ipcMain.removeHandler('wupai:max-reader-convert');
     ipcMain.handle('wupai:max-reader-convert',()=>{throw Error('Unexpected second conversion');});
   });
   await page.reload();await card.click();await page.waitForFunction(()=>window.SAFARI_VIEWER?.root?.sourceFile?.name.endsWith('.glb'));
   assert.deepEqual(await report(),first);
   console.log('MAX_REAL_CARD_EXPORT_CACHE_PASS',first);
   if(threeDS){
     await page.locator('#back-to-library').click();
     await page.locator('#fruit-file').setInputFiles(path.resolve(threeDS));
     await page.locator('[data-model-id]').filter({hasText:path.parse(threeDS).name}).first().click();
     await page.waitForFunction(()=>window.SAFARI_VIEWER?.root?.sourceFile?.name.endsWith('.3ds'));
     const res=await report();assert.ok(res.meshes && res.triangles>0);
     console.log('3DS_DIRECT_CARD_PASS',res);
   }
 }finally{await app?.close();await fs.rm(job,{recursive:true,force:true,maxRetries:5});}
})().catch(error=>{console.error(error);process.exitCode=1;});
