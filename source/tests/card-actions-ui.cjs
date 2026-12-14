const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const url = process.env.WUPAI_TEST_URL || 'http://127.0.0.1:8765';

async function checkFonts(page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const {root} = await cdp.send('DOM.getDocument');
    for (const [selector, family] of [['#home-content .shelf-title h2','SourceHanSerif'], ['#new-part-toggle','SourceHanSans']]) {
      const {nodeId} = await cdp.send('DOM.querySelector',{nodeId:root.nodeId, selector});
      assert.ok(nodeId,selector);
      const {fonts} = await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
      assert.ok(fonts.some(font => font.isCustomFont && font.postScriptName.includes(family)),selector+' '+JSON.stringify(fonts));
    }
  } finally { await cdp.detach(); }
}

async function inspect(page,width) {
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#startup-splash').hidden && document.querySelector('#fruit-file').onchange);
  await checkFonts(page);
  const upload = page.locator('#fruit-file');
  const model = name => ({name:name+'.obj',mimeType:'application/octet-stream',buffer:Buffer.from('v 0 0 0\nv 2 0 0\nv 0 3 0\nf 1 2 3\n')});
  await upload.setInputFiles(['雕塑习作','小件'].map(model));
  const card = page.locator('#fruit-library .imported-model').first();
  const menu = page.getByRole('menu',{name:/模型操作/});
  await card.waitFor();
  await page.locator('#fruit-library .imported-model').nth(1).waitFor();
  const rect = async locator => {const b=await locator.boundingBox();assert.ok(b);return b;};
  const before = await rect(card);
  await card.click({button:'right',position:{x:10,y:30}});
  await menu.waitFor();
  const frame = await rect(card), panel = await rect(menu);
  assert.ok(Math.abs(frame.width-before.width)<=1 && Math.abs(frame.height-before.height)<=1,'opening changes card bounds');
  assert.ok(Math.abs(panel.x+panel.width-frame.x-frame.width)<=1 && Math.abs(panel.y-frame.y)<=1 && Math.abs(panel.height-frame.height)<=1,JSON.stringify({frame,panel}));
  assert.ok(panel.width<frame.width*.65 && panel.x>=0 && panel.x+panel.width<=width,'actions stay in the right portion');
  const reduced=width===320;
  const state=await menu.evaluate(menu=>{
    const style=getComputedStyle(menu);
    const blur=style.backdropFilter || style.webkitBackdropFilter;
    const entry=style.animationDuration;
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    return {blur,entry,connected:menu.isConnected,inert:menu.inert,exit:menu.getAnimations().some(a=>a.effect?.getTiming().duration===145)};
  });
  assert.match(state.blur,/blur/);
  assert.equal(state.connected,!reduced);
  assert.equal(state.exit,!reduced);
  if(!reduced)assert.ok(state.inert && parseFloat(state.entry)>0);
  // Reopen before the previous exit animation can finish.
  await card.press('Shift+F10');
  await menu.waitFor();
  await page.waitForTimeout(225);
  assert.equal(await card.locator('..').locator('.model-context-menu').count(),1);
  const output=process.env.WUPAI_CARD_SCREENSHOTS;
  if(output){fs.mkdirSync(output,{recursive:true});await card.locator('..').screenshot({path:path.join(output,'card-actions-'+width+'.png')});}
  if(width>=1000){
    // Start the timed sequence after any screenshot or layout inspection.
    if(await menu.isVisible())await page.keyboard.press('Escape');
    await card.press('Shift+F10');
    await menu.waitFor();
    await page.waitForTimeout(2900);
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(2500);
    assert.ok(await menu.isVisible(),'keyboard activity renews the idle timeout');
    await menu.waitFor({state:'hidden',timeout:3500});
    assert.ok(await card.evaluate(el=>el===document.activeElement),'idle dismissal restores focus');
    assert.deepEqual(await rect(card),before);
    await card.press('Shift+F10');
    await menu.getByRole('menuitem',{name:'从素材库删除'}).click();
    await page.waitForTimeout(5100);
    await page.getByRole('dialog').getByRole('button',{name:'取消'}).click();
    assert.equal(await page.locator('#fruit-library .imported-model').count(),2);
  } else {
    await page.keyboard.press('Escape');
    assert.equal(await menu.count(),0);
  }
}

async function main(){
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || 'msedge',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    for(const width of [1280,390,320]){
      const context=await browser.newContext({viewport:{width,height:850},hasTouch:width<500,isMobile:width<500,reducedMotion:width===320?'reduce':'no-preference'});
      if(url.startsWith('file:'))await context.setOffline(true);
      try{await inspect(await context.newPage(),width);}finally{await context.close();}
    }
    console.log('PASS actual heading/menu fonts, card alignment, five-second timeout, keyboard, independent confirmation, 320/390px');
  }finally{await browser.close();}
}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={checkFonts};
