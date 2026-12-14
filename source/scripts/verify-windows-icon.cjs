// Validate both the NSIS launcher and the app inside it, without executing the binaries.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Data, NtExecutable, NtExecutableResource, Resource } = require('resedit');

const root = path.join(__dirname, '..');
const { version, productName } = require('../package.json');
const targets = process.argv.slice(2);
if (!targets.length) targets.push('desktop-output/Wupai-' + version + '-Windows.exe', 'desktop-output/win-unpacked/物派.exe');
const expectedIcons = Data.IconFile.from(fs.readFileSync(path.join(root, 'assets/branding/icon.ico'))).icons;

for (const target of targets) {
  const exe = NtExecutable.from(fs.readFileSync(target), { ignoreCert:true });
  const entries = NtExecutableResource.from(exe).entries;
  const [metadata] = Resource.VersionInfo.fromEntries(entries);
  assert.ok(metadata, 'Missing product metadata in ' + target);
  const [language] = metadata.getAllLanguagesForStringValues();
  const values = metadata.getStringValues(language);
  assert.equal(values.ProductName, productName, 'Unexpected Windows product name in ' + target);
  assert.equal(values.FileVersion.split('.').slice(0, 3).join('.'), version, 'Unexpected version in ' + target);
  const groups = Resource.IconGroupEntry.fromEntries(entries);
  assert.ok(groups.length, 'No icon group in ' + target);
  const group = groups[0];
  assert.ok(expectedIcons.length && group.icons.length === expectedIcons.length, 'Unexpected icon count in ' + target);
  for (const expected of expectedIcons) {
    const icon = group.icons.find(item => item.width === expected.width && item.height === expected.height && item.bitCount === expected.bitCount);
    const size = expected.width || 256;
    assert.ok(icon, 'Missing ' + size + 'px icon in ' + target);
    const resource = entries.find(entry => entry.type === 3 && entry.id === icon.iconID && entry.lang === group.lang);
    const payload = expected.data.isRaw() ? expected.data.bin : expected.data.generate();
    assert.ok(resource && Buffer.from(resource.bin).equals(Buffer.from(payload)), 'Incorrect ' + size + 'px icon in ' + target);
  }
  console.log('Verified Windows icons, product name and version:', target);
}
