import test from 'node:test';
import assert from 'node:assert/strict';
import runtimeAssets from '../scripts/runtime-assets.cjs';
import { platformFiles } from '../scripts/platform-files.mjs';

test('desktop and mobile packages start with an empty model library',()=>{
  assert.ok(runtimeAssets.every(([file])=>file.startsWith('./assets/decoders/') || file==='./assets/mobile-museum.hdr'));
  for(const files of Object.values(platformFiles('2.0.0')))assert.ok(!files.some(f=>f.name.startsWith('Models/')));
});

test('platform ZIPs group their app, backup HTML, guide, notices and changelog', () => {
  const plan = platformFiles('2.0.0');
  assert.deepEqual(Object.keys(plan), ['Desktop', 'Android', 'iPhone', 'Linux']);
  assert.ok(plan.Android.some(file => file.source.endsWith('-Android.apk')));
  assert.ok(plan.Android.some(file => file.source.endsWith('-Android-Offline.html')));
  assert.ok(plan.Desktop.some(file => file.source.endsWith('-Windows.exe') && file.name === '物派-素材管理软件.exe'));
  assert.ok(plan.Linux.some(file => file.source.endsWith('-Linux.AppImage') && file.mode === 0o100755));
  assert.ok(plan.Linux.some(file => file.name === 'Launch.sh' && file.mode === 0o100755));
  for (const [platform, files] of Object.entries(plan)) {
    const desktop = ['Desktop', 'Linux'].includes(platform);
    assert.equal(files.some(file => file.name === 'Backup-HTML/Wupai.html'), desktop);
    assert.ok(!files.some(file => file.name === 'Blender/wupai_blender_bridge.py'));
    assert.ok(!files.some(file => file.name.endsWith('.usdz')));
    for (const name of ['CHANGELOG.md', 'User-Guide.md', 'Quick-Start.pdf', 'LICENSE.txt', 'Licenses/CC-BY-4.0.txt', 'Licenses/Assets.md', 'Licenses/rhino3dm.txt']) {
      assert.ok(files.some(file => file.name === name), platform + ' includes ' + name);
    }
  }
});
