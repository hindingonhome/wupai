const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {previewPart}=require('./preview-part.cjs');

(async()=>{
 const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:860}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.WUPAI_TEST_URL||'http://127.0.0.1:8765');
  await page.waitForFunction(()=>document.querySelector('#add-collection')?.onclick);
  assert.equal(await page.locator('#lab-toggle,#workbench,.quick-patterns,#save-blender-addon').count(),0);
  await page.locator('#fruit-file').setInputFiles({name:'sculpture_scan.ztl',mimeType:'application/octet-stream',buffer:Buffer.from('original archive')});
  await page.locator('.file-mode').waitFor();
  await page.locator('#add-collection').click();
  await page.locator('.shelf-suggestions').getByRole('button',{name:'雕塑与扫描'}).click();
  assert.equal(await page.locator('dialog input').inputValue(),'雕塑与扫描');
  await page.locator('dialog input').fill('雕塑资料');
  await page.locator('dialog').getByRole('button',{name:'保存'}).click();
  await page.locator('.custom-section summary').filter({hasText:'雕塑资料'}).waitFor();
  await page.locator('#new-part-toggle').hover();await page.locator('#part-panel').waitFor({state:'visible'});
  assert.equal(await page.locator('#built-in-objects,#empty-examples').count(),0);
  await previewPart(page,'cylinder');
  assert.equal(await page.locator('#caption-name').textContent(),'圆柱体');
  for(const width of [390,1280]){
    await page.setViewportSize({width,height:850});
    assert.ok(await page.locator('#back-to-library').isVisible());
    const {w,max}=await page.evaluate(()=>({w:innerWidth,max:document.documentElement.scrollWidth}));
    assert.ok(max<=w+1,JSON.stringify({w,max}));
  }
  await page.locator('#back-to-library').click();
  assert.ok(await page.locator('#library-search').isVisible());
  assert.deepEqual(errors,[]);console.log('PASS generated model preview, library, suggested shelf names, hover menu and narrow viewport');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
