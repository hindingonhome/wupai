const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {previewPart}=require('./preview-part.cjs');

const sourceModel=Buffer.from('solid Study\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 2 0 0\nvertex 0 3 0\nendloop\nendfacet\nendsolid Study\n');

async function openExport(page){
  if(!await page.locator('#view-panel').isVisible())await page.locator('#view-toggle').click();
  const section=page.locator('#transfer-section');
  if(!await section.evaluate(el=>el.open))await section.locator('summary').click();
}

async function emptyLibrary(page){
  assert.ok(await page.locator('#library-home').isVisible());
  assert.equal(await page.locator('[data-model-id]').count(),0);
  assert.equal(await page.locator('#lab-toggle,#save-blender-addon').count(),0);
  assert.equal(await page.locator('#send-to-blender').isVisible(),false);
}

async function newPart(page,kind){
  await page.locator('#new-part-toggle').click();
  await previewPart(page,kind);
  assert.ok(await page.evaluate(()=>SAFARI_VIEWER.meshes.length>0));
}

async function importAndExport(page,downloads){
  await page.locator('#fruit-file').setInputFiles({name:'Study.stl',mimeType:'application/octet-stream',buffer:sourceModel});
  await page.locator('[data-model-id]').filter({hasText:'Study'}).first().click();
  await page.waitForFunction(()=>SAFARI_VIEWER.root && !SAFARI_VIEWER.switching);
  assert.equal(await page.locator('#send-to-blender').count(),0);
  async function save(id){
    await page.evaluate(()=>document.querySelector('#status').textContent='等待保存');
    await openExport(page);
    await page.locator(id).click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已导出'));
  }
  await save('#export-model');
  assert.deepEqual(fs.readFileSync(path.join(downloads,'Study.stl')),sourceModel);
  await save('#export-model-glb');
  assert.equal(fs.readFileSync(path.join(downloads,'Study.glb')).readUInt32LE(0),0x46546c67);
  await save('#export-image');
  const image=fs.readdirSync(downloads).find(name=>name.endsWith('.png'));
  assert.equal(fs.readFileSync(path.join(downloads,image)).readUInt32BE(0),0x89504e47);
  await page.locator('#close-view').click();
}

module.exports={openExport,emptyLibrary,newPart,importAndExport,sourceModel};
