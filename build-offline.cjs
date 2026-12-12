require('./scripts/prepare-help.cjs');
const fs=require('node:fs'),path=require('node:path');
async function build(){
const root=__dirname,imports={},visited=new Set();
function resolve(spec,from){if(spec==='three')return 'vendor/package/build/three.module.js';if(spec.startsWith('three/addons/'))return 'vendor/package/examples/jsm/'+spec.slice(13);if(spec.startsWith('.'))return path.posix.normalize(path.posix.join(path.posix.dirname(from),spec));throw new Error('Unsupported module '+spec);}
function add(file){if(visited.has(file))return;visited.add(file);let content=fs.readFileSync(path.join(root,file),'utf8');content=content.replace(/(\bfrom\s*|\bimport\s*)(['"])([^'"\r\n]+)\2/g,(match,prefix,quote,spec)=>{if(!spec.startsWith('.')&&spec!=='three'&&!spec.startsWith('three/addons/'))return match;const target=resolve(spec,file);add(target);return prefix+quote+'offline/'+target+quote;});imports['offline/'+file]='data:text/javascript;base64,'+Buffer.from(content).toString('base64');}
add('app.mjs');
const assets={};
for(const [file,mime] of require('./scripts/runtime-assets.cjs')){
 assets[file]='data:'+mime+';base64,'+fs.readFileSync(path.join(root,file)).toString('base64');
}
let html=fs.readFileSync(path.join(root,'index.html'),'utf8');
html=html.replace('<link rel="stylesheet" href="responsive.css">','<style>'+fs.readFileSync(path.join(root,'responsive.css'),'utf8')+'</style>');
html=html.replace('<link rel="stylesheet" href="product.css">','<style>'+fs.readFileSync(path.join(root,'product.css'),'utf8')+'</style>');
html=html.replace(/<script type="importmap">[\s\S]*?<\/script>/,'');
html=html.replace(/<script src="offline-boot\.js"[\s\S]*?<\/script>/,()=>'<script>'+fs.readFileSync(path.join(root,'offline-boot.js'),'utf8')+'</script>');
html=html.replace(/<script>if\(location.protocol==='file:'\)[\s\S]*?<\/script>/,'');
// Keep the large embedded module map and assets after the first screen.
const payload='<script type="importmap">'+JSON.stringify({imports})+'</script><script>globalThis.MUSEUM_ASSETS='+JSON.stringify(assets)+'</script>';
html=html.replace('<script type="module" src="app.mjs"></script>',()=>payload+'<script type="module">import "offline/app.mjs";</script>');
html=html.replace('href="./"','href="#gallery"');
html=html.replace('href="README.md" target="_blank"','download="使用与资源说明.txt" href="data:text/plain;charset=utf-8;base64,'+Buffer.from(fs.readFileSync(path.join(root,'PRODUCT_README.md'),'utf8')).toString('base64')+'"');
html=html.replace(/<title>[^<]*<\/title>/,'<title>物派-素材管理软件 2.0 · 离线版</title>');
html=require('./scripts/bundle-typography.cjs')(html,root);
html=require('./scripts/inline-branding.cjs')(html,root);
const output=path.join(root,'物派-离线版.html');fs.writeFileSync(output,html);console.log(output+'\n'+(Buffer.byteLength(html)/1024/1024).toFixed(1)+' MB / '+visited.size+' embedded modules');
}
build().catch(error=>{console.error(error);process.exitCode=1;});
