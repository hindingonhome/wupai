if (process.env.WUPAI_TEST_EXECUTABLE) {
 require('./desktop-packaged-smoke.cjs');
} else {
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
(async () => {
 const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'wupai-desktop-'));
 const downloads = path.join(temporary, 'downloads');
 const {emptyLibrary,newPart,importAndExport}=require('./desktop-library-flow.cjs');
 const application = await electron.launch({ args:[process.env.WUPAI_TEST_APP||'.'], env: { ...process.env, WUPAI_TEST: '1', WUPAI_TEST_PROFILE: path.join(temporary, 'profile'), WUPAI_TEST_DOWNLOAD_DIR: downloads,WUPAI_TEST_BLENDER_INBOX:path.join(temporary,'blender') }, timeout: 120000 });
 try {
  const page = await application.firstWindow(); const errors=[]; page.on('pageerror',error=>errors.push(error.message));
  await page.waitForFunction(()=>globalThis.SAFARI_VIEWER && document.querySelector('#loading').hidden, undefined, {timeout:120000});
  assert.equal(await application.evaluate(({ BrowserWindow })=>BrowserWindow.getAllWindows()[0].getTitle()),require('../package.json').productName);
  assert.deepEqual(await page.evaluate(()=>[typeof require, typeof process, typeof Buffer, typeof wupaiDesktop.download]), ['undefined','undefined','undefined','function']);
  const preferences=await application.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences());
  assert.equal(preferences.sandbox,true); assert.equal(preferences.contextIsolation,true); assert.equal(preferences.nodeIntegration,false); assert.equal(preferences.webSecurity,true);
  assert.ok(await page.evaluate(()=>!document.querySelector('nav #help-open')&&!!document.querySelector('#view-panel #help-open')&&document.querySelector('#site-header').contains(document.querySelector('#caption-name'))),'desktop help is in Preferences and the selected model name is in the header');
  await page.locator('#view-toggle').click();await page.locator('#help-open').click();await page.getByRole('tab',{name:'使用许可',exact:true}).click();assert.ok((await page.getByRole('tabpanel').innerText()).includes('仅限个人非商业使用'));await page.keyboard.press('Escape');await page.keyboard.press('Escape');
  await emptyLibrary(page,downloads);
  await newPart(page);await page.locator('#back-to-library').click();await emptyLibrary(page);
  await importAndExport(page,downloads);
  await application.evaluate(()=>{process.env.WUPAI_TEST_CANCEL_DOWNLOAD='1';});
  const cancelled=await page.evaluate(()=>wupaiDesktop.download('data:image/png;base64,iVBORw0KGgo=','cancelled.png'));
  assert.deepEqual(cancelled,{cancelled:true});
  await application.evaluate(()=>{delete process.env.WUPAI_TEST_CANCEL_DOWNLOAD;});
  assert.equal(await page.evaluate(()=>globalThis.QIWU_NATIVE_DOWNLOAD === undefined),true);
  const blocked=await page.evaluate(async()=>{try{await wupaiDesktop.download('https://example.com/remote.png','test.png');return false;}catch{return true;}}); assert.ok(blocked);
  await page.evaluate(()=>{window.open('https://example.com');}); assert.equal(application.windows().length,1);
  const response=await page.evaluate(async()=>{try{return (await fetch('https://example.com')).ok;}catch{return false;}}); assert.equal(response,false);
  assert.deepEqual(errors,[]);
  console.log('DESKTOP_LIBRARY_IMPORT_SOURCE_PNG_ISOLATION_PASS');
 } finally {await application.close(); fs.rmSync(temporary,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
}
