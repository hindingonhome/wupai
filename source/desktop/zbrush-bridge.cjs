const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {spawn, execFile} = require('node:child_process');
const {promisify} = require('node:util');

const exec = promisify(execFile);
const inputLimit = 512 * 1024 ** 2;
const zipLimit = 100 * 1024 ** 2;

async function findZBrush() {
  if (process.platform !== 'win32') return null;
  const root = process.env.ProgramW6432 || process.env.ProgramFiles;
  if (!root) return null;
  const entries = await fs.readdir(root, {withFileTypes: true}).catch(() => []);
  const names = entries.filter(entry => entry.isDirectory() && /^Maxon ZBrush 20\d\d(?:\.\d+)*$/i.test(entry.name))
    .map(entry => entry.name).filter(name => Number(name.match(/20\d\d/)[0]) >= 2026)
    .sort((a, b) => b.localeCompare(a, 'en', {numeric: true}));
  for (const name of names) {
    const file = path.join(root, name, 'ZBrush.exe');
    if (await fs.stat(file).then(stat => stat.isFile(), () => false)) return file;
  }
  return null;
}

async function instanceRunning() {
  const tasklist = path.join(process.env.SystemRoot, 'System32', 'tasklist.exe');
  const {stdout} = await exec(tasklist, ['/fi', 'IMAGENAME eq ZBrush.exe', '/fo', 'csv', '/nh'], {windowsHide: true, timeout: 10000});
  return /^"ZBrush\.exe",/im.test(stdout);
}

function validateInput(extension, bytes) {
  if (!['ztl', 'zpr'].includes(extension) || !(bytes instanceof ArrayBuffer || bytes instanceof Uint8Array)) throw Error('不支持的 ZBrush 文件。');
  if (bytes.byteLength > inputLimit) throw Error('本机 ZBrush 三维读取上限为 512 MiB。');
  const buffer = bytes instanceof ArrayBuffer ? Buffer.from(bytes) : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const marker = extension === 'ztl' ? 'LTZ' : 'RPZ';
  if (buffer.length < 256 || buffer.toString('ascii', 0, 11) !== 'ZBrush File' || buffer.toString('ascii', 76, 79) !== marker) {
    throw Error('ZBrush 文件头与扩展名不匹配。');
  }
  return buffer;
}

async function runBatch(executable, job) {
  const script = path.join(job, 'reader.py');
  const child = spawn(executable, ['-batch', '-script', script], {cwd: job, windowsHide: true, stdio: 'ignore'});
  let timedOut = false;
  const ended = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', resolve);
  });
  const timer = setTimeout(() => { timedOut = true; child.kill(); }, 4 * 60 * 1000);
  try {
    // A script forwarded by a single-instance installation must never act on that user's document.
    if (child.pid) await fs.writeFile(path.join(job, 'owner.pid'), String(child.pid));
    await ended;
    if (timedOut) throw Error('ZBrush 读取超时。请检查本机 ZBrush 的启动和授权状态。');
  } catch (error) {
    if (child.pid && child.exitCode === null && !child.killed) child.kill();
    await ended.catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

let busy = false;
async function convertZBrush(extension, bytes) {
  const buffer = validateInput(extension, bytes);
  if (busy) throw Error('已有 ZBrush 模型正在读取。');
  busy = true;
  let job;
  try {
    const executable = await findZBrush();
    if (!executable) throw Error('三维读取需要本机 Windows 版 ZBrush 2026 或更新版本。');
    if (await instanceRunning()) throw Error('ZBrush 正在使用中。保存并关闭该窗口后即可读取三维模型。');
    job = await fs.mkdtemp(path.join(os.tmpdir(), 'wupai-zbrush-'));
    const reader = await fs.readFile(path.join(__dirname, 'zbrush-reader.py'));
    await fs.writeFile(path.join(job, 'reader.py'), reader);
    await fs.writeFile(path.join(job, 'input.' + extension), buffer);
    await runBatch(executable, job);
    const error = await fs.readFile(path.join(job, 'error.txt'), 'utf8').catch(() => null);
    if (error) throw Error(error.slice(0, 240));
    const output = path.join(job, 'scene.zip');
    const stat = await fs.stat(output).catch(() => null);
    if (!stat?.isFile() || stat.size < 32 || stat.size > zipLimit) throw Error('ZBrush 未返回可用的三维模型。请检查本机授权以及文件版本。');
    return await fs.readFile(output);
  } finally {
    busy = false;
    if (job) await fs.rm(job, {recursive: true, force: true, maxRetries: 3}).catch(() => {});
  }
}

module.exports = {findZBrush, convertZBrush, validateInput};
