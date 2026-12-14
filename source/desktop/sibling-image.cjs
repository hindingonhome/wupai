const fs = require('node:fs/promises');
const path = require('node:path');

// Only the user-selected MAX file supplies a directory. Asset names may come
// from the model, so limit them to one image in that same directory.
async function readSiblingImage(source, name) {
  if (typeof source !== 'string' || !path.isAbsolute(source) || /^(?:\\\\|\/\/)/.test(source) || !/\.max$/i.test(source)) return;
  if (typeof name !== 'string' || name.length > 255 || /[\\/:\x00-\x1f]/.test(name) || !/\.(?:png|jpe?g)$/i.test(name)) return;
  let handle;
  try {
    const folder = path.dirname(await fs.realpath(source));
    const file = await fs.realpath(path.join(folder, name));
    if (path.relative(folder, file) !== path.basename(file)) return;
    handle = await fs.open(file, 'r');
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size < 8 || stat.size > 64 * 1024 ** 2) return;
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const {bytesRead} = await handle.read(bytes, offset, bytes.length-offset, offset);
      if (!bytesRead) return;
      offset += bytesRead;
    }
    const png = bytes.readUInt32BE(0) === 0x89504e47 && bytes.readUInt32BE(4) === 0x0d0a1a0a;
    if (png || (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) return bytes;
  } catch {
    // The original may have moved since it was imported.
  } finally {
    await handle?.close();
  }
}
module.exports = {readSiblingImage};
