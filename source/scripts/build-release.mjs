import {readFile,mkdir,copyFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));process.chdir(root);
const pkg=JSON.parse(await readFile('package.json','utf8')),version=pkg.version;
if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('Invalid version');
for(const file of ['build-offline.cjs','build-safari.cjs']){const result=spawnSync(process.execPath,[file],{stdio:'inherit'});if(result.status!==0)process.exit(result.status||1);}
const dist=path.resolve('.release-work');if(path.dirname(dist)!==process.cwd())throw Error('Unexpected release directory');
await mkdir(dist,{recursive:true});
await copyFile('物派-离线版.html',`.release-work/Wupai-${version}-Desktop-Offline.html`);
const mobile=await readFile('物派-Safari离线版.html','utf8');
for(const [label,name]of [['安卓','Android'],['苹果','iPhone']])await writeFile(`.release-work/Wupai-${version}-${name}-Offline.html`,mobile.replace('Safari 离线个人素材库</title>',label+'触屏个人素材库</title>'));
console.log('Release HTML prepared',version);
