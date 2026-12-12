const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const url = process.env.WUPAI_TEST_URL || 'http://127.0.0.1:8765';

async function main(){
  const browser = await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL || 'msedge', args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const page = await browser.newPage({viewport:{width:1280,height:860}});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(()=>{window.wupaiDesktop={checkBlender:async()=>'test',sendToBlender:async()=>({imported:1})};});
    await page.goto(url);
    await page.waitForFunction(()=>document.querySelector('#fruit-file')?.onchange);
    const tip=page.locator('#material-tooltip');
    async function check(locator,label,keys,focus=false){
      if(focus){await page.keyboard.press('Tab');await locator.focus();}else await locator.hover();
      await page.waitForFunction(({label,keys})=>{
        const hint=document.getElementById('material-tooltip');
        return !hint.hidden && hint.innerText.includes(label) && keys.every(key=>Array.from(hint.querySelectorAll('kbd')).some(cap=>cap.textContent===key));
      },{label,keys},{timeout:5000});
      const bounds=await tip.boundingBox(),screen=page.viewportSize();
      assert.ok(bounds.x>=0 && bounds.y>=0 && bounds.x+bounds.width<=screen.width+1 && bounds.y+bounds.height<=screen.height+1);
      assert.ok((await locator.getAttribute('aria-describedby')).split(' ').includes('material-tooltip'));
    }
    await check(page.locator('#theme-toggle'),'切换为深色',['Enter']);
    await page.mouse.move(3,350);
    await tip.waitFor({state:'hidden'});
    await check(page.locator('#add-collection'),'添加新派',['Enter'],true);
    await page.keyboard.press('Escape');
    await tip.waitFor({state:'hidden'});
    await check(page.locator('.library-search-box [data-tooltip]'),'搜索模型',['/']);
    await page.keyboard.press('/');
    assert.ok(await page.locator('#library-search').evaluate(el=>el===document.activeElement));
    await page.keyboard.type('m/');
    assert.equal(await page.locator('#library-search').inputValue(),'m/');
    await page.locator('#library-search').fill('');
    const obj=Buffer.from('v 0 0 0\nv 2 0 0\nv 0 1 0\nf 1 2 3\n');
    await page.locator('#fruit-file').setInputFiles({name:'石雕.obj',mimeType:'application/octet-stream',buffer:obj});
    const card=page.locator('#fruit-library .imported-model').first();
    await check(card,'模型操作',['Shift+F10']);
    assert.ok((await card.getAttribute('aria-describedby')).includes('card-help'));
    await card.click({button:'right'});
    await check(page.locator('#card-context-menu [data-send-blender]'),'发送到 Blender',['Shift+B']);
    await page.keyboard.press('Escape');
    await card.click();
    await check(page.locator('#measure-toggle'),'测量',['M']);
    await page.keyboard.press('m');
    await page.locator('#measure-panel').waitFor();
    await page.keyboard.press('m');
    await page.locator('#measure-panel').waitFor({state:'hidden'});
    await check(page.locator('#projection-toggle'),'切换到正交投影',['P','小键盘 5']);
    assert.equal(await page.locator('#send-to-blender').count(),0);
    await page.locator('#view-toggle').click();
    await page.locator('#language-select').evaluate(el=>{el.value='en';el.dispatchEvent(new Event('change',{bubbles:true}));});
    await check(page.locator('#close-view'),'Close',['Esc']);
    await page.locator('#close-view').click();
    assert.equal(await page.locator('#transfer-section summary').textContent(),'Import and export');
    await page.setViewportSize({width:320,height:650});
    await check(page.locator('#projection-toggle'),'orthographic',['P','Numpad 5']);
    assert.deepEqual(errors,[]);
    console.log('PASS shared mouse/keyboard hints, real and focused shortcuts, per-model description, languages, Esc, 320px bounds');
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
