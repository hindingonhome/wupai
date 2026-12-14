const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { previewPart } = require('./preview-part.cjs');

async function readDownload(page, button, suffix) {
  const pending = page.waitForEvent('download', { timeout:60000 });
  await page.locator(button).click();
  const download = await pending;
  assert.ok(download.suggestedFilename().endsWith(suffix));
  return fs.readFile(await download.path());
}

(async () => {
  const browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel:process.env.PLAYWRIGHT_CHANNEL } : {}),
    headless:true, args:['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
  });
  try {
    for (const mobile of [false, true]) {
      const context = await browser.newContext({ offline:true, hasTouch:mobile, isMobile:mobile,
        viewport:mobile ? { width:390, height:844 } : { width:1280, height:980 } });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await page.goto(pathToFileURL(path.resolve(mobile ? '物派-Safari离线版.html' : '物派-离线版.html')).href);
      await page.waitForFunction(() => document.querySelector('#empty-new-part')?.onclick);
      assert.ok(await page.locator('#library-home').isVisible());
      assert.equal(await page.locator('#built-in-objects,#empty-examples').count(),0);
      const embeddedModels=await page.evaluate(()=>Object.getOwnPropertyNames(globalThis.MUSEUM_ASSETS).filter(key=>key.endsWith('.glb')));
      assert.deepEqual(embeddedModels,[]);
      await page.locator('#empty-new-part').click();
      await previewPart(page,'torus');
      await require('./desktop-library-flow.cjs').openExport(page);
      const glb = await readDownload(page, '#export-model', '.glb');
      assert.equal(glb.readUInt32LE(0), 0x46546c67);
      const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
      assert.ok(json.meshes.length && json.materials.length);
      assert.ok(![...json.buffers,...(json.images || [])].some(item => item.uri));
      await page.locator('#export-image').waitFor();
      const png = await readDownload(page, '#export-image', '.png');
      assert.equal(png.readUInt32BE(0), 0x89504e47);
      assert.deepEqual(errors, []);
      console.log((mobile ? 'MOBILE' : 'DESKTOP') + '_OFFLINE_LIBRARY_GLB_PNG_DOWNLOAD_PASS', glb.length);
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
