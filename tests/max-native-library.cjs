// Optional offline acceptance using an authorized .max and its linked diffuse map.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const [source,image]=process.argv.slice(2);
(async()=>{
  if(!source||!image)throw Error('Expected .max and its diffuse PNG paths.');
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const context=await browser.newContext({offline:true});
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message.slice(0,800)));
    await page.goto(pathToFileURL(path.resolve('物派-离线版.html')).href);
    await page.waitForFunction(()=>document.querySelector('#fruit-file')?.onchange);
    assert.equal(await page.evaluate(()=>typeof globalThis.wupaiDesktop),'undefined');
    await page.locator('#fruit-file').setInputFiles([source,image]);
    const card=page.locator('#fruit-library .imported-model').first();
    await card.waitFor({timeout:120000});
    assert.equal(await page.locator('#fruit-library .imported-model').count(),1);
    await card.click();
    await page.waitForFunction(()=>document.getElementById('library-home').hidden,undefined,{timeout:60000});
    async function inspect(){
      return page.evaluate(async()=>{
        const {viewer}=await import('offline/app.mjs'),root=viewer.root.sourceModel;
        let triangles=0,uv=0,width=0,height=0;
        root.traverse(n=>{if(n.isMesh){
          triangles+=(n.geometry.index||n.geometry.getAttribute('position')).count/3;
          uv+=n.geometry.getAttribute('uv')?.count||0;
          for(const m of [].concat(n.material)){if(m.map?.image){width=m.map.image.width;height=m.map.image.height;}}
        }});
        return {triangles,uv,width,height};
      });
    }
    const result=await inspect();
    assert.equal(result.triangles,199982);assert.equal(result.uv,175142);assert.equal(Math.max(result.width,result.height),8192);
    await page.reload();await card.waitFor();await card.click();
    await page.waitForFunction(()=>document.getElementById('library-home').hidden);
    assert.deepEqual(await inspect(),result);assert.deepEqual(errors,[]);
    console.log('OFFLINE_MAX_MULTIFILE_LIBRARY_AND_REOPEN_PASS',result);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
