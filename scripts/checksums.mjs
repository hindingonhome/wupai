import {readdir,readFile,writeFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
const folder='dist/'+JSON.parse(await readFile('package.json','utf8')).version;
const files=(await readdir(folder)).filter(name=>name!=='SHA256SUMS.txt').sort();const lines=[];for(const file of files)lines.push(createHash('sha256').update(await readFile(folder+'/'+file)).digest('hex')+'  '+file);await writeFile(folder+'/SHA256SUMS.txt',lines.join('\n')+'\n');console.log('SHA256 checksums',files.length);
