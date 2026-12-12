const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawn}=require('node:child_process');
const {ascii,binary}=require('./maya-data.cjs');
const limit=100*1024**2;
let busy=false;

async function findMaya(){
 const root=process.platform==='win32'?path.join(process.env.ProgramW6432||process.env.ProgramFiles||'C:\\Program Files','Autodesk'):process.platform==='linux'?'/usr/autodesk':null;
 if(!root)return null;
 const dirs=await fs.readdir(root,{withFileTypes:true}).catch(()=>[]);
 const versions=dirs.filter(d=>d.isDirectory()&&/^maya(?:20\d\d)(?:-x64)?$/i.test(d.name)).map(d=>d.name).sort().reverse();
 for(const version of versions){
  const executable=path.join(root,version,'bin',process.platform==='win32'?'mayapy.exe':'mayapy');
  if(await fs.stat(executable).then(s=>s.isFile(),()=>false))return executable;
 }
 return null;
}

async function runMayapy(executable,job,ext){
 const prefs=path.join(job,'prefs'),env={...process.env};
 for(const key of Object.keys(env))if(/^(MAYA_|PYTHON(?:PATH|HOME|STARTUP|USERBASE)$)/i.test(key))delete env[key];
 await fs.mkdir(prefs);
 await fs.writeFile(path.join(prefs,'Maya.env'),'');
 Object.assign(env,{MAYA_APP_DIR:prefs,MAYA_ENV_DIR:prefs,MAYA_SKIP_USERSETUP_PY:'1',MAYA_DISABLE_CIP:'1',MAYA_DISABLE_CER:'1'});
 const child=spawn(executable,['-s',path.join(job,'reader.py'),ext],{cwd:job,env,windowsHide:true,stdio:'ignore'});
 let timedOut=false;
 const timer=setTimeout(()=>{timedOut=true;child.kill('SIGKILL');},120000);
 try{
  const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve);});
  if(timedOut)throw Error('本机 Maya 读取超时。');
  if(code!==0)throw Error('本机 Maya 无法计算这些节点，请检查 Maya 授权或关联已烘焙网格。');
 }finally{clearTimeout(timer);}
}

async function convertMaya(ext,bytes){
 if(!['ma','mb'].includes(ext)||!(bytes instanceof Uint8Array||bytes instanceof ArrayBuffer))throw Error('需要 Maya MA 或 MB 原件。');
 if(bytes.byteLength>limit || !bytes.byteLength)throw Error('Maya 建模历史读取上限为 100 MiB。');
 if(busy)throw Error('请等待当前 Maya 工程完成读取。');
 busy=true;
 let job;
 try{
  const exe=await findMaya();if(!exe)throw Error('未找到本机 Maya。');
  const source=Buffer.from(bytes instanceof ArrayBuffer?new Uint8Array(bytes):bytes);
  const filtered=ext==='ma'?ascii(source):binary(source);
  job=await fs.mkdtemp(path.join(os.tmpdir(),'wupai-maya-read-'));
  await fs.writeFile(path.join(job,'model.'+ext),filtered,{mode:0o600});
  await fs.copyFile(path.join(__dirname,'maya-preview.py'),path.join(job,'reader.py'));
  await runMayapy(exe,job,ext);
  const output=path.join(job,'preview.ma'),info=await fs.stat(output);
  if(!info.isFile()||!info.size||info.size>limit)throw Error('生成的 Maya 网格超过预览容量。');
  return ascii(await fs.readFile(output));
 }finally{
  try{if(job)await fs.rm(job,{recursive:true,force:true,maxRetries:3});}finally{busy=false;}
 }
}
module.exports={findMaya,convertMaya};
