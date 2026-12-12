const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');

async function check() {
  const root=path.join(__dirname,'..');
  const port=process.env.FORMAT_TEST_PORT||19357;
  const server=spawn(process.execPath,['server.cjs'],{cwd:root,env:{...process.env,MUSEUM_PORT:port},windowsHide:true});
  let browser;
  try {
    await Promise.race([
      new Promise(resolve=>server.stdout.once('data',resolve)),
      new Promise((_,reject)=>server.once('exit',code=>reject(Error('Test server exited '+code))))
    ]);
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined});
    const page=await browser.newPage();
    await page.route('**/index.html',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,headers:{...response.headers(),
        'content-security-policy':"script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; connect-src 'self' data: blob:; worker-src 'self' blob:"
      }});
    });
    const files=[path.join(root,'release-assets/native-usdz/Rodin-Hand.usdz'),path.join(__dirname,'fixtures/tetrahedron.step'),...process.argv.slice(2)];
    await page.route('**/format-sample/*',async route=>{
      const i=Number(route.request().url().split('/').pop());
      await route.fulfill({body:await fs.readFile(files[i]),contentType:'application/octet-stream'});
    });
    await page.goto('http://127.0.0.1:'+port+'/index.html');
    const centimeters=await page.evaluate(async ()=>{
      const {readExtraModel}=await import('./extra-model-readers.mjs');
      const {Box3,Vector3}=await import('three');
      const asset='#usda 1.0\ndef Cube "sample"\n{\n    double size = 2\n}\n';
      const model=await readExtraModel(new File([asset],'exchange.usda'));
      return new Box3().setFromObject(model,true).getSize(new Vector3()).toArray();
    });
    for(const x of centimeters)assert.ok(Math.abs(x-0.02)<1e-7,'USD default unit is one centimeter');
    for(const [i,filename] of files.entries()){
      const summary=await page.evaluate(async ({i,name})=>{
        const {readExtraModel}=await import('./extra-model-readers.mjs');
        const {Box3,Vector3}=await import('three');
        const data=await (await fetch('/format-sample/'+i)).blob();
        const article=await readExtraModel(new File([data],name));
        let triangles=0,maps=0,materials=0,vertexColors=0;
        article.traverse(node=>{
          if(!node.isMesh)return;
          triangles+=(node.geometry.index||node.geometry.attributes.position).count/3;
          if(node.geometry.attributes.color)vertexColors++;
          for(const mat of [node.material].flat()){materials++;if(mat.map?.image?.width)maps++;}
        });
        return {triangles,maps,materials,vertexColors,extent:new Box3().setFromObject(article,true).getSize(new Vector3()).toArray()};
      },{i,name:path.basename(filename)});
      assert.ok(summary.triangles>0&&summary.extent.every(Number.isFinite),filename);
      if(i===0)assert.ok(summary.maps>0,'Binary USDZ scan should retain its base color texture');
      if(i===1){assert.equal(summary.triangles,4);for(const x of summary.extent)assert.ok(Math.abs(x-0.01)<1e-7);}
      if(/(multipletextures\.3mf|elf\.zip)$/i.test(filename))assert.ok(summary.maps>0,'External or packaged textures must be decoded');
      if(/vertexcolors\.3mf$/i.test(filename))assert.ok(summary.vertexColors>0);
      if(/Cube 10x10\.(igs|stp)$/i.test(filename))for(const x of summary.extent)assert.ok(Math.abs(x-0.01)<0.000001);
      console.log(path.basename(filename),JSON.stringify(summary));
    }
  } finally {
    await browser?.close();
    server.kill();
  }
}
check().catch(error=>{console.error(error);process.exitCode=1;});
