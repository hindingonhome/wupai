const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {readFile}=require('node:fs/promises');

(async()=>{
  const browser=await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{}),
    headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']
  });
  try {
    const page=await browser.newPage({viewport:{width:1280,height:880}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(process.env.WUPAI_TEST_URL||'http://127.0.0.1:8765');
    await page.waitForFunction(()=>document.querySelector('#add-collection')?.onclick);
    const card=page.locator('[data-model-id]');
    assert.equal(await card.count(),0);
    assert.ok(await page.locator('#library-search').isVisible());
    await page.locator('#add-collection').click();
    await page.locator('dialog input').fill('Studio');
    await page.locator('dialog button').last().click();
    await page.waitForFunction(()=>!!document.querySelector('.custom-section'));
    const shelf=page.locator('.custom-section').first();
    assert.equal(await shelf.locator('summary > .disclosure-chevron').count(),1);
    const shelfId=await shelf.getAttribute('data-collection-id');
    const buffer=await readFile('assets/rodin-hand.glb');
    await shelf.locator('input[type=file]').setInputFiles([
      {name:'First.glb',mimeType:'model/gltf-binary',buffer},
      {name:'Broken.glb',mimeType:'model/gltf-binary',buffer:Buffer.from('broken')},
      {name:'Second.glb',mimeType:'model/gltf-binary',buffer}
    ]);
    await page.waitForFunction(()=>document.querySelectorAll('.custom-section .stored-preview').length===2);
    await page.waitForFunction(()=>document.querySelector('#library-message').textContent.includes('Broken.glb'));
    assert.ok(await page.locator('#library-search').isVisible());
    await page.locator('#fruit-section').evaluate((section,bytes)=>{
      const transfer=new DataTransfer();
      transfer.items.add(new File([new Uint8Array(bytes)],'Drop.glb'));
      section.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
    },[...buffer]);
    await page.waitForFunction(()=>document.querySelectorAll('#fruit-library .stored-preview').length===1);
    const digest=() => page.evaluate(async()=>{
      const {CollectionStore}=await import('./collection-store.mjs');
      const store=await new CollectionStore().open();
      const dig=async blob=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].join(',');
      return Promise.all(store.state.models.map(async m=>({id:m.id,collectionId:m.collectionId,name:m.name,model:await dig(m.blob),preview:m.thumbnail?await dig(m.thumbnail):null})));
    });
    const before=await digest();
    assert.deepEqual(before.map(m=>m.name),['First','Second','Drop']);
    assert.ok(before.every(m=>m.preview));
    await page.locator('#library-search').fill('sEco');
    assert.deepEqual(await page.locator('[data-model-id]:visible').allTextContents(),['Second']);
    await page.locator('#library-search').fill('studIO');
    assert.deepEqual(await page.locator('[data-model-id]:visible').allTextContents(),['First','Second']);
    await page.locator('#library-search').fill('missing');
    assert.ok(await page.locator('.shelf-no-results').isVisible());
    await page.locator('#library-search').fill('');
    const second=page.locator('.personal-model').filter({has:page.getByRole('button',{name:'Second',exact:true})});
    async function move(target,selector){
      await second.locator('[data-model-id]').click({button:'right'});
      await page.getByRole('menuitem',{name:'移到其他派…'}).click();
      await page.locator('dialog select').selectOption(target);
      await page.locator('dialog button').last().click();
      await page.waitForFunction(s=>Array.from(document.querySelectorAll(s)).some(b=>b.textContent==='Second'),selector);
    }
    await move('default:uncategorized','#fruit-library [data-model-id]');
    await move(shelfId,'.custom-section [data-model-id]');
    assert.deepEqual(await digest(),before);
    await page.reload();
    await page.waitForFunction(()=>document.querySelectorAll('.stored-preview').length===3);
    assert.deepEqual(await digest(),before);
    const concurrency=await page.evaluate(async()=>{
      const {CollectionStore}=await import('./collection-store.mjs');
      const first=await new CollectionStore().open(),stale=await new CollectionStore().open();
      await first.addCollection('第一个窗口');
      try{await stale.addCollection('第二个窗口');}catch{}
      const latest=await new CollectionStore().open();
      return latest.state.collections.map(c=>c.name);
    });
    assert.ok(concurrency.includes('第一个窗口'),'a second window must preserve a committed library');
    assert.deepEqual(errors,[]);
    console.log('PASS empty library, create shelf, mixed batch, drop, thumbnails, query, moves, persistence');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
