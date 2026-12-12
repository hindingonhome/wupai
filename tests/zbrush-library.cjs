// Run with a real local source. WUPAI_ZBRUSH_EXPECT optionally checks independent
// reference counts, e.g. {"meshes":1,"vertices":648,"triangles":1215}.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
const os=require('node:os');
const {chromium,_electron:electron}=require('playwright');

function glbStats(bytes) {
  assert.equal(bytes.readUInt32LE(0),0x46546c67);
  assert.equal(bytes.readUInt32LE(4),2);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  let vertices=0,triangles=0;
  for (const mesh of json.meshes) for (const p of mesh.primitives) {
    assert.equal(p.mode??4,4);
    const count=json.accessors[p.attributes.POSITION].count;
    vertices+=count;triangles+=(p.indices===undefined?count:json.accessors[p.indices].count)/3;
  }
  assert.ok(vertices>=3 && triangles>=1 && Number.isInteger(triangles));
  return {meshes:json.meshes.length,vertices,triangles};
}

// Use the real persistent representation, including the untouched source Blob, to
// reproduce a card saved by the previous version. The browser profile is throwaway.
function storedCard({id,legacy}) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('wupai-personal-library');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('library',legacy?'readwrite':'readonly');
      const records=tx.objectStore('library'),read=records.get('state');
      let result;
      read.onsuccess=()=>{
        const state=read.result,model=state?.models.find(item=>item.id===id);
        if (!model) {tx.abort();return;}
        if (legacy) {
          model.archivedOnly=true;
          delete model.originalMeshVersion;delete model.catalog;delete model.previewIssue;
          records.put(state,'state');
          const rev=records.get('revision');
          rev.onsuccess=()=>records.put((rev.result||0)+1,'revision');
        }
        result={name:model.filename,bytes:model.blob.size,archived:!!model.archivedOnly,companion:!!model.companion,revision:model.originalMeshVersion};
      };
      tx.oncomplete=()=>{db.close();resolve(result);};
      tx.onabort=tx.onerror=()=>{db.close();reject(tx.error||Error('Missing source card'));};
    };
  });
}

async function openAndExport(page,card,desktopDownloads) {
  await card.click();
  await page.waitForFunction(()=>{
    const details=document.querySelector('.archive-details[open]');
    if (details) throw Error(details.innerText);
    return document.querySelector('#library-home').hidden && document.querySelector('#loading').hidden;
  },undefined,{timeout:120000});
  await require('./desktop-library-flow.cjs').openExport(page);
  if (desktopDownloads) {
    await page.evaluate(()=>{document.querySelector('#status').textContent='';});
    await page.locator('#export-model-glb').click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已导出'));
    const names=await fs.readdir(desktopDownloads);
    const file=names.find(name=>name.endsWith('.glb'));
    assert.ok(file,'desktop download should contain a GLB');
    const saved=path.join(desktopDownloads,file),stats=glbStats(await fs.readFile(saved));
    await fs.unlink(saved);
    return stats;
  }
  const [download]=await Promise.all([
    page.waitForEvent('download',{timeout:120000}),
    page.locator('#export-model-glb').click()
  ]);
  assert.match(download.suggestedFilename(),/\.glb$/i);
  return glbStats(await fs.readFile(await download.path()));
}

async function main() {
  if (!process.argv[2]) throw Error('Pass a ZTL or ZPR source as the first argument.');
  const file=path.resolve(process.argv[2]),bytes=(await fs.stat(file)).size;
  const root=path.resolve(__dirname,'..'),port=Number(process.env.WUPAI_ZBRUSH_TEST_PORT||19864);
  let server,browser,desktop,temporary,desktopDownloads;
  const desktopMode=process.env.WUPAI_ZBRUSH_TEST_DESKTOP==='1' || !!process.env.WUPAI_ZBRUSH_APP_EXE;
  try {
    if (!desktopMode && !process.env.WUPAI_TEST_URL) {
      server=spawn(process.execPath,['server.cjs'],{cwd:root,env:{...process.env,MUSEUM_PORT:String(port)},windowsHide:true});
      await Promise.race([new Promise(resolve=>server.stdout.once('data',resolve)),
        new Promise((_,reject)=>server.once('exit',code=>reject(Error('Test server exited '+code))))]);
    }
    let page;
    if (desktopMode) {
      temporary=await fs.mkdtemp(path.join(os.tmpdir(),'wupai-native-project-test-'));
      desktopDownloads=path.join(temporary,'exports');
      desktop=await electron.launch({
        ...(process.env.WUPAI_ZBRUSH_APP_EXE?{executablePath:process.env.WUPAI_ZBRUSH_APP_EXE,args:[]}:{args:[root]}),
        env:{...process.env,WUPAI_TEST:'1',WUPAI_TEST_PROFILE:path.join(temporary,'profile'),WUPAI_TEST_DOWNLOAD_DIR:desktopDownloads},
        timeout:120000
      });
      await desktop.evaluate(({ipcMain})=>{
        globalThis.externalReaderCalls=0;
        for(const channel of ['wupai:zbrush-check','wupai:zbrush-convert']) {
          ipcMain.removeHandler(channel);
          ipcMain.handle(channel,()=>{globalThis.externalReaderCalls++;throw Error('Unexpected external ZBrush dependency');});
        }
      });
      page=await desktop.firstWindow();
    } else {
      browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
      page=await browser.newPage({viewport:{width:1280,height:860},acceptDownloads:true});
    }
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    if (!desktopMode) await page.goto(process.env.WUPAI_TEST_URL||'http://127.0.0.1:'+port);
    await page.waitForFunction(()=>document.querySelector('#fruit-file')?.onchange);
    if (!desktopMode) assert.equal(await page.evaluate(()=>typeof globalThis.wupaiDesktop),'undefined');
    await page.locator('#fruit-file').setInputFiles(file);
    const card=page.locator('#fruit-panel [data-model-id]').first();
    await card.waitFor({timeout:120000});
    const id=await card.getAttribute('data-model-id'),stats=await openAndExport(page,card,desktopDownloads);
    if(process.env.WUPAI_ZBRUSH_EXPECT) assert.deepEqual(stats,JSON.parse(process.env.WUPAI_ZBRUSH_EXPECT));
    if(process.env.WUPAI_ZBRUSH_SCREENSHOT) await page.screenshot({path:process.env.WUPAI_ZBRUSH_SCREENSHOT});

    const previous=await page.evaluate(storedCard,{id,legacy:true});
    assert.ok(previous.archived && !previous.companion);
    await page.reload();
    await card.waitFor({timeout:120000});
    assert.deepEqual(await openAndExport(page,card,desktopDownloads),stats);
    const migrated=await page.evaluate(storedCard,{id,legacy:false});
    assert.equal(migrated.name,path.basename(file));assert.equal(migrated.bytes,bytes);
    assert.ok(migrated.revision && !migrated.archived && !migrated.companion);
    if (desktopMode) assert.equal(await desktop.evaluate(()=>globalThis.externalReaderCalls),0);
    assert.deepEqual(errors,[]);
    console.log('ZBRUSH_BUILTIN_IMPORT_EXPORT_LEGACY_REOPEN_PASS',path.basename(file),stats);
  } finally {
    await browser?.close();
    await desktop?.close();
    if (temporary) await fs.rm(temporary,{recursive:true,force:true,maxRetries:4});
    server?.kill();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
