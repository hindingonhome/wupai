const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {chromium} = require('playwright');
const {sourceModel} = require('./desktop-library-flow.cjs');
const url = process.env.WUPAI_TEST_URL || 'http://127.0.0.1:8765';
const payload = (name, buffer=sourceModel) => ({name, mimeType:'application/octet-stream', buffer});

async function nameIs(page, name) {
  await page.waitForFunction(value => document.querySelector('#caption-name').textContent === value, name);
}
async function exported(page, action) {
  const [download] = await Promise.all([page.waitForEvent('download'), action()]);
  return {name:download.suggestedFilename(), bytes:await fs.readFile(await download.path())};
}
async function main(browser) {
  const page = await browser.newPage({viewport:{width:1280,height:840}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.wupaiDesktop = {
      checkBlender:async () => 'test',
      sendToBlender:async (format, bytes, name) => {
        window.sentModel={format,bytes:Array.from(bytes),name};return {imported:1};
      },
      download:async (url, name) => {
        const a=document.createElement('a');a.href=url;a.download=name;a.click();
      },
    };
  });
  await page.goto(url);
  const picker=page.locator('#fruit-file'), caption=page.locator('#caption-name'), input=page.locator('#caption-editor');
  const card=name=>page.locator('#fruit-panel [data-model-id]').filter({hasText:name}).first();
  async function save(id) {
    await require('./desktop-library-flow.cjs').openExport(page);
    const file=await exported(page,()=>page.locator('#'+id).click());
    await page.locator('#close-view').click();return file;
  }
  await picker.setInputFiles([payload('Original.STL'),payload('Other.stl')]);
  await card('Original').click();
  await nameIs(page,'Original');
  assert.equal((await save('export-model')).name,'Original.STL');
  await caption.dblclick();
  await input.fill('Discard');await input.press('Escape');
  await nameIs(page,'Original');
  await caption.press('Enter');await input.fill('   ');await input.press('Enter');
  await nameIs(page,'Original');
  if(await input.isVisible())await input.press('Escape');
  await caption.press('Enter');await input.fill('青马:2026');await input.press('Enter');
  await nameIs(page,'青马:2026');
  const source=await save('export-model');
  assert.equal(source.name,'青马-2026.STL');assert.deepEqual(source.bytes,sourceModel);
  const glb=await save('export-model-glb');
  assert.equal(glb.name,'青马-2026.glb');assert.equal(glb.bytes.toString('ascii',0,4),'glTF');
  const png=await save('export-image');
  assert.equal(png.name,'青马-2026.png');assert.equal(png.bytes.readUInt32BE(0),0x89504e47);
  await page.keyboard.press('Shift+b');await page.waitForFunction(()=>window.sentModel?.name==='青马:2026');
  const sent=await page.evaluate(()=>window.sentModel);
  assert.equal(sent.format,'stl-glb');
  const bytes=Buffer.from(sent.bytes);
  const document=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  assert.equal(document.nodes[document.scenes[document.scene].nodes[0]].name,'青马:2026');
  if(process.env.WUPAI_TEST_BLENDER){
    const os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
    const temp=await fs.mkdtemp(path.join(os.tmpdir(),'wupai-rename-'));
    try{
      const file=path.join(temp,'model.stl.glb');await fs.writeFile(file,bytes);
      const script="import bpy,sys; bpy.ops.import_scene.gltf(filepath=sys.argv[-1]); assert bpy.data.objects.get('青马:2026') is not None";
      execFileSync(process.env.WUPAI_TEST_BLENDER,['--background','--factory-startup','--python-exit-code','1','--python-expr',script,'--',file],{windowsHide:true,timeout:90000});
    }finally{await fs.rm(temp,{recursive:true,force:true});}
  }
  await caption.dblclick();await input.fill('保存在失焦');
  await page.locator('#back-to-library').click();
  await card('保存在失焦').waitFor();
  await page.reload();await card('保存在失焦').click();await nameIs(page,'保存在失焦');
  await caption.dblclick();await input.fill('不可误写');
  await page.locator('#back-to-library').evaluate(button=>button.click());
  await card('Other').click();await nameIs(page,'Other');
  assert.equal((await save('export-model')).name,'Other.stl');
  await page.locator('#back-to-library').click();await card('保存在失焦').waitFor();
  const fixtures=await require('./art-formats.cjs').modelFixtures();
  await picker.setInputFiles(['Textured.zip','Tool.ztl'].map(key=>payload(key,fixtures[key])));
  await card('Textured').click();await caption.dblclick();await input.fill('材质包');await input.press('Enter');
  await nameIs(page,'材质包');
  const zip=await save('export-model');
  assert.equal(zip.name,'材质包.zip');assert.deepEqual(zip.bytes,fixtures['Textured.zip']);
  await page.locator('#back-to-library').click();
  await picker.setInputFiles(payload(zip.name,zip.bytes));await page.locator('[data-model-id]').filter({hasText:'材质包'}).nth(1).click();
  const zipGlb=await save('export-model-glb');
  const json=JSON.parse(zipGlb.bytes.toString('utf8',20,20+zipGlb.bytes.readUInt32LE(12)));
  assert.ok(json.images?.some(image=>Number.isInteger(image.bufferView)),'reimported ZIP retains the texture reference');
  await page.locator('#back-to-library').click();
  await card('Tool').click();
  const details=page.locator('.archive-details');
  await details.locator('input[type=file]').setInputFiles(payload('linked.stl'));
  await details.waitFor({state:'hidden'});await card('Tool').click();
  await details.getByRole('button',{name:'打开关联预览'}).click();
  await caption.dblclick();await input.fill('雕刻工程');await input.press('Enter');await nameIs(page,'雕刻工程');
  const archive=await save('export-model');
  assert.equal(archive.name,'雕刻工程.ztl');assert.deepEqual(archive.bytes,fixtures['Tool.ztl']);
  assert.equal((await save('export-model-glb')).name,'雕刻工程.glb');
  await page.locator('#back-to-library').click();await card('雕刻工程').click();
  const original=await exported(page,()=>details.getByRole('button',{name:'导出原文件'}).click());
  assert.equal(original.name,archive.name);assert.deepEqual(original.bytes,archive.bytes);
  await details.getByRole('button',{name:'关闭',exact:true}).click();
  await page.locator('#view-toggle').click();await page.locator('#backup-section summary').click();
  const backup=await exported(page,()=>page.locator('#save-library').click());
  const {decodeBackup}=await import('../library-backup.mjs');
  const {state}=await decodeBackup(new Blob([backup.bytes]));
  const saved=state.models.find(model=>model.name==='雕刻工程');
  assert.ok(saved.renamed);assert.equal(saved.filename,'Tool.ztl');assert.equal(saved.companion.filename,'linked.stl');
  assert.deepEqual(Buffer.from(await saved.blob.arrayBuffer()),archive.bytes);
  await page.locator('#library-settings-section summary').first().click();
  await page.locator('#preferences-undo').click();await card('Tool').waitFor({state:'attached'});
  if(!await page.locator('#preferences-redo').isVisible())await page.locator('#library-settings-section summary').first().click();
  await page.locator('#preferences-redo').click();await card('雕刻工程').waitFor({state:'attached'});
  assert.deepEqual(errors,[]);
  await page.close();
}

async function touch(browser) {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  await page.goto(url);
  await page.locator('#fruit-file').setInputFiles(payload('青马.stl'));
  await page.locator('.imported-model').first().tap();await nameIs(page,'青马');
  for(const [language,field] of [['zh-CN','模型名称'],['zh-TW','模型名稱'],['en','Model name']]){
    await page.locator('#view-toggle').tap();
    await page.locator('#language-select').selectOption(language);await page.locator('#close-view').tap();
    await page.locator('#caption-name').tap();
    const input=page.getByRole('textbox',{name:field});
    assert.ok(await input.isVisible());
    await input.fill('用戶 '+language);await input.press('Enter');await nameIs(page,'用戶 '+language);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await page.close();
}
(async()=>{
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{await main(browser);await touch(browser);console.log('MODEL_CAPTION_RENAME_EXPORTS_PERSISTENCE_TOUCH_LOCALES_PASS');}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
