const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {readFile} = require('node:fs/promises');
const {chromium} = require('playwright');
const {previewPart} = require('./preview-part.cjs');

async function main(){
  const legacyHTML=process.env.WUPAI_LEGACY_HTML;
  if(!legacyHTML)throw Error('Set WUPAI_LEGACY_HTML to a local 1.x Desktop offline HTML containing the apple model.');
  const {encodeWork,decodeWork}=await import('../work-project.mjs');
  const work={
    schemaVersion:1,id:'old_apple',name:'旧版苹果',updatedAt:123,
    object:{id:'apple',name:'青苹果',description:'旧版验收模型'},
    surface:{id:'production',settings:{
      repeat:2.75,angle:0,offsetX:0,offsetY:0,color:'#ffffff',roughness:.26,metalness:0,
      projection:'uv',fruitFlow:true,solid:false,original:false,mangoLacquer:false,lacquerVase:false,
      fruitProfile:'apple-production',paletteId:'warm'
    }}, assets:{}
  };
  const oldFile={name:'legacy.wupai-work',mimeType:'application/octet-stream',buffer:Buffer.from(await encodeWork(work).arrayBuffer())};
  const browser=await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{}),
    headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']
  });
  const errors=[];
  try{
    async function newPage(){
      const page=await browser.newPage();
      page.on('pageerror',err=>errors.push(err.message));
      await page.goto(process.env.WUPAI_TEST_URL||'http://127.0.0.1:8765');
      await page.waitForFunction(()=>document.querySelector('#part-preview')?.onclick);
      await page.evaluate(async()=>{window.testViewer=(await import('./app.mjs')).viewer;});
      return page;
    }
    const page=await newPage();
    async function requestOldFile(){
      await page.locator('#open-work-file').setInputFiles(oldFile);
      await page.locator('dialog[open]').filter({hasText:'关联旧版模型'}).waitFor({state:'visible'});
    }
    const snapshot=()=>page.evaluate(()=>({
      kind:testViewer.currentKind,root:testViewer.root?.uuid,
      pose:testViewer.artifactPivot.quaternion.toArray(),title:document.querySelector('#caption-name').textContent
    }));
    await page.locator('#empty-new-part').click();await previewPart(page);
    const original=await snapshot();
    await requestOldFile();
    await page.getByRole('button',{name:'取消',exact:true}).click();
    assert.deepEqual(await snapshot(),original);
    await requestOldFile();
    await page.locator('dialog input[type=file]').setInputFiles('assets/rodin-hand.glb');
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('旧版模型不匹配'));
    assert.deepEqual(await snapshot(),original);

    await requestOldFile();
    await page.locator('dialog input[type=file]').setInputFiles(legacyHTML);
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已打开旧作品的原模型'),null,{timeout:90000});
    const restored=await snapshot();
    assert.equal(restored.kind,'apple');assert.equal(restored.title,'青苹果');
    // Simulate a self-contained record left in IndexedDB by 1.x, then use the
    // current recent-works menu to export it with its original surface metadata.
    await page.evaluate(async record=>{
      const {WorkStore}=await import('./work-project.mjs');
      const store=new WorkStore();
      await store.save({...record,assets:{model:testViewer.root.sourceFile}});
      store.db.close();
    },work);
    await require('./desktop-library-flow.cjs').openExport(page);
    await page.locator('#preferences-recent').click();
    const pending=page.waitForEvent('download');
    await page.locator('.recent-work-export').click();
    const bytes=await readFile(await (await pending).path());
    const saved=await decodeWork(new Blob([bytes]));
    assert.equal(saved.object.id,'apple');
    assert.equal(saved.object.description,'旧版验收模型');
    assert.equal(saved.surface.settings.repeat,2.75);assert.equal(saved.surface.settings.paletteId,'warm');
    assert.equal(saved.surface.settings.fruitProfile,'apple-production');
    const hash=createHash('sha256').update(Buffer.from(await saved.assets.model.arrayBuffer())).digest('hex');
    assert.equal(hash,'bfc97aaf43c988ebb288a378817bcfc21d41f67a66e70e2845a8fae608aebb14');
    const fresh=await newPage();
    assert.equal(await fresh.locator('[data-model-id]').count(),0);
    let relinkPrompts=0;
    await fresh.exposeFunction('onRelinkPrompt',()=>relinkPrompts++);
    await fresh.evaluate(()=>new MutationObserver(mutations=>{
      for(const mutation of mutations)for(const node of mutation.addedNodes){
        if(node.nodeType===1&&node.tagName==='DIALOG'&&node.textContent.includes('关联旧版模型'))window.onRelinkPrompt();
      }
    }).observe(document.body,{childList:true,subtree:true}));
    await fresh.locator('#open-work-file').setInputFiles({name:'self-contained.wupai-work',mimeType:'application/octet-stream',buffer:bytes});
    await fresh.waitForFunction(()=>document.querySelector('#status').textContent.includes('已打开旧作品的原模型'));
    assert.equal(relinkPrompts,0);
    assert.deepEqual(await fresh.evaluate(()=>[testViewer.currentKind,document.querySelector('#caption-name').textContent]),['apple','青苹果']);
    assert.equal(await fresh.locator('[data-model-id]').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS legacy desktop relink, cancel/invalid preserve preview, embedded GLB SHA-256 '+hash+', independent reopen; model bytes '+saved.assets.model.size);
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
