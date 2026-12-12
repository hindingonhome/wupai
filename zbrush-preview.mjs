// Format reference: https://github.com/JensRestemeier/zbrformat (Jens Ch. Restemeier).
// Project thumbnails may split the planar image into separately compressed strips.
const chunkStart = 0x18003;
const chunkEnd = 0x8803;
const maxBytes = 8 * 1024 * 1024;

function coverHeader(bytes) {
  const view = new DataView(bytes);
  if (bytes.byteLength < 256 || new TextDecoder().decode(bytes.slice(0, 11)) !== 'ZBrush File') return null;
  const signature = view.getUint32(76, true);
  if (signature !== 0x5a5052 && signature !== 0x5a544c) return null; // RPZ / LTZ
  const name = 92;
  if (view.getUint32(name, true) !== chunkStart || view.getUint16(name + 4, true) !== 12 ||
      view.getUint32(name + 6, true) !== 22 || new TextDecoder().decode(bytes.slice(104, 109)) !== 'Image') return null;
  const rect = name + 22;
  if (view.getUint32(rect, true) !== chunkStart || view.getUint16(rect + 4, true) !== 1 || view.getUint32(rect + 6, true) !== 48) return null;
  const width = view.getFloat32(rect + 18, true), height = view.getFloat32(rect + 22, true);
  if (![width, height].every(n => Number.isInteger(n) && n >= 1 && n <= 1024)) return null;
  const data = rect + 48;
  if (view.getUint32(data, true) !== chunkStart) return null;
  const skip = {5: 22, 7: 26, 8: 34, 10: 38}[view.getUint16(data + 4, true)];
  if (!skip) return null;
  const chunk = data + 10 + skip;
  const end = data + view.getUint32(data + 6, true);
  if (end <= chunk + 42 || end > maxBytes || view.getUint32(chunk, true) !== chunkStart ||
      ![5, 6].includes(view.getUint16(chunk + 4, true))) return null;
  return {width, height, chunk, end};
}

export function decodeZBrushCover(bytes) {
  const header = coverHeader(bytes);
  if (!header || header.end > bytes.byteLength) return null;
  const {width, height, chunk} = header;
  const view = new DataView(bytes), source = new Uint8Array(bytes);
  const headerAt = chunk + 10;
  const end = chunk + view.getUint32(chunk + 6, true) - 4;
  if (end < headerAt + 28 || end + 4 > header.end || view.getUint32(end, true) !== chunkEnd ||
      view.getUint32(headerAt, true) !== width * height * 4) return null;
  const count = view.getUint32(headerAt + 16, true);
  const blockPrefix = view.getUint16(chunk + 4, true) === 6 ? 4 : 0;
  let offset = headerAt + 20 + count * 4;
  if (count < 1 || count > 128 || offset >= end) return null;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const planeBuffer = new Uint8Array(rgba.length);
  let pixel = 0;
  for (let i = 0; i < count && offset < end; i++) {
    const length = view.getUint32(headerAt + 20 + i * 4, true);
    if (length <= blockPrefix + 4 || length > end - offset || (blockPrefix && view.getUint32(offset, true) !== 1)) return null;
    const limit = offset + length - 4;
    let cursor = offset + blockPrefix, written = 0;
    while (cursor < limit) {
      const command = source[cursor++];
      const literal = command >= 128;
      const run = literal ? 256 - command : command;
      const consumed = literal ? run : 1;
      if (cursor + consumed > limit || written + run > rgba.length - pixel * 4) return null;
      if (literal) planeBuffer.set(source.subarray(cursor, cursor + run), written);
      else planeBuffer.fill(source[cursor], written, written + run);
      cursor += consumed;
      written += run;
    }
    if (!written || written % 4 || view.getUint32(limit, true) !== 0) return null;
    const pixels = written / 4;
    for (let j = 0; j < pixels; j++, pixel++) {
      rgba[pixel * 4] = planeBuffer[2 * pixels + j];
      rgba[pixel * 4 + 1] = planeBuffer[j];
      rgba[pixel * 4 + 2] = planeBuffer[pixels + j];
      rgba[pixel * 4 + 3] = 255;
    }
    offset = limit + 4;
  }
  return pixel === width * height && offset === end ? {width, height, rgba} : null;
}

export async function readZBrushCover(file) {
  if (!file || typeof file.slice !== 'function') return null;
  const head = coverHeader(await file.slice(0, 256).arrayBuffer());
  if (!head || head.end > file.size) return null;
  const image = decodeZBrushCover(await file.slice(0, head.end).arrayBuffer());
  if (!image) return null;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.putImageData(new ImageData(image.rgba, image.width, image.height), 0, 0);
  const target = document.createElement('canvas');
  const scale = Math.min(1, 384 / Math.max(image.width, image.height));
  target.width = Math.max(1, Math.round(image.width * scale));
  target.height = Math.max(1, Math.round(image.height * scale));
  const output = target.getContext('2d');
  if (!output) return null;
  output.drawImage(canvas, 0, 0, target.width, target.height);
  const cover = await new Promise(resolve => target.toBlob(resolve, 'image/jpeg', 0.86));
  return cover?.size <= 256 * 1024 ? cover : null;
}
