import {mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
await mkdir('verification',{recursive:true});
const server=spawn(process.execPath,['server.cjs'],{stdio:'ignore'});
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const browserEnv={...process.env,WUPAI_TEST_URL:process.env.WUPAI_TEST_URL||'http://127.0.0.1:8765',PLAYWRIGHT_CHANNEL:process.env.PLAYWRIGHT_CHANNEL||(process.platform==='win32'?'msedge':'chromium')};
const suites=[
  'model-library-ui.cjs', 'library-recovery-ui.cjs', 'library-shelves-v2.cjs', 'help.cjs', 'model-rename.cjs',
  'art-formats.cjs', 'exchange-formats.cjs', 'inspection-cards.cjs',
  'smart-library-ui.cjs', 'measurements-ui.cjs', 'card-drag-ui.cjs', 'card-actions-ui.cjs', 'control-hints-ui.cjs', 'focus-theme-ui.cjs', 'export-navigation-ui.cjs',
  'view-cube-ui.cjs', 'parametric-parts-ui.cjs'
];
try{
  for(let i=0;i<80;i++){
    try{if((await fetch('http://127.0.0.1:8765')).ok)break;}catch{}
    await sleep(100);
  }
  for(const file of suites){
    await new Promise((resolve,reject)=>{
      const child=spawn(process.execPath,['tests/'+file],{stdio:'inherit',env:browserEnv});
      child.once('error',reject);
      child.once('exit',code=>code===0?resolve():reject(new Error(file+' failed '+code)));
    });
  }
}finally{server.kill();}
