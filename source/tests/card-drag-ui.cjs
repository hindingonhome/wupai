const {chromium}=require('playwright');
const assert=require('node:assert/strict');

const url=process.env.WUPAI_TEST_URL||'http://127.0.0.1:8765';
const cards=container=>container.locator('.imported-model[data-model-id]');
const card=(container,label)=>cards(container).filter({hasText:new RegExp('^'+label+'$')});
function model(name){
  const obj='o '+name+'\nv 0 0 0\nv 2 0 0\nv 0 1 0\nf 1 2 3\n';
  return {name:name+'.obj',mimeType:'application/octet-stream',buffer:Buffer.from(obj)};
}
async function order(container,names,timeout=8000){
  await container.page().waitForFunction(({id,names})=>{
    const labels=Array.from(document.querySelectorAll('#'+CSS.escape(id)+' .imported-model[data-model-id]'),e=>e.textContent.trim());
    return JSON.stringify(labels)===JSON.stringify(names);
  },{id:await container.getAttribute('id'),names},{timeout}).catch(async error=>{
    throw Error('Expected '+JSON.stringify(names)+' in '+await container.getAttribute('id')+'; found '+JSON.stringify(await cards(container).allTextContents())+'; last release '+JSON.stringify(container.page().lastRelease)+'; '+error.message);
  });
}
async function point(locator,fraction=.5){
  const box=await locator.boundingBox();
  assert.ok(box && box.width && box.height,'gesture target is visible');
  return {x:box.x+box.width*fraction,y:box.y+box.height*.5};
}
async function beginDrag(page,source){
  await source.scrollIntoViewIfNeeded();
  const p=await point(source);
  await page.mouse.move(p.x,p.y);await page.mouse.down();
  await page.mouse.move(p.x+12,p.y+2,{steps:3});
  await page.locator('body.card-dragging').waitFor({timeout:3500});
}
async function releaseAt(page,target,fraction=.5){
  await target.scrollIntoViewIfNeeded();
  // A card at the viewport edge can sit behind a visible drop destination.
  await target.evaluate(el=>{
    const r=el.getBoundingClientRect();
    if(!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))el.scrollIntoView({block:'center'});
  });
  let p=await point(target,fraction);
  await page.mouse.move(p.x,p.y,{steps:18});
  p=await point(target,fraction);
  await page.mouse.move(p.x,p.y);
  page.lastRelease=await page.evaluate(({x,y})=>{const el=document.elementFromPoint(x,y);return {x,y,hit:el?.outerHTML.slice(0,220),shelf:el?.closest('[data-collection-id]')?.dataset.collectionId};},p);
  await page.mouse.up();
}
async function contextRemove(page,source){
  await source.click({button:'right'});
  const menu=page.getByRole('menu');
  await menu.waitFor();
  await menu.getByRole('menuitem',{name:'从素材库删除',exact:true}).click();
  const dialog=page.locator('dialog.confirm-dialog[open]');
  await dialog.waitFor();
  return dialog;
}
async function trashBounds(page){
  const bin=await page.locator('[data-card-dropzone="delete"]').boundingBox();
  const {width,height}=page.viewportSize();
  assert.ok(bin.width>=100 && bin.width<=140 && bin.height>=44);
  assert.ok(Math.abs(bin.x+bin.width/2-width/2)<1 && height-bin.y-bin.height>=13);
  const row=await page.locator('.card-drop-shelf-row').boundingBox();
  assert.ok(row.y+row.height<=bin.y-6);
  return bin;
}
async function addShelf(page,name){
  await page.locator('#add-collection').click();
  await page.locator('dialog input').fill(name);
  await page.locator('dialog').getByRole('button',{name:'保存',exact:true}).click();
  const shelf=page.locator('details.custom-section').filter({has:page.locator('summary').getByText(name,{exact:true})});
  await shelf.waitFor();
  return shelf;
}
async function desktop(browser){
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  try{
    await page.goto(url);
    await page.waitForFunction(()=>typeof document.querySelector('#fruit-file')?.onchange==='function');
    const main=page.locator('#fruit-library');
    const emptyShelf=await addShelf(page,'空架');
    const destination=await addShelf(page,'展架');
    await page.locator('#fruit-file').setInputFiles(['Alpha','Bravo','Charlie'].map(model));
    await destination.locator('input[type=file]').setInputFiles(['Delta','Echo'].map(model));
    await order(main,['Alpha','Bravo','Charlie']);await order(destination,['Delta','Echo']);
    assert.equal(await page.locator('.personal-model .remove-import:visible').count(),0);

    await beginDrag(page,card(main,'Alpha'));
    await releaseAt(page,card(main,'Bravo'),.78);
    await order(main,['Bravo','Alpha','Charlie']);
    await page.reload();await order(main,['Bravo','Alpha','Charlie']);

    // Drop into the empty shelf before it has any target cards.
    const emptySummary=emptyShelf.locator('summary').first();
    if(await emptyShelf.evaluate(e=>e.open))await emptySummary.click();
    await beginDrag(page,card(main,'Alpha'));
    const chip=page.locator('[data-drop-collection="'+await emptyShelf.getAttribute('data-collection-id')+'"]');
    await chip.waitFor();
    await releaseAt(page,emptySummary);
    await order(main,['Bravo','Charlie']);await order(emptyShelf,['Alpha']);
    if(!await emptyShelf.evaluate(e=>e.open))await emptySummary.click();
    await beginDrag(page,card(emptyShelf,'Alpha'));
    await releaseAt(page,card(destination,'Echo'),.22);
    await order(destination,['Delta','Alpha','Echo']);await order(emptyShelf,[]);
    await beginDrag(page,card(destination,'Alpha'));
    await releaseAt(page,card(main,'Bravo'),.78);
    await order(main,['Bravo','Alpha','Charlie']);await order(destination,['Delta','Echo']);

    // Pressing Escape aborts a drag without showing a destructive dialog.
    await beginDrag(page,card(main,'Alpha'));await page.keyboard.press('Escape');await page.mouse.up();
    await order(main,['Bravo','Alpha','Charlie']);assert.equal(await page.locator('dialog[open]').count(),0);
    const trash=page.locator('[data-card-dropzone="delete"]');
    assert.equal(await trash.count(),0);
    await beginDrag(page,card(main,'Alpha'));
    assert.equal(await trash.isVisible(),true,'show a compact delete target during the drag');
    await trashBounds(page);
    const bin=await point(trash);
    await page.mouse.move(bin.x,bin.y);await page.locator('[data-card-dropzone="delete"].is-over').waitFor();
    const {width,height}=page.viewportSize();
    await page.mouse.move(width-3,height-3,{steps:10});
    await page.locator('[data-card-dropzone="delete"].is-over').waitFor({state:'detached'});
    await page.mouse.up();
    assert.equal(await page.locator('dialog[open], [role=menu]:visible').count(),0);
    await order(main,['Bravo','Alpha','Charlie']);
    const canceled=await contextRemove(page,card(main,'Alpha'));
    assert.ok((await canceled.innerText()).includes('Alpha'));
    await canceled.getByRole('button',{name:'取消',exact:true}).click();
    await order(main,['Bravo','Alpha','Charlie']);
    await beginDrag(page,card(main,'Alpha'));await releaseAt(page,trash);
    const confirmed=page.locator('dialog.confirm-dialog[open]');
    assert.ok((await confirmed.innerText()).includes('Alpha'));assert.equal(await trash.count(),0);
    await confirmed.getByRole('button',{name:'确认删除',exact:true}).click();
    await order(main,['Bravo','Charlie']);
    await page.locator('#view-toggle').click();
    const group=page.locator('details').filter({has:page.locator('#preferences-undo')}).last();
    if(!await group.evaluate(e=>e.open))await group.locator('summary').first().click();
    await page.locator('#preferences-undo').click();
    await order(main,['Bravo','Alpha','Charlie']);
    await page.reload();await order(main,['Bravo','Alpha','Charlie']);
    assert.deepEqual(errors,[]);
    console.log('PASS mouse reorder, cross-shelf insertion, precise trash hit and exit, right-click cancellation, confirmed deletion, undo and persistence');
  }finally{await page.close();}
}
async function touch(browser){
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const page=await context.newPage(), client=await context.newCDPSession(page);
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  const send=(type,p)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p.x,y:p.y,radiusX:2,radiusY:2,id:1}]:[]});
  const names=Array.from({length:12},(_,i)=>'Touch'+String(i+1).padStart(2,'0'));
  try{
    await page.goto(url);
    await page.waitForFunction(()=>typeof document.querySelector('#fruit-file')?.onchange==='function');
    const mobileShelf=await addShelf(page,'随身收藏');
    await page.locator('#fruit-file').setInputFiles(names.map(model));
    const main=page.locator('#fruit-library');await order(main,names,60000);
    const target=card(main,'Touch05');
    await target.scrollIntoViewIfNeeded();const pos=await point(target);
    const scroller=await target.evaluateHandle(el=>{
      for(let p=el.parentElement;p;p=p.parentElement){
        if(p.scrollHeight>p.clientHeight+10 && /auto|scroll/.test(getComputedStyle(p).overflowY))return p;
      }
      return document.scrollingElement;
    });
    const state=await scroller.evaluate(e=>({top:e.scrollTop,remaining:e.scrollHeight-e.clientHeight-e.scrollTop}));
    const delta=state.remaining>=75?-75:75;
    await send('touchStart',pos);
    for(let i=1;i<=5;i++)await send('touchMove',{x:pos.x,y:pos.y+delta*i/5});
    await send('touchEnd');
    await page.waitForFunction(({el,top})=>Math.abs(el.scrollTop-top)>4,{el:scroller,top:state.top},{timeout:2500});
    assert.equal(await page.locator('body.card-dragging,dialog[open]').count(),0);
    await order(main,names);
    // Holding a finger still until release opens management; swiping normally keeps scrolling.
    await target.scrollIntoViewIfNeeded();const hold=await point(target);
    await send('touchStart',hold);
    await new Promise(resolve=>setTimeout(resolve,520));
    assert.equal(await page.locator('body.card-dragging,[data-card-dropzone]:visible').count(),0);
    await send('touchEnd');
    await page.getByRole('menu').getByRole('menuitem',{name:'从素材库删除',exact:true}).tap();
    const dialog=page.locator('dialog.confirm-dialog[open]');
    await dialog.waitFor();
    assert.ok((await dialog.innerText()).includes('Touch05'));
    await dialog.getByRole('button',{name:'取消',exact:true}).tap();
    await order(main,names);
    await target.scrollIntoViewIfNeeded();const start=await point(target);
    await send('touchStart',start);await new Promise(resolve=>setTimeout(resolve,500));
    await send('touchMove',{x:start.x+27,y:start.y});
    await send('touchMove',{x:start.x+32,y:start.y});
    await page.locator('body.card-dragging').waitFor({timeout:2500});
    const shelfChip=page.locator('[data-drop-collection="'+await mobileShelf.getAttribute('data-collection-id')+'"]');
    const end=await point(shelfChip);
    for(let i=1;i<=9;i++)await send('touchMove',{x:start.x+(end.x-start.x)*i/9,y:start.y+(end.y-start.y)*i/9});
    await send('touchEnd');
    await order(main,names.filter(name=>name!=='Touch05'));await order(mobileShelf,['Touch05']);
    assert.equal(await page.locator('dialog[open],[role=menu]:visible').count(),0);
    // Hit testing uses the fingertip and visible pill, including the rounded corners.
    for(const width of [390,320]){
      await page.setViewportSize({width,height:720});
      if(width===320)await page.emulateMedia({reducedMotion:'reduce'});
      const source=card(main,'Touch04'),trash=page.locator('[data-card-dropzone="delete"]');
      async function startTouchDrag(){
        await source.scrollIntoViewIfNeeded();const p=await point(source);
        await send('touchStart',p);
        await page.locator('.drag-ready').waitFor();await send('touchMove',{x:p.x+24,y:p.y});
        await trash.waitFor();return trashBounds(page);
      }
      const bin=await startTouchDrag();
      if(width===320)assert.equal(await page.locator('.card-drop-dock').evaluate(el=>getComputedStyle(el).animationName),'none');
      const middle={x:width/2,y:bin.y+bin.height/2};
      await send('touchMove',middle);await page.locator('.card-drop-trash.is-over').waitFor();
      await send('touchMove',{x:bin.x+1,y:bin.y+1});
      await page.locator('.card-drop-trash.is-over').waitFor({state:'detached'});
      const scrollBefore=await scroller.evaluate(el=>el.scrollTop);
      await send('touchMove',{x:width-2,y:717});
      await page.waitForFunction(({el,top})=>el.scrollTop>top+5,{el:scroller,top:scrollBefore},{timeout:2500});
      await send('touchEnd');
      assert.equal(await page.locator('dialog[open]').count(),0);
      await startTouchDrag();await send('touchMove',middle);await send('touchEnd');
      await dialog.waitFor();assert.ok((await dialog.innerText()).includes('Touch04'));
      await dialog.getByRole('button',{name:width===390?'取消':'确认删除',exact:true}).tap();
      await source.waitFor({state:width===390?'visible':'detached'});
    }
    assert.deepEqual(errors,[]);
    console.log('PASS touch scroll, long-press menu, cross-shelf chip, 390px and 320px trash hit, rounded-corner exit, cancel and confirm');
  }finally{await context.close();}
}
(async()=>{
 const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{await Promise.all([desktop(browser),touch(browser)]);}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
