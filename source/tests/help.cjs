const {chromium} = require('playwright');
const assert = require('node:assert/strict');

async function checkHelp(browser, mobile) {
  const context = await browser.newContext({
    viewport: mobile ? {width:320, height:568} : {width:1280, height:980},
    hasTouch: mobile,
    isMobile: mobile,
  });
  try {
    const url = process.env.HELP_TEST_URL || 'http://127.0.0.1:8765';
    if (url.startsWith('file:')) await context.setOffline(true);
    const page = await context.newPage();
    await page.goto(url);
    await page.waitForFunction(() => document.querySelector('#startup-splash').hidden);
    const preferences = page.locator('#view-toggle');
    const panel = page.locator('#view-panel');
    const section = panel.locator('#backup-section + details.preference-section#help-section');
    const summary = section.locator(':scope > summary');
    const tabs = section.getByRole('tablist');
    const body = section.getByRole('tabpanel');
    const activate = button => mobile ? button.tap() : button.click();
    async function focused(id) {
      await page.waitForFunction(value => document.activeElement?.id === value, id, {timeout:3000});
    }
    assert.equal(await section.count(), 1, 'a disclosure directly below Configuration & backup');
    assert.equal(await page.locator('nav #help-open').count(), 0);
    assert.equal(await panel.isVisible(), false);
    if (mobile) {
      await preferences.tap();
    } else {
      await preferences.hover();
      await summary.hover();
    }
    assert.equal(await body.isVisible(), false);
    await activate(summary);
    await body.waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0);
    if (!mobile) {
      await page.mouse.move(0,0);
      await page.waitForTimeout(350);
      assert.ok(await panel.isVisible(), 'clicking help pins a hover-opened Preferences');
    }
    assert.equal(await tabs.getByRole('tab').count(),4);
    assert.match(await body.innerText(), /新建基础件/);
    const guide=tabs.getByRole('tab',{name:'使用手册',exact:true});
    await guide.focus();await guide.press('ArrowRight');
    await focused('help-tab-license');
    assert.match(await body.innerText(), /仅限个人非商业使用/);
    await activate(tabs.getByRole('tab',{name:'隐私与数据'}));
    assert.match(await body.innerText(), /不收集分析统计/);
    await tabs.getByRole('tab',{selected:true}).press('End');
    await focused('help-tab-thirdparty');
    assert.match(await body.innerText(), /Fitzwilliam Museum/);
    assert.equal(await body.getAttribute('lang'),'zh-CN');
    assert.equal(await tabs.getByRole('tab',{selected:true}).getAttribute('aria-controls'),await body.getAttribute('id'));
    assert.equal(await body.getAttribute('aria-labelledby'),'help-tab-thirdparty');
    await page.keyboard.press('Tab');
    await focused('help-content-thirdparty');
    await page.keyboard.press('End');
    await page.waitForFunction(()=>document.activeElement.scrollTop>0);
    assert.ok(await body.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'legal text wraps inside the narrow panel');
    const bounds=await body.boundingBox();
    assert.ok(bounds.x>=0 && bounds.x+bounds.width<=page.viewportSize().width+1);
    const fontLicense=body.locator('details').first();
    await activate(fontLicense.locator('summary'));
    assert.ok(await fontLicense.evaluate(el=>el.open));
    await page.keyboard.press('Escape');
    assert.equal(await fontLicense.evaluate(el=>el.open),false);
    assert.ok(await section.evaluate(el=>el.open));
    await page.keyboard.press('Escape');
    await focused('help-open');
    assert.equal(await section.evaluate(el=>el.open),false);
    assert.ok(await panel.isVisible());
    await page.keyboard.press('Enter');await body.waitFor();
    await activate(summary);
    assert.equal(await body.isVisible(),false);
    for(const [lang,name] of [['en','Help & license'],['zh-TW','說明與許可']]){
      await panel.locator('#language-select').selectOption(lang);
      assert.ok((await summary.innerText()).includes(name));
      await activate(summary);
      await tabs.getByRole('tab',{selected:true}).press('Home');
      assert.match(await body.innerText(),/新建基础件/);
      await activate(summary);
    }
    await page.keyboard.press('Escape');
    await focused('view-toggle');
    assert.equal(await panel.isVisible(),false);
    if (!mobile) {
      await preferences.hover();
      await panel.waitFor();
      await preferences.click();
      await page.mouse.move(0, 0);
      // Wait longer than the hover close grace period.
      await page.waitForTimeout(350);
      assert.equal(await panel.isVisible(), true);
      await preferences.click();
      assert.equal(await panel.isVisible(), false);
    }
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL,
    args:['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    await checkHelp(browser, false);
    await checkHelp(browser, true);
    console.log('HELP_INLINE_DISCLOSURE_DESKTOP_TOUCH_FOUR_DOCUMENTS_KEYBOARD_LOCALES_PASS');
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode=1;});
