import {readFile,mkdir,copyFile} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import yazl from 'yazl';
import {platformFiles} from './platform-files.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version;
const output=path.resolve('dist',version);
if(path.dirname(output)!==path.resolve('dist'))throw Error('Unexpected package directory');
await mkdir(output,{recursive:true});
for(const [platform,files]of Object.entries(platformFiles(version))){
 const zip=new yazl.ZipFile(),prefix=`Wupai-${version}-${platform}/`;
 zip.on('error',error=>zip.outputStream.destroy(error));
 for(const file of files)zip.addFile(file.source,prefix+file.name,{mode:file.mode||0o100644,compress:!['.usdz','.apk','.exe','.AppImage'].some(ext=>file.name.endsWith(ext))});
 zip.end();await pipeline(zip.outputStream,createWriteStream(path.join(output,`Wupai-${version}-${platform}.zip`)));
 console.log(platform,'package:',files.length,'files');
}
await copyFile(`.release-work/Wupai-${version}-Android.apk`,path.join(output,`Wupai-${version}-Android.apk`));
