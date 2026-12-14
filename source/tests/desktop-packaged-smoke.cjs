// Portable launchers detach their real Electron child, hiding its inspector stderr.
// Attach to the Chromium port written inside the isolated test profile instead.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const {emptyLibrary,newPart,importAndExport,sourceModel}=require('./desktop-library-flow.cjs');
const progress=stage=>{if(process.env.WUPAI_TEST_REPORT)fs.writeFileSync(process.env.WUPAI_TEST_REPORT,JSON.stringify({stage}));};
(async()=>{
 progress('starting');
 const temporary=fs.mkdtempSync(path.join(os.tmpdir(),'wupai-portable-'));
 const profile=path.join(temporary,'profile'),downloads=path.join(temporary,'downloads');
 const executable=path.resolve(process.env.WUPAI_TEST_EXECUTABLE);
 fs.mkdirSync(profile);
 const launchOptions={env:{...process.env,TMP:temporary,TEMP:temporary,WUPAI_TEST:'1',WUPAI_TEST_PROFILE:profile,WUPAI_TEST_DOWNLOAD_DIR:downloads,WUPAI_TEST_BLENDER_INBOX:path.join(temporary,'blender')},stdio:'ignore',windowsHide:true};
 const child=spawn(executable,['--remote-debugging-port=0'],launchOptions);
 let launchError;
 child.once('error',error=>{launchError=error;});
 let browser;
 try {
  const portFile=path.join(profile,'DevToolsActivePort');
  const deadline=Date.now()+120000;
  while(!fs.existsSync(portFile)){
    if(launchError)throw launchError;
    if(child.exitCode)throw Error('Desktop application failed to launch, exit code '+child.exitCode);
    if(Date.now()>deadline)throw new Error('Portable Chromium debugging port did not appear');
    await delay(200);
  }
  const [port,endpoint]=fs.readFileSync(portFile,'utf8').trim().split(/\r?\n/);
  progress('connecting');
  browser=await chromium.connectOverCDP(`ws://127.0.0.1:${port}${endpoint}`);
  progress('connected');
  const context=browser.contexts()[0];
  const browserSession=await browser.newBrowserCDPSession();
  await browserSession.send('Browser.setDownloadBehavior',{behavior:'default'});
  let page=context.pages().find(page=>page.url().startsWith('wupai:'));
  if(!page)page=await context.waitForEvent('page');
  progress('page');
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.waitForFunction(()=>globalThis.SAFARI_VIEWER&&document.querySelector('#loading').hidden,undefined,{timeout:120000});
  progress('repeat-launch');
  const second=spawn(executable,[],launchOptions);
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{second.kill();reject(Error('Repeated launch did not return to the original window'));},90000);
    second.once('error',error=>{clearTimeout(timer);reject(error);});
    second.once('exit',code=>{clearTimeout(timer);if(code===0)resolve();else reject(Error('Repeated launch exited with '+code));});
  });
  await page.reload();
  await page.waitForFunction(()=>globalThis.SAFARI_VIEWER&&document.querySelector('#loading').hidden,undefined,{timeout:45000});
  progress('ready');
  assert.match(await page.title(),/物派/);
  await require('./card-actions-ui.cjs').checkFonts(page);
  await emptyLibrary(page,downloads);assert.equal(await page.locator('#fruit-panel #library-history').count(),0);assert.equal(typeof await page.evaluate(()=>wupaiDesktop.getExportPreferences()),'object');
  assert.deepEqual(await page.evaluate(()=>[typeof require,typeof process,typeof Buffer,typeof wupaiDesktop.download]),['undefined','undefined','undefined','function']);
  assert.ok(await page.evaluate(()=>!document.querySelector('nav #help-open')&&!!document.querySelector('#view-panel #help-open')&&document.querySelector('#site-header').contains(document.querySelector('#caption-name'))),'desktop help is in Preferences and the selected model name is in the header');
  await page.locator('#view-toggle').click();await page.locator('#help-open').click();await page.getByRole('tab',{name:'使用许可',exact:true}).click();assert.ok((await page.getByRole('tabpanel').innerText()).includes('仅限个人非商业使用'));await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  progress('import-and-export');
  await newPart(page,'torus');
  if(process.env.WUPAI_TOOLBAR_SCREENSHOT){
    await page.mouse.move(24,60);
    await page.screenshot({path:process.env.WUPAI_TOOLBAR_SCREENSHOT});
  }
  await page.locator('#back-to-library').click();await emptyLibrary(page);
  await importAndExport(page,downloads);
  assert.equal(await page.locator('#send-to-blender').count(),0);
  const toolbar=page.locator('.gallery-console'),navigation=page.locator('#view-navigation');
  const upper=await toolbar.boundingBox(),lower=await navigation.boundingBox();
  assert.ok(upper && lower && upper.y+upper.height<lower.y);
  assert.equal(await page.locator('#capture').count(),0);
  const measure=await page.locator('#measure-toggle').boundingBox();
  assert.ok(Math.abs(measure.x+measure.width/2-lower.x-lower.width/2)<1);
  const screenHeight=await page.evaluate(()=>innerHeight);
  assert.ok(upper.y<screenHeight/3 && lower.y+lower.height>screenHeight-50);
  const mode=page.locator('#projection-toggle');
  await mode.click();
  await page.waitForFunction(()=>SAFARI_VIEWER.camera.isOrthographicCamera===true);
  await mode.press('p');
  await page.waitForFunction(()=>SAFARI_VIEWER.camera.isPerspectiveCamera===true);
  await page.locator('#caption-name').dblclick();
  await page.locator('#caption-editor').fill('改名验收');
  await page.locator('#caption-editor').press('Enter');
  await page.waitForFunction(()=>document.querySelector('#caption-name').textContent==='改名验收');
  await require('./desktop-library-flow.cjs').openExport(page);
  assert.equal(await page.locator('#transfer-model').isVisible(),false);
  assert.equal(await page.locator('#transfer-current-name').innerText(),'改名验收');
  if(process.env.WUPAI_PREVIEW_TRANSFER_SCREENSHOT)await page.screenshot({path:process.env.WUPAI_PREVIEW_TRANSFER_SCREENSHOT});
  await page.locator('#export-model').click();
  for(let i=0;i<100 && !fs.existsSync(path.join(downloads,'改名验收.stl'));i++)await delay(100);
  assert.deepEqual(fs.readFileSync(path.join(downloads,'改名验收.stl')),sourceModel);
  await page.locator('#close-view').click();
  assert.ok(await page.evaluate(async()=>{try{await wupaiDesktop.download('https://example.com/test.png','test.png');return false;}catch{return true;}}));
  await page.evaluate(()=>window.open('https://example.com'));assert.equal(context.pages().length,1);
  await page.locator('#back-to-library').click();
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('[data-model-id]'));
  progress('card-menu');
  const card=page.locator('#fruit-panel .imported-model').first();
  await card.click({button:'right'});
  const actions=card.locator('..').getByRole('menu');
  await actions.waitFor();
  await actions.locator('[data-send-blender]').hover();
  await page.waitForFunction(()=>!document.querySelector('#material-tooltip').hidden && document.querySelector('#material-tooltip kbd')?.textContent==='Shift+B');
  await actions.waitFor({state:'hidden',timeout:7500});
  assert.equal(await card.innerText(),'改名验收');
  await card.click({button:'right'});
  await page.getByRole('menuitem',{name:'从素材库删除',exact:true}).click();
  const confirm=page.locator('dialog.confirm-dialog[open]');
  assert.match(await confirm.innerText(),/改名验收/);
  await confirm.getByRole('button',{name:'取消',exact:true}).click();
  assert.equal(await page.locator('#fruit-panel .imported-model').count(),1);

  await page.locator('[data-album=unsorted]').click();
  await page.locator('#file-smart-results').click();
  const filing=page.locator('dialog.album-file-dialog');
  await filing.locator('select').selectOption('');
  await filing.locator('input').fill('验收派');
  await filing.locator('[type=submit]').click();
  await page.waitForFunction(()=>!document.querySelector('[data-album=unsorted]'));
  assert.equal(await page.locator('.custom-section .imported-model').first().innerText(),'改名验收');

  if(process.env.WUPAI_TEST_ZTL_SOURCE){
    const source=path.resolve(process.env.WUPAI_TEST_ZTL_SOURCE);
    const name=path.basename(source);
    await page.locator('#fruit-file').setInputFiles(source);
    await page.locator('#fruit-library .imported-model').getByText(path.parse(name).name,{exact:true}).click();
    await page.waitForFunction(n=>globalThis.SAFARI_VIEWER?.root?.sourceFile?.name===n,name);
    const triangles=await page.evaluate(()=>SAFARI_VIEWER.meshes.reduce((total,m)=>total+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0));
    assert.ok(triangles>0);console.log('Packaged native ZTL triangle count',triangles);
    await page.locator('#back-to-library').click();
  }
  await require('./desktop-library-flow.cjs').openExport(page);
  assert.equal(await page.locator('#transfer-section').evaluate(el=>el.nextElementSibling.id),'language-section');
  await page.locator('#transfer-model').selectOption({label:'改名验收'});
  await page.locator('#export-model-glb').click();
  await page.waitForFunction(()=>!document.querySelector('#export-model-glb').disabled);
  assert.equal(fs.readFileSync(path.join(downloads,'改名验收.glb')).toString('ascii',0,4),'glTF');
  if(process.env.WUPAI_TRANSFER_SCREENSHOT){
    await page.locator('#transfer-section').scrollIntoViewIfNeeded();
    await page.screenshot({path:process.env.WUPAI_TRANSFER_SCREENSHOT});
  }
  await page.locator('#backup-section summary').click();
  await page.locator('#save-library').click();
  await page.waitForFunction(()=>!document.querySelector('#save-library').disabled);
  const backup=path.join(downloads,'Wupai-Library.wupai');
  const {decodeBackup}=await import('../library-backup.mjs');
  const restored=await decodeBackup(new Blob([fs.readFileSync(backup)]));
  assert.deepEqual(Buffer.from(await restored.state.models[0].blob.arrayBuffer()),sourceModel);
  if(process.env.WUPAI_CARD_MENU_SCREENSHOT){
    await page.locator('#close-view').click();
    const shelf=page.locator('details.custom-section').filter({has:page.locator('.imported-model',{hasText:'改名验收'})}).first();
    await shelf.locator('input[type=file]').setInputFiles({name:'顺序验收.stl',mimeType:'application/octet-stream',buffer:sourceModel});
    await shelf.locator('.imported-model',{hasText:'顺序验收'}).waitFor();
    const target=shelf.locator('.imported-model',{hasText:'改名验收'});
    await target.click({button:'right'});
    const action=page.locator('#card-context-menu [data-send-blender]');
    assert.equal(await action.evaluate(el=>el.previousElementSibling.getAttribute('aria-label')),'后移一位');
    await target.locator('..').screenshot({path:process.env.WUPAI_CARD_MENU_SCREENSHOT});
  }
  assert.deepEqual(errors,[]);
  const result={result:'PACKAGED_LIBRARY_IMPORT_ORIGINAL_BYTES_PNG_BACKUP_PASS',executable};
  if(process.env.WUPAI_TEST_REPORT)fs.writeFileSync(process.env.WUPAI_TEST_REPORT,JSON.stringify(result,null,2));
  console.log(result.result+' '+executable);
  browserSession.send('Browser.close').catch(()=>{});browser=null;
 }catch(error){if(process.env.WUPAI_TEST_REPORT)fs.writeFileSync(process.env.WUPAI_TEST_REPORT,JSON.stringify({error:error.stack},null,2));throw error;}finally{
  if(browser){try{const cdp=await browser.newBrowserCDPSession();cdp.send('Browser.close').catch(()=>{});}catch{}}
  await delay(1500);child.kill();
  // The launcher may take a moment to release extraction/profile handles.
  for(let i=0;i<20;i++){try{fs.rmSync(temporary,{recursive:true,force:true});break;}catch{await delay(200);}}
 }
})().catch(error=>{if(process.env.WUPAI_TEST_REPORT)fs.writeFileSync(process.env.WUPAI_TEST_REPORT,JSON.stringify({error:error.stack},null,2));console.error(error);process.exitCode=1;});
