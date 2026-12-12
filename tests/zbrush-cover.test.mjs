import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {decodeZBrushCover, readZBrushCover} from '../zbrush-preview.mjs';

const {validateInput} = createRequire(import.meta.url)('../desktop/zbrush-bridge.cjs');

function cover() {
  const buffer = Buffer.alloc(310);
  buffer.write('ZBrush File');
  buffer.write('RPZ', 76);
  function record(start, type, size) {
    buffer.writeUInt32LE(0x18003, start);
    buffer.writeUInt16LE(type, start + 4);
    buffer.writeUInt32LE(size, start + 6);
    buffer.writeUInt32LE(0x8803, start + size - 4);
  }
  record(92, 12, 22);
  buffer.write('Image', 104);
  record(114, 1, 48);
  buffer.writeFloatLE(2, 132);
  buffer.writeFloatLE(2, 136);
  record(162, 10, 134);
  record(210, 6, 81);
  buffer.writeUInt32LE(16, 220);
  buffer.writeUInt32LE(4, 236);
  buffer.writeUInt32LE(17, 240);
  buffer.writeUInt32LE(14, 244);
  buffer.writeUInt32LE(1, 256);
  // Two literal-painted pixels, then a separate strip with one repeated gray pixel.
  buffer.set([248, 20, 21, 30, 31, 10, 11, 0, 0], 260);
  buffer.writeUInt32LE(1, 273);
  buffer.set([2, 40, 2, 50, 4, 60], 277);
  return buffer;
}

test('ZBrush cover decodes individual GBR strips and ignores the stored fourth channel', () => {
  const image = decodeZBrushCover(cover().buffer);
  assert.equal(image.width, 2);
  assert.deepEqual([...image.rgba], [10,20,30,255, 11,21,31,255, 60,40,50,255, 60,40,50,255]);
});

test('unsupported, truncated and oversized ZBrush covers are skipped safely', async () => {
  const bytes = cover();
  assert.equal(decodeZBrushCover(bytes.buffer.slice(0, 264)), null);
  bytes[260] = 180;
  assert.equal(decodeZBrushCover(bytes.buffer), null);
  bytes.writeFloatLE(20000, 132);
  assert.equal(await readZBrushCover(new Blob([bytes])), null);
  assert.equal(await readZBrushCover(new Blob()), null);
});

test('native bridge requires the ZBrush signature and matching project or tool type', () => {
  const bytes = cover();
  assert.equal(validateInput('zpr', bytes).length, bytes.length);
  assert.throws(() => validateInput('ztl', bytes));
  assert.throws(() => validateInput('exe', bytes));
  assert.throws(() => validateInput('zpr', 'bad'));
});
