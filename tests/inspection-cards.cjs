const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright');

async function measurements(image) {
  return image.evaluate(async img=>{
    await img.decode();
    const canvas=document.createElement('canvas');
    const size=canvas.width=canvas.height=256, ctx=canvas.getContext('2d');
    ctx.drawImage(img,0,0,size,size);
    const pixels=ctx.getImageData(0,0,size,size).data, luminance=[];
    let left=size, right=-1, top=size, bottom=-1;
    for(let i=0;i<pixels.length;i+=4){
      if(pixels[i+3]<210)continue;
      const x=(i/4)%size, y=Math.floor(i/(4*size));
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      luminance.push(pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722);
    }
    luminance.sort((a,b)=>a-b);
    const quantile=p=>Math.round(luminance[Math.floor(luminance.length*p)]);
    return {span:Math.max(right-left+1,bottom-top+1)/size,p10:quantile(.1),median:quantile(.5),p90:quantile(.9)};
  });
}

(async()=>{
  const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1200,height:820}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(process.env.WUPAI_TEST_URL||'http://127.0.0.1:8765');
    await page.waitForFunction(()=>typeof document.querySelector('#fruit-file')?.onchange==='function');
    const magics=process.env.WUPAI_MAGICS_SAMPLES;
    const files=magics?[path.join(magics,'impeller.stl'),path.join(magics,'3D_Wheel_Knuckle.3mf'),path.join(magics,'Bicycle_bracket.stp')]:[];
    files.push(...process.argv.slice(2));
    if(!files.length)files.push(path.resolve('tests/fixtures/world-units.fbx'));
    for(const f of files){
      await page.locator('#fruit-file').setInputFiles(f);
      const name=path.basename(f,path.extname(f));
      const img=page.locator('.imported-model').filter({has:page.getByText(name,{exact:true})}).locator('img');
      await img.waitFor({timeout:90000});
      const m=await measurements(img);
      console.log(name,m);
      if(!/\.(zpr|ztl)$/i.test(f)){
        assert.ok(m.span>.86 && m.span<.94,'thumbnail framing: '+name);
        if(/impeller/i.test(f))assert.ok(m.p90-m.p10>=25 && m.median<220,'readable metal shading');
      }
    }
    if(process.env.WUPAI_INSPECTION_SCREENSHOT)await page.locator('#fruit-library').screenshot({path:process.env.WUPAI_INSPECTION_SCREENSHOT});
    // Simulate a previous application version: erase only cached thumbnails in this test profile.
    await page.evaluate(()=>new Promise((resolve,reject)=>{
      const r=indexedDB.open('wupai-personal-library',1);
      r.onsuccess=()=>{
        const db=r.result, tx=db.transaction('library','readwrite'), os=tx.objectStore('library'), read=os.get('state');
        read.onsuccess=()=>{const state=read.result;for(const m of state.models){delete m.thumbnail;delete m.thumbnailVersion;}os.put(state,'state');};
        tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
      };
    }));
    await page.reload();
    await page.waitForFunction(n=>document.querySelectorAll('#fruit-library .stored-preview').length===n,files.length,{timeout:180000});
    assert.equal(await page.locator('#preferences-undo').isDisabled(),true);
    assert.deepEqual(errors,[]);
    console.log('THUMBNAILS_AND_EXISTING_LIBRARY_REFRESH_PASS',files.length);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
