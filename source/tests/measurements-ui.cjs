const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');

function referenceSTL() {
  const points=[[0,0,0],[2.5,0,0],[0,2.5,0],[2.5,2.5,0],[0,0,10],[2.5,0,10],[0,2.5,10],[2.5,2.5,10]];
  const faces=[[0,2,1],[1,2,3],[4,5,6],[5,7,6],[0,1,4],[1,5,4],[2,6,3],[3,6,7],[0,4,2],[2,4,6],[1,3,5],[3,7,5]];
  return Buffer.from('solid sample\n'+faces.map(ids=>'facet normal 0 0 0\nouter loop\n'+ids.map(id=>'vertex '+points[id].join(' ')).join('\n')+'\nendloop\nendfacet').join('\n')+'\nendsolid sample');
}
function referenceGLTF() {
  const vertices=Buffer.from(new Float32Array([0,0,0,0.04,0,0,0.04,0.03,0]).buffer);
  return Buffer.from(JSON.stringify({
    asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    buffers:[{byteLength:vertices.length,uri:'data:application/octet-stream;base64,'+vertices.toString('base64')}],
    bufferViews:[{buffer:0,byteLength:vertices.length}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[0.04,0.03,0]}],
  }));
}
(async()=>{
  const port=process.env.WUPAI_MEASURE_PORT||'8893',url=process.env.WUPAI_TEST_URL||'http://127.0.0.1:'+port;
  const server=process.env.WUPAI_TEST_URL?null:spawn(process.execPath,['server.cjs'],{env:{...process.env,MUSEUM_PORT:port},stdio:'ignore'});
  let browser;
  try{
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1280,height:850}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(()=>document.querySelector('#fruit-file')?.onchange);
    await page.locator('#fruit-file').setInputFiles({name:'Reference prism.stl',mimeType:'application/octet-stream',buffer:referenceSTL()});
    await page.locator('[data-model-id]').filter({hasText:'Reference prism'}).click();
    await page.locator('#measure-toggle').click();
    const extents=()=>page.locator('#measure-extents output').allTextContents();
    assert.deepEqual(await extents(),['2.5','2.5','10']);
    assert.ok(await page.locator('#measure-unknown').isVisible());
    await page.locator('#measure-assign').selectOption('mm');
    assert.deepEqual(await extents(),['2.5 mm','2.5 mm','10 mm']);
    await page.waitForFunction(()=>document.querySelector('.measurement-frame')?.getAttribute('d')?.includes('M'));
    if(process.env.WUPAI_MEASURE_SCREENSHOT)await page.screenshot({path:'verification/measure-prism.png'});
    await page.locator('#measure-display').selectOption('cm');
    assert.deepEqual(await extents(),['0.25 cm','0.25 cm','1 cm']);
    await page.locator('#measure-distance').click();
    const corners=()=>page.evaluate(async()=>{
      const viewer=globalThis.SAFARI_VIEWER||(await import('./app.mjs')).viewer;
      const source=viewer.root.sourceModel,bounds=source.measurementBounds;
      const rect=viewer.renderer.domElement.getBoundingClientRect();
      const screen=v=>{const p=v.applyMatrix4(source.matrixWorld).project(viewer.camera);return [rect.x+(p.x+1)*rect.width/2,rect.y+(1-p.y)*rect.height/2];};
      const high=bounds.max.clone(),low=high.clone();low.y=bounds.min.y;low.x=bounds.min.x;
      const sameHeight=high.clone();sameHeight.z=bounds.min.z;
      // Nudge inward for reliable ray hits near the silhouette; keep inside the vertex snap radius.
      const inside=bounds.getCenter(high.clone());inside.x=(inside.x+bounds.max.x)/2;
      const center=screen(inside);
      return [high,low,sameHeight].map(screen).map(([x,y])=>{
        const dx=center[0]-x,dy=center[1]-y,ratio=3.5/Math.hypot(dx,dy);
        return [x+dx*ratio,y+dy*ratio];
      });
    });
    const edge=await corners();
    const vertical=page.getByRole('button',{name:'垂直',exact:true});
    const straight=page.getByRole('button',{name:'直线',exact:true});
    const readDistance=()=>page.locator('#measure-status').textContent();
    assert.ok(await straight.isVisible() && await vertical.isVisible(),'both distance choices are available');
    await page.mouse.click(...edge[0]);await vertical.click();await page.mouse.click(...edge[1]);
    assert.equal(await readDistance(),'垂直距离 1 cm');
    await page.waitForFunction(()=>document.querySelector('.measurement-guide').getAttribute('d').includes('L') &&
      document.querySelector('.measure-label').textContent==='1 cm');
    await straight.click();
    assert.equal(await readDistance(),'距离 1.03078 cm');
    await vertical.click();
    await page.locator('#measure-again').click();
    await page.mouse.click(...edge[0]);await page.mouse.click(...edge[2]);
    assert.equal(await readDistance(),'垂直距离 0 cm');
    await page.locator('#measure-again').click();
    await page.mouse.click(...edge[0]);await page.mouse.click(...edge[1]);
    const initialMarkers=await page.locator('.measure-point').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('cy')));
    await page.mouse.move(...edge[0]);await page.mouse.down();await page.mouse.move(edge[0][0]+60,edge[0][1]-50,{steps:8});await page.mouse.up();
    await page.mouse.wheel(0,-180);
    await page.waitForFunction(initial=>[...document.querySelectorAll('.measure-point')].some((n,i)=>n.getAttribute('cy')!==initial[i]),initialMarkers);
    await page.locator('#measure-display').selectOption('mm');
    assert.equal(await readDistance(),'垂直距离 10 mm');
    await straight.click();
    assert.equal(await readDistance(),'距离 10.3078 mm');
    await page.locator('#measure-display').selectOption('cm');
    await page.locator('[data-view-face="front"]').focus();
    await page.keyboard.press('Enter');
    assert.ok(await page.evaluate(async()=>(globalThis.SAFARI_VIEWER||(await import('./app.mjs')).viewer).camera.isOrthographicCamera));
    await vertical.click();
    assert.equal(await readDistance(),'垂直距离 1 cm');
    await page.locator('#measure-again').click();
    const frontCorners=await corners();
    await page.mouse.click(...frontCorners[1]);await page.mouse.click(...frontCorners[0]);
    assert.equal(await readDistance(),'垂直距离 1 cm');
    await page.locator('#measure-again').click();
    await page.mouse.move(...edge[0]);await page.mouse.down();await page.mouse.move(edge[0][0]+55,edge[0][1]+35,{steps:10});await page.mouse.up();
    assert.ok((await page.locator('#measure-status').textContent()).includes('起点'));
    await page.mouse.wheel(0,-200);
    await page.locator('#measure-bounds').click();
    assert.deepEqual(await extents(),['0.25 cm','0.25 cm','1 cm']);
    await page.reload();
    await page.locator('[data-model-id]').filter({hasText:'Reference prism'}).click();
    await page.locator('#measure-toggle').click();
    assert.equal(await page.locator('#measure-assign').inputValue(),'mm');
    assert.equal(await page.locator('#measure-display').inputValue(),'cm');
    assert.deepEqual(await extents(),['0.25 cm','0.25 cm','1 cm']);
    // Back up and recover into a fresh browser profile to verify complete portability.
    await page.locator('#view-toggle').click();
    await page.locator('#backup-section summary').click();
    const download=page.waitForEvent('download');
    await page.locator('#save-library').click();
    const backup=await (await download).path();
    const restored=await browser.newPage();
    await restored.goto(url);
    await restored.waitForFunction(()=>document.querySelector('#load-library')?.onchange);
    await restored.locator('#load-library').setInputFiles(backup);
    await restored.locator('[data-model-id]').filter({hasText:'Reference prism'}).click();
    await restored.locator('#measure-toggle').click();
    assert.equal(await restored.locator('#measure-assign').inputValue(),'mm');
    assert.equal(await restored.locator('#measure-display').inputValue(),'cm');
    assert.deepEqual(await restored.locator('#measure-extents output').allTextContents(),['0.25 cm','0.25 cm','1 cm']);
    await restored.close();
    await page.locator('#close-view').click();
    await page.locator('#measure-toggle').click();
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.locator('#measure-toggle').isVisible());
    const panel=await page.locator('#measure-panel').boundingBox();
    assert.ok(panel.x>=0&&panel.x+panel.width<=391);
    await page.locator('#back-to-library').click();
    assert.equal(await page.locator('#measure-toggle').isVisible(),false);
    await page.locator('#fruit-file').setInputFiles('tests/fixtures/tetrahedron.step');
    await page.locator('[data-model-id]').filter({hasText:'tetrahedron'}).click();
    await page.locator('#measure-toggle').click();
    assert.deepEqual(await extents(),['10 mm','10 mm','10 mm']);
    assert.equal(await page.locator('#measure-assign-row').isVisible(),false);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#measure-panel').isVisible(),false);
    // glTF uses source Y as height and metres as its native unit.
    await page.setViewportSize({width:1280,height:850});
    await page.locator('#back-to-library').click();
    await page.locator('#fruit-file').setInputFiles({name:'Metric triangle.gltf',mimeType:'model/gltf+json',buffer:referenceGLTF()});
    await page.locator('[data-model-id]').filter({hasText:'Metric triangle'}).click();
    await page.locator('#measure-toggle').click();await page.locator('#measure-distance').click();
    // Pan the triangle clear of the open measuring panel before picking its far vertex.
    await page.mouse.move(650,440);await page.mouse.down({button:'middle'});
    await page.mouse.move(485,440,{steps:6});await page.mouse.up({button:'middle'});
    const triangle=await corners();
    assert.ok(await page.evaluate(points=>points.every(([x,y])=>document.elementFromPoint(x,y)?.tagName==='CANVAS'),triangle));
    await page.mouse.click(...triangle[1]);await page.mouse.click(...triangle[0]);
    assert.equal(await readDistance(),'距离 50 mm');
    await vertical.click();
    assert.equal(await readDistance(),'垂直距离 30 mm');
    const touch=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    await touch.goto(url);
    await touch.waitForFunction(()=>document.querySelector('#fruit-file')?.onchange);
    await touch.locator('#fruit-file').setInputFiles({name:'Touch prism.stl',mimeType:'application/octet-stream',buffer:referenceSTL()});
    await touch.locator('[data-model-id]').filter({hasText:'Touch prism'}).tap();
    await touch.locator('#measure-toggle').tap();await touch.locator('#measure-distance').tap();
    const taps=await touch.evaluate(async()=>{
      const viewer=globalThis.SAFARI_VIEWER||(await import('./app.mjs')).viewer;
      const source=viewer.root.sourceModel,bounds=source.measurementBounds;
      const rect=viewer.renderer.domElement.getBoundingClientRect();
      return [-0.3,0.2].map(fraction=>{
        const p=bounds.max.clone();p.x=0;p.y*=fraction;
        p.applyMatrix4(source.matrixWorld).project(viewer.camera);
        return [rect.x+(p.x+1)*rect.width/2,rect.y+(1-p.y)*rect.height/2];
      });
    });
    for(const [x,y] of taps)await touch.touchscreen.tap(Math.round(x),Math.round(y));
    assert.match(await touch.locator('#measure-status').textContent(),/^距离 /);
    await touch.getByRole('button',{name:'垂直',exact:true}).tap();
    assert.match(await touch.locator('#measure-status').textContent(),/^垂直距离 [\d.]+$/);
    assert.deepEqual(errors,[]);console.log('PASS source-axis XYZ, STL/glTF heights, STEP units, zero height, straight/vertical switching, orthographic picking, drag, zoom and touch');
  }finally{await browser?.close();server?.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
