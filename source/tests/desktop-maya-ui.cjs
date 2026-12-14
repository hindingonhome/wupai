// Opt-in end-to-end check. Uses isolated app/profile directories and local Maya if installed.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {_electron:electron}=require('playwright');
const {findMaya}=require('../desktop/maya-preview.cjs');
const run=promisify(execFile);

(async()=>{
 const root=path.join(__dirname,'..'),temp=await fs.mkdtemp(path.join(os.tmpdir(),'wupai-maya-ui-'));
 let app;
 try{
  await Promise.all([
   run(process.execPath,['build-safari.cjs','--native','--desktop','--output',path.join(temp,'desktop-web/index.html')],{cwd:root}),
   fs.cp(path.join(root,'desktop'),path.join(temp,'desktop'),{recursive:true}),
   fs.writeFile(path.join(temp,'package.json'),JSON.stringify({name:'wupai-maya-ui',version:'2.0.0',main:'desktop/main.cjs'}))
  ]);
  app=await electron.launch({args:[temp],env:{...process.env,WUPAI_TEST:'1',WUPAI_TEST_PROFILE:path.join(temp,'profile')},timeout:60000});
  const page=await app.firstWindow();
  await page.waitForFunction(()=>typeof document.querySelector('#fruit-file')?.onchange==='function');
  for(const ext of ['ma','mb']){
   const testName='Study-'+ext;
   await page.locator('#fruit-file').setInputFiles([
    {name:testName+'.'+ext,buffer:await fs.readFile(path.join(__dirname,'fixtures/maya-shapes.'+ext)),mimeType:'application/octet-stream'},
    {name:'albedo.png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGP4z8DA8J8BAAf/Af8Bf4mnAAAAAElFTkSuQmCC','base64'),mimeType:'image/png'}
   ]);
   await page.locator('[data-model-id]').filter({hasText:testName}).first().click();
   await page.waitForFunction(name=>window.SAFARI_VIEWER?.root?.sourceFile?.name===name,testName+'.zip');
   const result=await page.evaluate(async()=>{
    const v=window.SAFARI_VIEWER,tex=v.meshes.flatMap(mesh=>[mesh.material].flat()).find(mat=>mat.map)?.map;
    const glb=await v.exportGLB(),json=JSON.parse(new TextDecoder().decode(glb.subarray(20,20+new DataView(glb.buffer,glb.byteOffset).getUint32(12,true))));
    return {count:v.meshes.length,width:tex?.image?.width,embedded:json.images?.length};
   });
   assert.deepEqual(result,{count:6,width:2,embedded:1});await page.locator('#back-to-library').click();
  }
  if(await findMaya()){
   for(const ext of ['ma','mb']){
    const testName='Bevel-'+ext;
    await page.locator('#fruit-file').setInputFiles({name:testName+'.'+ext,buffer:await fs.readFile(path.join(__dirname,'fixtures/maya-bevel.'+ext)),mimeType:'application/octet-stream'});
    const card=page.locator('[data-model-id]').filter({hasText:testName}).first();
    await card.click();
    await page.getByRole('button',{name:'使用本机 Maya 补读'}).click();
    await page.waitForFunction(name=>window.SAFARI_VIEWER?.root?.sourceFile?.name===name&&!document.querySelector('.archive-details[open]'),testName+'.ma',{timeout:60000});
    const result=await page.evaluate(()=>{const m=window.SAFARI_VIEWER.meshes[0];return {n:m.geometry.attributes.position.count,color:m.material.color.toArray()}});
    assert.equal(result.n,420);assert.ok(Math.abs(result.color[2]-.64)<1e-6);
    await page.reload();await card.click();
    await page.waitForFunction(name=>window.SAFARI_VIEWER?.root?.sourceFile?.name===name,testName+'.ma');
    await page.locator('#back-to-library').click();
   }
  }
  console.log('Maya ASCII/binary cards, loose textures, native history and cached reopen passed.');
 }finally{await app?.close();await fs.rm(temp,{recursive:true,force:true,maxRetries:4});}
})().catch(e=>{console.error(e);process.exitCode=1;});
