const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {constants} = require('node:fs');
const {spawn} = require('node:child_process');
const {setTimeout: delay} = require('node:timers/promises');

const inbox = path.join(os.homedir(), '.wupai-blender-inbox-v1');
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const offline = 'Blender 接收窗口已关闭，请重新发送。';

async function receivers(root) {
  const stat = await fs.lstat(root).catch(()=>null);
  if (!stat?.isDirectory()) return [];
  const candidates = [];
  for (const entry of await fs.readdir(root,{withFileTypes:true})) {
    if (!entry.isDirectory() || !uuid.test(entry.name)) continue;
    const directory = path.join(root,entry.name);
    const heartbeat = path.join(directory,'heartbeat');
    try {
      const stamp = await fs.lstat(heartbeat);
      if (!stamp.isFile() || stamp.size > 16 || Date.now()-stamp.mtimeMs>5000) continue;
      const pid = Number(await fs.readFile(heartbeat,'utf8'));
      if (!Number.isSafeInteger(pid) || pid < 1) continue;
      process.kill(pid,0);
      const titlePath=path.join(directory,'scene.txt');
      const titleStat=await fs.lstat(titlePath).catch(()=>null);
      const title=titleStat?.isFile()&&titleStat.size<=4096?await fs.readFile(titlePath,'utf8'):'';
      candidates.push({id:entry.name,directory,pid,title});
    } catch { /* An exiting Blender is no longer available. */ }
  }
  candidates.sort((a,b)=>a.pid-b.pid);
  return candidates;
}

async function findBlender({platform=process.platform, env=process.env, saved} = {}) {
  const filename = platform === 'win32' ? 'blender.exe' : 'blender';
  const candidates = [saved];
  if (platform === 'win32') {
    for (const base of [env.ProgramW6432,env.ProgramFiles].filter(Boolean)) {
      const directory = path.join(base,'Blender Foundation');
      const versions = await fs.readdir(directory,{withFileTypes:true}).catch(()=>[]);
      versions.sort((a,b)=>b.name.localeCompare(a.name,'en',{numeric:true}));
      for (const v of versions) {
        if (v.isDirectory() && /^Blender \d/i.test(v.name)) candidates.push(path.join(directory,v.name,filename));
      }
    }
  }
  const search = (env.PATH || env.Path || '').split(platform==='win32'?';':':').filter(p=>path.isAbsolute(p));
  candidates.push(...search.map(p=>path.join(p,filename)));
  if (platform==='linux') candidates.push('/usr/bin/blender','/opt/blender/blender','/snap/bin/blender');
  for (const candidate of candidates.filter(Boolean)) {
    if (!path.isAbsolute(candidate)) continue;
    try {
      if (!(await fs.stat(candidate)).isFile()) continue;
      await fs.access(candidate, constants.X_OK);
      return candidate;
    } catch { /* Uninstalled or unavailable executable. */ }
  }
  return null;
}

async function launchReceiver(executable, script, root) {
  // Only Blender interprets the trusted, bundled script. The model is delivered
  // later through the same checked queue used by an already-connected scene.
  const child=spawn(executable,['--python',script],{
    detached:true, windowsHide:true, stdio:'ignore',
    env:{...process.env,WUPAI_BLENDER_INBOX:root},
  });
  let failed;
  child.once('error',error=>{failed=error;});
  child.unref();
  const until=Date.now()+90000;
  while (Date.now()<until) {
    if (failed || child.exitCode!==null || child.signalCode!==null) throw Error('Blender 启动失败。请检查所选程序是否能正常打开。');
    const session=(await receivers(root)).find(candidate=>candidate.pid===child.pid);
    if (session) return session.id;
    await delay(250);
  }
  throw Error('Blender 尚未就绪。等新窗口完成启动后，再次发送。');
}

async function sendModel(root, format, bytes, label, target) {
  if (!['glb','gltf','stl','stl-glb'].includes(format) || !(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength>256*1024*1024)
    throw Error('桥接仅支持 256 MB 以内的 GLB、内嵌 GLTF 或 STL。');
  const sessions = await receivers(root);
  if (!sessions.length) throw Error(offline);
  const selected = target?sessions.find(item=>item.id===target):sessions.length===1?sessions[0]:null;
  if(!selected)throw Error('Blender 接收窗口已变化，请重新发送并选择目标。');
  const {directory,pid} = selected;
  const prefix=path.join(directory,randomUUID()), stage=prefix+'.part', ready=prefix+'.ready', working=prefix+'.working';
  await fs.mkdir(stage,{mode:0o700});
  try {
    await fs.writeFile(path.join(stage,format==='stl-glb'?'model.stl.glb':'model.'+format),bytes,{flag:'wx',mode:0o600});
    if (typeof label==='string' && label.trim()) await fs.writeFile(path.join(stage,'label.txt'),label.trim().slice(0,100),{flag:'wx',mode:0o600});
    await fs.rename(stage,ready);
  } finally { await fs.rm(stage,{recursive:true,force:true}); }
  const start = Date.now();
  while (true) {
    const resultPath = path.join(working,'result.json');
    const stat = await fs.lstat(resultPath).catch(()=>null);
    if (stat) {
      if (!stat.isFile() || stat.size>4096) throw Error('Blender 返回了无效的导入回执。');
      const result = JSON.parse(await fs.readFile(resultPath,'utf8'));
      await fs.rm(working,{recursive:true,force:true});
      if (Number.isSafeInteger(result.imported) && result.imported>0) return {imported:result.imported};
      throw Error(String(result.error||'Blender 没有导入网格。').slice(0,420));
    }
    if (Date.now()-start>12000) {
      // Only withdraw unclaimed jobs. A busy Blender may take minutes to import.
      try { await fs.rename(ready,stage); }
      catch(error) { if(error.code!=='ENOENT') throw error; }
      if(await fs.lstat(stage).catch(()=>null)){
        await fs.rm(stage,{recursive:true,force:true});
        throw Error('Blender 未接收模型。请结束当前操作，再点发送。');
      }
      try { process.kill(pid,0); }
      catch { await fs.rm(working,{recursive:true,force:true});throw Error('Blender 已关闭。请重新打开 Blender 后再发送。'); }
      if (Date.now()-start>600000) throw Error('Blender 已接收模型但尚无回执。请先检查当前场景，再决定是否重试。');
    }
    await delay(200);
  }
}
module.exports = {inbox,receivers,sendModel,findBlender,launchReceiver};
