const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
const {sourceModel}=require('./desktop-library-flow.cjs');
const url=process.env.WUPAI_TEST_URL||'http://127.0.0.1:8765';
const output=process.env.WUPAI_FOCUS_SCREENSHOTS;

async function ring(locator,color){
  const [style,width,paint]=await locator.evaluate(el=>{
    const s=getComputedStyle(el);return [s.outlineStyle,s.outlineWidth,s.outlineColor];
  });
  assert.deepEqual([style,width,paint],['solid','2px',color]);
}
async function selectionPixels(page,input,color,forced){
  const capture=async()=>(await input.screenshot({caret:'hide'})).toString('base64');
  const png=await capture();
  // System Highlight may be translucent. Compare the painted selection against
  // the same focused field without a selection, keeping exact RGB checks for app themes.
  let plain;
  if(forced){
    await input.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length));
    plain=await capture();
    await input.evaluate(el=>el.select());
  }
  return page.evaluate(async({png,plain,color})=>{
    async function read(source){
      const image=new Image();image.src='data:image/png;base64,'+source;await image.decode();
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
      return ctx.getImageData(0,0,image.width,image.height);
    }
    const image=await read(png),{data}=image;
    const baseline=plain && (await read(plain)).data;
    const [r,g,b]=color.match(/[\d.]+/g).map(Number);
    let count=0;
    // Exclude the focus ring, field border and rounded corners.
    for(let y=4;y<image.height-4;y++)for(let x=4;x<image.width-4;x++){
      const i=4*(y*image.width+x);
      if(baseline){
        if(Math.max(...[0,1,2].map(c=>Math.abs(data[i+c]-baseline[i+c])))>32)count++;
      }else if(data[i]===r && data[i+1]===g && data[i+2]===b)count++;
    }
    return count;
  },{png,plain,color});
}
async function check(page,theme,language,forced=false){
  const caption=page.locator('#caption-name'),input=page.locator('#caption-editor');
  await page.goto(url);
  if(theme==='dark'){
    await page.locator('#theme-toggle').click();
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark' && !document.getElementById('theme-toggle').hasAttribute('aria-busy'));
  }
  const colors=await page.evaluate(forced=>{
    const probe=document.createElement('span');probe.style.forcedColorAdjust='none';document.body.append(probe);
    function color(value){probe.style.color=value;return getComputedStyle(probe).color;}
    const result={blue:color('var(--blue)'),ring:color(forced?'Highlight':'var(--blue)'),text:color(forced?'HighlightText':'var(--paper)')};
    probe.remove();return result;
  },forced);
  const pref=page.locator('#view-toggle'),languageSelect=page.locator('#language-select');
  await pref.click();await languageSelect.selectOption(language);await languageSelect.press('Tab');
  await page.keyboard.press('Shift+Tab');await ring(languageSelect,colors.ring);
  const brightness=page.locator('#light-brightness');await brightness.focus();await ring(brightness,colors.ring);
  if(!forced){
    assert.equal(await languageSelect.locator('option:checked').evaluate(el=>getComputedStyle(el).backgroundColor),colors.ring);
    assert.equal(await brightness.evaluate(el=>getComputedStyle(el).accentColor),colors.ring);
  }
  await page.locator('#close-view').click();
  await page.locator('#new-part-toggle').click();
  await page.locator('#part-form input[type=number]').first().focus();
  await ring(page.locator('#part-form input[type=number]').first(),colors.ring);
  await page.locator('#close-part').click();
  const search=page.locator('#library-search');await search.click();
  await ring(page.locator('.library-search-box'),colors.ring);
  await page.locator('#add-collection').click();
  const field=page.locator('dialog input').first();await ring(field,colors.ring);
  await field.press('Escape');
  await page.locator('#fruit-file').setInputFiles({name:'安江川马.stl',mimeType:'application/octet-stream',buffer:sourceModel});
  const card=page.locator('.imported-model').first();
  await card.focus();await card.press('Shift+F10');
  const remove=page.locator('#card-context-menu .context-remove');
  await remove.focus();await ring(remove,colors.ring);
  if(!forced)assert.equal(await remove.evaluate(el=>getComputedStyle(el).color),'rgb(191, 65, 57)');
  await page.keyboard.press('Escape');await card.click();await caption.dblclick();
  await page.evaluate(()=>document.fonts.ready);
  const state=await input.evaluate(el=>{
    const s=getComputedStyle(el),selection=getComputedStyle(el,'::selection');
    return {text:el.value,selection:[el.selectionStart,el.selectionEnd],background:selection.backgroundColor,
      foreground:selection.color,caret:s.caretColor,forced:s.forcedColorAdjust,accent:s.accentColor};
  });
  assert.deepEqual(state.selection,[0,state.text.length]);
  assert.equal(state.text,'安江川马');assert.equal(state.background,colors.ring);assert.equal(state.foreground,colors.text);
  await ring(input,colors.ring);
  assert.equal(state.forced,'auto');
  if(!forced){assert.equal(state.caret,colors.ring);assert.equal(state.accent,colors.ring);}
  const pixels=await selectionPixels(page,input,colors.ring,forced);
  assert.ok(pixels>150,`selection must be visible in the screenshot (ring ${colors.ring}, pixels ${pixels})`);
  if(output){
    await fs.mkdir(output,{recursive:true});
    await page.locator('.nav-inner').screenshot({path:path.join(output,'focus-theme-'+(forced?'forced':theme)+'.png'),caret:'initial'});
  }
  await input.fill('取消这次编辑');await input.press('Escape');
  assert.equal(await caption.innerText(),'安江川马');
  await caption.press('Enter');
  const longName='模型名稱Long'.repeat(15);
  await input.fill(longName);await input.press('Enter');
  await page.waitForFunction(name=>document.querySelector('#caption-name').textContent===name,longName);
  await page.setViewportSize({width:320,height:650});
  assert.ok(await caption.evaluate(el=>el.scrollWidth>el.clientWidth),'the long caption truncates inside the header');
  await caption.press('Space');
  const bounds=await input.boundingBox();
  assert.ok(bounds.x>=0 && bounds.x+bounds.width<=320);
  assert.deepEqual(await input.evaluate(el=>[el.selectionStart,el.selectionEnd]),[0,longName.length]);
  await input.press('End');await input.press('Home');
  assert.equal(await input.evaluate(el=>el.selectionStart),0);
  await input.fill('失焦保存');await pref.click();
  await page.waitForFunction(()=>document.querySelector('#caption-name').textContent==='失焦保存');
  await page.reload();await page.locator('.imported-model').filter({hasText:'失焦保存'}).first().click();
  await page.waitForFunction(()=>document.querySelector('#caption-name').textContent==='失焦保存');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log(theme,language,forced?'forced colors':'theme colors',{ring:colors.ring,selectionText:colors.text,pixels,longName:longName.length});
}
(async()=>{
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    for(const [theme,language,forced] of [['light','zh-CN',false],['dark','zh-TW',false],['light','en',true]]){
      const page=await browser.newPage({viewport:{width:1280,height:840},forcedColors:forced?'active':'none'});
      try{await check(page,theme,language,forced);}finally{await page.close();}
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
