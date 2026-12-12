const fs=require('node:fs/promises');
const {createReadStream}=require('node:fs');
const {createHash}=require('node:crypto');
const {spawn}=require('node:child_process');
const path=require('node:path');
const os=require('node:os');
const {findBlender}=require('./blender-bridge.cjs');

const inputLimit=256*1024**2, outputLimit=100*1024**2;
let busy=false;

function validate(bytes){
  if(!(bytes instanceof Uint8Array||bytes instanceof ArrayBuffer))throw Error('需要 Blender 文件内容。');
  if(bytes.byteLength>inputLimit)throw Error('Blender 原件超过 256 MiB 预览上限。');
  const data=bytes instanceof Uint8Array?Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength):Buffer.from(bytes);
  const compressed=data.length>=4&&(data.readUInt16LE(0)===0x8b1f||data.readUInt32LE(0)===0xfd2fb528);
  if(data.length<16||(!compressed&&data.toString('ascii',0,7)!=='BLENDER'))throw Error('Blender 文件头无效。');
  return data;
}

// Only an original matching the supplied bytes may supply a relative texture directory.
async function sourceDirectory(candidate,data,extension){
  if(typeof candidate!=='string'||!path.isAbsolute(candidate)||!candidate.toLowerCase().endsWith(extension)||/^(?:\\\\|\/\/)/.test(candidate))return '';
  try{
    const stat=await fs.stat(candidate);
    if(!stat.isFile()||stat.size!==data.length)return '';
    const hash=createHash('sha256');
    for await(const chunk of createReadStream(candidate))hash.update(chunk);
    return hash.digest('hex')===createHash('sha256').update(data).digest('hex')?path.dirname(await fs.realpath(candidate)):'';
  }catch{return '';}
}

async function availableReader(profile){
  if(!['win32','linux'].includes(process.platform))return null;
  const saved=await fs.readFile(path.join(profile,'blender-path.txt'),'utf8').catch(()=>null);
  return findBlender({saved});
}

async function runReader(executable,job,directory){
  const isolated=path.join(job,'profile');
  await fs.mkdir(isolated);
  const env={...process.env};
  for(const key of Object.keys(env))if(/^(?:BLENDER_|PYTHON(?:PATH|HOME|STARTUP)$)/i.test(key))delete env[key];
  for(const key of ['BLENDER_USER_RESOURCES','BLENDER_USER_CONFIG','BLENDER_USER_SCRIPTS','BLENDER_USER_EXTENSIONS','BLENDER_USER_DATAFILES'])env[key]=isolated;
  const args=['--background','--factory-startup','--disable-autoexec','--python-exit-code','23',
    '--python',path.join(job,'reader.py'),'--',job,directory];
  const child=spawn(executable,args,{windowsHide:true,cwd:job,env,stdio:'ignore'});
  let timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;child.kill('SIGKILL');},120000);
  try{
    const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
    if(timedOut)throw Error('Blender 后台预览超时。');
    if(code!==0){
      const reason=await fs.readFile(path.join(job,'reason.txt'),'utf8').catch(()=>'');
      throw Error(reason||'本机 Blender 未能读取该工程。');
    }
  }finally{clearTimeout(timer);}
}

function validateMax(bytes){
  if(!(bytes instanceof Uint8Array||bytes instanceof ArrayBuffer))throw Error('需要 MAX 文件内容。');
  if(bytes.byteLength>inputLimit)throw Error('MAX 原件超过 256 MiB 预览上限。');
  const data=bytes instanceof Uint8Array?Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength):Buffer.from(bytes);
  if(data.length<512||!data.subarray(0,8).equals(Buffer.from('d0cf11e0a1b11ae1','hex')))throw Error('MAX 文件头无效。');
  return data;
}

async function convertScene(profile,bytes,originalPath,extension,requireMatch){
  if(busy)throw Error('请等待当前 Blender 工程完成读取。');
  const max=extension==='.max', data=max?validateMax(bytes):validate(bytes);
  busy=true;
  let job;
  try{
    const executable=await availableReader(profile);
    if(!executable)throw Error('未找到本机 Blender。');
    job=await fs.mkdtemp(path.join(os.tmpdir(),'wupai-blend-'));
    if(max){
      const importer=path.join(job,'io_scene_max');
      await fs.mkdir(importer);
      await Promise.all(['__init__.py','import_max.py'].map(name=>fs.copyFile(path.join(__dirname,'max-reader','io_scene_max',name),path.join(importer,name))));
    }
    const [directory]=await Promise.all([
      sourceDirectory(originalPath,data,extension),
      fs.writeFile(path.join(job,'source'+extension),data,{mode:0o600}),
      fs.copyFile(path.join(__dirname,max?'max-reader/convert_max.py':'blend-preview.py'),path.join(job,'reader.py'))
    ]);
    if(requireMatch&&!directory)throw Error('所选原文件与素材库保存的工程内容不一致，或路径不可读。请重新选择相同的原文件。');
    await runReader(executable,job,directory);
    const output=path.join(job,'preview.glb'),stat=await fs.stat(output);
    if(stat.size>outputLimit)throw Error('转换所得 GLB 超过 100 MiB 预览上限。');
    const glb=await fs.readFile(output);
    if(glb.length<20||glb.toString('ascii',0,4)!=='glTF'||glb.readUInt32LE(4)!==2||glb.readUInt32LE(8)!==glb.length)throw Error('Blender 生成的网格文件不完整。');
    return glb;
  }finally{
    try{if(job)await fs.rm(job,{recursive:true,force:true,maxRetries:3});}
    finally{busy=false;}
  }
}
const convertBlend=(profile,bytes,originalPath,requireMatch=false)=>convertScene(profile,bytes,originalPath,'.blend',requireMatch);
const convertMax=(profile,bytes,originalPath,requireMatch=false)=>convertScene(profile,bytes,originalPath,'.max',requireMatch);
module.exports={availableReader,convertBlend,convertMax,validate,validateMax,inputLimit,outputLimit};
