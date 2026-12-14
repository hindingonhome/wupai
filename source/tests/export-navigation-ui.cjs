const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.WUPAI_TEST_URL||'http://127.0.0.1:8765';
const {sourceModel}=require('./desktop-library-flow.cjs');

async function preferencesIO(page){
  await page.locator('#view-toggle').click();
  const section=page.locator('#transfer-section');
  assert.equal(await section.evaluate(el=>el.nextElementSibling.id),'language-section');
  if(!await section.evaluate(el=>el.open))await section.locator('summary').click();
}
async function checkRecent(page){
  const trigger=page.locator('#preferences-recent');
  await preferencesIO(page);
  await trigger.click();
  const panel=page.locator('#recent-works'),close=page.locator('#close-recent-works');
  await panel.waitFor();await page.waitForFunction(()=>document.activeElement.id==='close-recent-works');
  const box=await panel.boundingBox();
  assert.ok(await panel.evaluate(el=>!!el.closest('#transfer-section')));
  assert.ok(box.y>=0 && box.x>=0 && box.x+box.width<=page.viewportSize().width+1 && box.y+box.height<=page.viewportSize().height+1);
  await close.press('Escape');assert.equal(await panel.isVisible(),false);
  assert.ok(await trigger.evaluate(el=>el===document.activeElement));
  await page.locator('#close-view').click();
}
(async()=>{
 const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1396,height:907}});
  await page.goto(url);await page.waitForFunction(()=>document.querySelector('#fruit-file')?.onchange);
  const capture=page.locator('#capture');
  assert.equal(await capture.count(),0);
  assert.deepEqual(await page.locator('header nav > button').evaluateAll(list=>list.slice(0,3).map(b=>b.id)),['new-part-toggle','fruit-toggle','view-toggle']);
  await page.locator('#new-part-toggle').focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'fruit-toggle');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'view-toggle');
  await checkRecent(page);
  await preferencesIO(page);
  const original=page.locator('#export-model'),glb=page.locator('#export-model-glb');
  assert.equal(await original.isDisabled(),true);
  const picking=page.waitForEvent('filechooser');await page.locator('#preferences-import').click();
  await (await picking).setFiles({name:'有说明.stl',mimeType:'application/octet-stream',buffer:sourceModel});
  const selector=page.locator('#transfer-model');
  await selector.locator('option').filter({hasText:'有说明'}).waitFor({state:'attached'});
  await selector.selectOption({label:'有说明'});
  const read=async(button)=>{const downloading=page.waitForEvent('download');await button.click();return require('node:fs').readFileSync(await (await downloading).path());};
  assert.deepEqual(await read(original),sourceModel);
  assert.equal((await read(glb)).toString('ascii',0,4),'glTF');
  const project=Buffer.from('Archive-only project fixture');
  await page.locator('#fruit-file').setInputFiles({name:'冷藏工程.c4d',mimeType:'application/octet-stream',buffer:project});
  await selector.selectOption({label:'冷藏工程'});
  assert.equal(await glb.isDisabled(),true);
  assert.deepEqual(await read(original),project);
  assert.equal(await page.locator('#library-home').isVisible(),true);
  await page.locator('#close-view').click();
  const card=page.locator('#fruit-library .imported-model').filter({hasText:'有说明'});
  await card.click();
  await page.waitForFunction(()=>document.querySelector('#library-home').hidden && document.querySelector('#loading').hidden);
  assert.equal(await capture.count(),0);
  assert.equal(await page.locator('#artifact-info').isVisible(),false);
  const image=page.locator('#export-image');
  await preferencesIO(page);
  assert.equal(await selector.isVisible(),false);
  assert.equal(await page.locator('#transfer-current-name').innerText(),'有说明');
  assert.deepEqual(await read(original),sourceModel);
  assert.equal((await read(glb)).toString('ascii',0,4),'glTF');
  assert.equal((await read(image)).readUInt32BE(0),0x89504e47);
  await page.locator('#close-view').click();
  await page.locator('#back-to-library').click();await preferencesIO(page);
  assert.equal(await selector.locator('option:checked').textContent(),'冷藏工程');
  assert.equal(await image.isVisible(),false);
  assert.deepEqual(await read(original),project);
  const second=Buffer.from(sourceModel.toString().replace('vertex 2 0 0','vertex 5 0 0'));
  await page.locator('#fruit-file').setInputFiles({name:'第二件.stl',mimeType:'application/octet-stream',buffer:second});
  await page.locator('#close-view').click();
  await page.locator('#fruit-library .imported-model').filter({hasText:'第二件'}).click();
  await preferencesIO(page);
  assert.equal(await page.locator('#transfer-current-name').innerText(),'第二件');
  assert.deepEqual(await read(original),second);
  await page.locator('#close-view').click();
  await checkRecent(page);
  await page.setViewportSize({width:320,height:620});
  await checkRecent(page);
  // Open an existing record with a real description to cover both presentation states.
  if(url.startsWith('http')){
    await page.evaluate(async()=>{
      const {CollectionStore}=await import('./collection-store.mjs');
      const store=await new CollectionStore().open();
      const model=store.state.models.find(entry=>entry.name==='有说明');
      await store.restore({...store.state,models:[{...model,description:'原作材料记录'}]});
    });
    await page.reload();await card.click();
    await page.locator('#artifact-info').waitFor();
    assert.equal(await page.locator('#object-description').textContent(),'原作材料记录');
  }
  console.log('PASS Preferences model import, mesh and archive export, legacy works focus, viewer menus and model descriptions');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
