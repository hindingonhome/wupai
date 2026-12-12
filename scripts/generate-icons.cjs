const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const { Data } = require('resedit');

const root = path.resolve(__dirname, '..');
const branding = path.join(root, 'assets/branding');
const androidRes = path.join(root, 'android/app/src/main/res');
const webSizes = [16, 24, 32, 48, 64, 128, 180, 192, 256, 512];
const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const androidSizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };

async function writeResource(resource, data) {
  const file = path.join(androidRes, resource);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, data);
}

function createIco(images) {
  const ico = new Data.IconFile();
  for (const size of icoSizes) {
    ico.icons.push({ data: Data.RawIconItem.from(images.get(size), size, size, 32) });
  }
  return Buffer.from(ico.generate());
}

async function writeAdaptiveIcon({ viewport, background, paths }) {
  const center = viewport / 2;
  const namespace = 'http://schemas.android.com/apk/res/android';
  // Center the mark inside the 66dp safe circle of the 108dp adaptive layer.
  const vector = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<vector xmlns:android="' + namespace + '" android:width="108dp" android:height="108dp"',
    '    android:viewportWidth="' + viewport + '" android:viewportHeight="' + viewport + '">',
    '    <group android:pivotX="' + center + '" android:pivotY="' + center + '"',
    '        android:scaleX="0.72" android:scaleY="0.72">',
    ...paths.map(({ fill, d }) => '        <path android:fillColor="' + fill + '" android:pathData="' + d + '"/>'),
    '    </group>',
    '</vector>',
    '',
  ];
  const adaptive = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<adaptive-icon xmlns:android="' + namespace + '">',
    '    <background android:drawable="@color/wupai_icon_background"/>',
    '    <foreground android:drawable="@drawable/wupai_icon"/>',
    '</adaptive-icon>',
    '',
  ];
  await writeResource('drawable/wupai_icon.xml', vector.join('\n'));
  await writeResource('values/wupai_icon_background.xml',
    '<resources><color name="wupai_icon_background">' + background + '</color></resources>\n');
  await writeResource('mipmap-anydpi-v26/wupai_icon.xml', adaptive.join('\n'));
}

async function generate() {
  const svg = await fs.readFile(path.join(branding, 'icon.svg'), 'utf8');
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });
    const vector = await page.evaluate(source => {
      const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
      const svg = doc.documentElement;
      const box = svg.viewBox.baseVal;
      const tile = svg.querySelector(':scope > rect#tile');
      const paths = [...svg.querySelectorAll(':scope > path')];
      if (!tile || !paths.length || box.x || box.y || box.width !== box.height) {
        throw new Error('Expected a square icon with a background tile and filled artwork paths.');
      }
      for (const node of [tile, ...paths]) {
        if (!/^#[0-9a-f]{6}$/i.test(node.getAttribute('fill')) || node.hasAttribute('transform')) {
          throw new Error('Expected solid fill colors and source coordinates for the Android vector.');
        }
      }
      return {
        viewport: box.width,
        background: tile.getAttribute('fill'),
        paths: paths.map(node => ({ fill: node.getAttribute('fill'), d: node.getAttribute('d') })),
      };
    }, svg);

    const src = Buffer.from(svg).toString('base64');
    await page.setContent('<style>html,body,img{margin:0;width:100%;height:100%;display:block}</style><img alt="" src="data:image/svg+xml;base64,' + src + '">');
    await page.locator('img').evaluate(image => image.decode());
    const images = new Map();
    for (const size of new Set([...webSizes, ...Object.values(androidSizes)])) {
      await page.setViewportSize({ width: size, height: size });
      images.set(size, await page.screenshot({ omitBackground: true }));
    }
    for (const size of webSizes) {
      const name = size === 512 ? 'icon.png' : 'icon-' + size + '.png';
      await fs.writeFile(path.join(branding, name), images.get(size));
    }
    const ico = createIco(images);
    assert.equal(Data.IconFile.from(ico).icons.length, icoSizes.length);
    await fs.writeFile(path.join(branding, 'icon.ico'), ico);
    for (const [density, size] of Object.entries(androidSizes)) {
      await writeResource('mipmap-' + density + '/wupai_icon.png', images.get(size));
    }
    await writeAdaptiveIcon(vector);
  } finally {
    await browser.close();
  }
}

generate().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
