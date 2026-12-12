const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {sourceModel}=require('./desktop-library-flow.cjs');
const url=process.env.WUPAI_TEST_URL||'http://127.0.0.1:8765';

(async()=>{
 const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage();
  await page.addInitScript(()=>{
   Object.defineProperty(window,'showDirectoryPicker',{value:undefined,configurable:true});
   const open=IDBFactory.prototype.open;
   IDBFactory.prototype.open=function(name,...rest){
    const problem=sessionStorage.getItem('simulate-library-read');
    if(name==='wupai-personal-library' && problem)throw new DOMException('Simulated opening failure',problem);
    return open.call(this,name,...rest);
   };
  });
  await page.goto(url);
  await page.waitForFunction(()=>document.querySelector('#fruit-file')?.onchange);
  await page.locator('#fruit-file').setInputFiles({name:'原有模型.stl',mimeType:'application/octet-stream',buffer:sourceModel});
  const card=page.locator('#fruit-library .imported-model');
  await card.filter({hasText:'原有模型'}).waitFor();
  await page.evaluate(()=>sessionStorage.setItem('simulate-library-read','UnknownError'));
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#part-preview')?.onclick);
  await page.locator('#new-part-toggle').click();
  await page.locator('#part-save').click();
  await page.locator('#part-error').waitFor();
  assert.match(await page.locator('#part-error').textContent(),/重新|重试/);
  assert.doesNotMatch(await page.locator('#part-error').textContent(),/权限/);
  await page.evaluate(()=>sessionStorage.removeItem('simulate-library-read'));
  await page.locator('#part-save').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('基础件已加入派库'));
  await page.reload();await card.filter({hasText:'长方体'}).waitFor();
  assert.equal(await card.count(),2);
  await page.evaluate(()=>sessionStorage.setItem('simulate-library-read','SecurityError'));
  await page.reload();await page.locator('#library-read-error').waitFor();
  assert.match(await page.locator('#library-read-error').innerText(),/权限/);
  assert.equal(await page.locator('#library-empty').isVisible(),false);
  await page.locator('#view-toggle').click();
  await page.locator('#backup-section summary').click();
  const downloads=[];page.on('download',file=>downloads.push(file.suggestedFilename()));
  assert.ok(await page.locator('#choose-export-directory').isDisabled());
  await page.locator('#save-library').click();
  await page.waitForFunction(()=>document.querySelector('#preferences-message').textContent.includes('权限'));
  assert.deepEqual(downloads,[]);
  assert.ok(await page.locator('#choose-export-directory').isDisabled());
  await page.locator('#close-view').click();
  await page.evaluate(()=>sessionStorage.removeItem('simulate-library-read'));
  await page.locator('#retry-library').click();
  await card.filter({hasText:'原有模型'}).waitFor();
  assert.equal(await card.count(),2);
  assert.equal(await page.locator('#library-read-error').isVisible(),false);
  console.log('PASS retry basic part after startup failure, preserve previous records, distinguish denied storage, prevent empty backups, reopen without reload');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
