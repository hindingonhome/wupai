import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import inlineBranding from '../scripts/inline-branding.cjs';

test('the launcher uses the approved stone and glass artwork and the font attribution belongs to the wordmark', async () => {
  const icon = await readFile('assets/branding/icon.svg', 'utf8');
  assert.match(icon, /<path id="stone"/);
  assert.match(icon, /<path id="glass"/);
  assert.doesNotMatch(icon, /<text|font-family/);
  const attribution = JSON.parse(await readFile('assets/branding/metrics.json', 'utf8'));
  assert.equal(attribution.asset, 'wordmark.svg');
  assert.equal(attribution.font, 'GenSen Rounded 2 TW Bold');
});

test('the navigation shows the app symbol beside the outlined wordmark in the web and offline versions', async () => {
  const html = await readFile('index.html', 'utf8');
  const identity = html.match(/<a class="identity"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? '';
  assert.match(identity, /src="assets\/branding\/icon\.svg"/);
  assert.match(identity, /src="assets\/branding\/wordmark\.svg"/);
  const offlineIdentity = inlineBranding(identity, '.');
  assert.match(offlineIdentity, /src="data:image\/svg\+xml;base64,/);
  assert.doesNotMatch(offlineIdentity, /src="assets\//);
  assert.ok(html.includes('<title>物派-素材管理软件'));
  assert.ok(html.includes('rel="apple-touch-icon" sizes="180x180" href="assets/branding/icon-180.png"'));
  assert.ok(html.includes('class="startup-stone" src="assets/branding/startup-stone.png"'));

  const wordmark = await readFile('assets/branding/wordmark.svg', 'utf8');
  assert.match(wordmark, /<path\s/);
  assert.doesNotMatch(wordmark, /<text|font-family/);
});

test('Android launches with the adaptive mark and displays the separate stone artwork during startup', async () => {
  const config = JSON.parse(await readFile('capacitor.config.json', 'utf8'));
  assert.equal(config.appName, '物派-素材管理软件');
  assert.equal(config.appId, 'cn.chamber.qiwuzhijian');
  const native = await readFile('android/app/src/main/res/values/strings.xml', 'utf8');
  assert.match(native, /name="app_name">物派-素材管理软件</);

  const manifest = await readFile('android/app/src/main/AndroidManifest.xml', 'utf8');
  assert.match(manifest, /android:icon="@mipmap\/wupai_icon"/);
  assert.match(manifest, /android:roundIcon="@mipmap\/wupai_icon"/);
  const res = 'android/app/src/main/res';
  const launcher = await readFile(res + '/mipmap-anydpi-v26/wupai_icon.xml', 'utf8');
  assert.match(launcher, /<foreground[^>]*android:drawable="@drawable\/wupai_icon"/);
  const styles = await readFile(res + '/values/styles.xml', 'utf8');
  assert.match(styles, /windowSplashScreenAnimatedIcon">@drawable\/startup_stone</);
});
