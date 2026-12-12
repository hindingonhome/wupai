import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';

const [input,decoderDirectory,output]=process.argv.slice(2);
if(!input||!decoderDirectory||!output)throw Error('node replace-cad-decoder.mjs Wupai.html decoder-directory Wupai-custom.html');
let html=await readFile(input,'utf8');
const manifestMarker='<script>globalThis.MUSEUM_ASSETS={};';
const markerIndex=html.indexOf(manifestMarker);
let manifest;
if(markerIndex>=0){
  const start=markerIndex+manifestMarker.length;
  manifest=JSON.parse(html.slice(start,html.indexOf('.forEach(function',start)));
}
for(const name of ['occt-import-js.js','occt-import-js.wasm']){
  const key='./assets/decoders/'+name;
  const base64=(await readFile(path.join(decoderDirectory,name))).toString('base64');
  if(manifest){
    const index=manifest.findIndex(([file])=>file===key);
    if(index<0)throw Error('Missing embedded decoder '+name);
    const tag='<script type="application/octet-stream" id="museum-asset-'+index+'">';
    const start=html.indexOf(tag), end=html.indexOf('</script>',start);
    if(start<0||end<0)throw Error('Invalid decoder block '+name);
    html=html.slice(0,start+tag.length)+base64+html.slice(end);
  }else{
    const start=html.indexOf(JSON.stringify(key)+':"data:');
    const split=html.indexOf(';base64,',start),end=html.indexOf('"',split);
    if(start<0||split<0||end<0)throw Error('Missing embedded decoder '+name);
    html=html.slice(0,split+8)+base64+html.slice(end);
  }
}
await writeFile(output,html,{flag:'wx'});
console.log(path.resolve(output));
