const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {chromium} = require('playwright');

const port = '8906';
const url = process.env.WUPAI_TEST_URL || 'http://127.0.0.1:' + port;
const normals = {front:[0,0,1],back:[0,0,-1],left:[-1,0,0],right:[1,0,0],top:[0,1,0],bottom:[0,-1,0]};
const stl = Buffer.from('solid wedge\n' +
  [[[0,0,0],[6,0,0],[0,4,0]],[[0,0,0],[0,4,0],[0,0,2]],[[0,0,0],[0,0,2],[6,0,0]],[[6,0,0],[0,0,2],[0,4,0]]]
    .map(tri=>'facet normal 0 0 0\nouter loop\n'+tri.map(v=>'vertex '+v.join(' ')).join('\n')+'\nendloop\nendfacet').join('\n')+'\nendsolid wedge');

async function openModel(page) {
  await page.goto(url);
  await page.waitForFunction(()=>document.querySelector('#fruit-file')?.onchange);
  assert.equal(await page.locator('#projection-toggle').isVisible(),false);
  await page.locator('#library-search').focus();await page.keyboard.type('p');
  assert.equal(await page.locator('#library-search').inputValue(),'p');
  await page.locator('#library-search').fill('');
  assert.equal(await page.locator('#spin-speed,#playback-toggle').count(),0);
  await page.locator('#fruit-file').setInputFiles({name:'Wedge.stl',mimeType:'application/octet-stream',buffer:stl});
  await page.locator('[data-model-id]').filter({hasText:'Wedge'}).click();
  await page.locator('#view-cube').waitFor();
  await page.evaluate(async()=>{window.v=globalThis.SAFARI_VIEWER||(await import('./app.mjs')).viewer;});
  await page.waitForFunction(()=>document.querySelector('.view-cube-body').style.transform);
  // Labels and their hit surfaces coincide for all three initially visible faces.
  const hits=await page.locator('.view-face-name:not([hidden])').evaluateAll(labels=>labels.map(label=>{
    const r=label.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.dataset.viewFace;
  }));
  assert.deepEqual(hits.sort(),['front','right','top']);
  if(process.env.WUPAI_CUBE_SCREENSHOTS){
    const {width,height}=page.viewportSize();
    await page.screenshot({path:require('node:path').join(process.env.WUPAI_CUBE_SCREENSHOTS,'view-cube-'+width+'.png'),clip:{x:width-160,y:height-200,width:160,height:200}});
  }
}
const snapshot=page=>page.evaluate(()=>({
  pose:v.artifactPivot.quaternion.toArray(),light:v.lighting.direction,
  target:v.controls.target.toArray(),zoom:v.camera.zoom,distance:v.camera.position.distanceTo(v.controls.target),
  cube:document.querySelector('.view-cube-body').style.transform,
  origin:v.camera.position.clone().set(0,0,0).project(v.camera).toArray()
}));
async function drag(page,button,x,y,dx,dy){
  await page.mouse.move(x,y);await page.mouse.down({button});await page.mouse.move(x+dx,y+dy,{steps:6});await page.mouse.up({button});
}
async function framing(page){
  return page.evaluate(()=>{
    v.camera.updateMatrixWorld();
    const center=v.controls.target.clone(),right=center.clone().set(1,0,0).applyQuaternion(v.camera.quaternion);
    return {pose:v.artifactPivot.quaternion.toArray(),rotation:v.camera.quaternion.toArray(),center:center.toArray(),
      screen:center.clone().project(v.camera).toArray().slice(0,2),
      scale:center.clone().add(right).project(v.camera).x-center.clone().project(v.camera).x};
  });
}
function assertFraming(before,after){
  for(const field of ['pose','rotation','center','screen'])
    assert.ok(before[field].every((n,i)=>Math.abs(n-after[field][i])<1e-6),field);
  assert.ok(Math.abs(before.scale-after.scale)<1e-7,'target plane scale');
}
async function cubeCenter(page){
  return page.evaluate(()=>{
    const host=document.querySelector('#view-cube'),body=host.querySelector('.view-cube-body');
    const transform=new DOMMatrix(getComputedStyle(body).transform);
    const surfaces=Array.from(body.querySelectorAll('[data-view-face]')).filter(face=>{
      const normal=transform.multiply(new DOMMatrix(getComputedStyle(face).transform));
      return normal.m33>1e-7;
    }).map(face=>face.getBoundingClientRect());
    const minX=Math.min(...surfaces.map(r=>r.left)),maxX=Math.max(...surfaces.map(r=>r.right));
    const minY=Math.min(...surfaces.map(r=>r.top)),maxY=Math.max(...surfaces.map(r=>r.bottom));
    const hostBox=host.getBoundingClientRect(),button=document.querySelector('#projection-toggle').getBoundingClientRect();
    return {faces:surfaces.length,dx:(minX+maxX-button.left-button.right)/2,dy:(minY+maxY-hostBox.top-hostBox.bottom)/2,width:maxX-minX,height:maxY-minY};
  });
}
function assertCentered(center){
  assert.ok(center.faces>=1 && center.faces<=3 && Math.abs(center.dx)<.08 && Math.abs(center.dy)<.08,JSON.stringify(center));
}
async function navigationHit(page){
  assert.ok(await page.locator('#projection-toggle').evaluate(el=>{
    const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }),'projection button stays hittable');
}
async function recordLayout(page,state){
  if(process.env.WUPAI_CUBE_SCREENSHOTS)await page.screenshot({path:require('node:path').join(process.env.WUPAI_CUBE_SCREENSHOTS,state+'-'+page.viewportSize().width+'.png')});
}
async function checkDesktop(page) {
  await openModel(page);
  const start=await snapshot(page),initialFraming=await framing(page);
  assertCentered(await cubeCenter(page));
  await drag(page,'middle',480,420,60,28);
  const pan=await snapshot(page);
  assert.notDeepEqual(start.target,pan.target);assert.deepEqual(start.pose,pan.pose);assert.equal(start.light,pan.light);
  assert.ok(Math.abs((pan.origin[0]-start.origin[0])*page.viewportSize().width/2-60)<.01);
  assert.ok(Math.abs((start.origin[1]-pan.origin[1])*page.viewportSize().height/2-28)<.01);
  await drag(page,'left',480,420,50,24);
  await page.waitForFunction(old=>document.querySelector('.view-cube-body').style.transform!==old,start.cube);
  const turn=await snapshot(page);assert.notDeepEqual(pan.pose,turn.pose);
  assertCentered(await cubeCenter(page));
  for(const [dx,dy] of [[36,-21],[-44,13],[17,42],[-31,15]]){
    const old=await snapshot(page);await drag(page,'left',480,420,dx,dy);
    await page.waitForFunction(last=>document.querySelector('.view-cube-body').style.transform!==last,old.cube);
    assertCentered(await cubeCenter(page));
  }
  await drag(page,'right',480,420,50,24);assert.notEqual((await snapshot(page)).light,turn.light);
  await page.mouse.wheel(0,-160);
  await page.waitForFunction(old=>Math.abs(v.camera.position.distanceTo(v.controls.target)-old)>.001,turn.distance);
  const toggle=page.locator('#projection-toggle'),beforeSwitch=await framing(page);
  assert.equal(await toggle.count(),1,'projection control beside the cube');
  assert.equal(await toggle.innerText(),'透视');
  assert.match(await toggle.getAttribute('aria-label'),/小键盘 5.*P/);
  await toggle.click();
  assert.equal(await page.evaluate(()=>v.camera.isOrthographicCamera),true);
  assert.equal(await toggle.innerText(),'正交');assertFraming(beforeSwitch,await framing(page));
  await page.keyboard.press('p');
  assert.equal(await page.evaluate(()=>v.camera.isPerspectiveCamera),true);assertFraming(beforeSwitch,await framing(page));
  await page.keyboard.press('Numpad5');
  assert.equal(await page.evaluate(()=>v.camera.isOrthographicCamera),true);
  await page.keyboard.press('Alt+p');assert.equal(await page.evaluate(()=>v.camera.isOrthographicCamera),true);
  await page.locator('#view-toggle').click();await page.locator('#help-open').click();await page.keyboard.press('p');
  assert.equal(await page.evaluate(()=>v.camera.isOrthographicCamera),true);await page.keyboard.press('Escape');
  await page.locator('#fruit-toggle').click();
  await page.locator('#library-search').focus();await page.keyboard.type('p');
  assert.equal(await page.locator('#library-search').inputValue(),'p');
  assert.equal(await page.evaluate(()=>v.camera.isOrthographicCamera),true);
  await page.locator('#library-search').fill('');await page.keyboard.press('Escape');
  // A native keyboard activation also reaches the faces turned away from the camera.
  for(const [face,normal] of Object.entries(normals)){
    const button=page.locator('[data-view-face="'+face+'"]');await button.focus();await page.keyboard.press('Enter');
    const view=await page.evaluate(()=>({ortho:v.camera.isOrthographicCamera,direction:v.camera.getWorldDirection(v.camera.position.clone()).negate().toArray(),up:v.camera.position.clone().set(0,1,0).applyQuaternion(v.camera.quaternion).toArray(),pose:v.artifactPivot.quaternion.toArray()}));
    assert.equal(view.ortho,true);assert.deepEqual(view.pose,[0,0,0,1]);
    assertCentered(await cubeCenter(page));
    assert.equal(await toggle.innerText(),'正交');
    assert.ok(normal.every((n,i)=>Math.abs(n-view.direction[i])<1e-7),face+' '+view.direction);
    const up=face==='top'?[0,0,-1]:face==='bottom'?[0,0,1]:[0,1,0];
    assert.ok(up.every((n,i)=>Math.abs(n-view.up[i])<1e-7),face+' up '+view.up);
  }
  const before=await snapshot(page);
  await page.mouse.move(480,420);await page.mouse.wheel(0,-160);
  await page.waitForFunction(old=>v.camera.zoom>old,before.zoom);
  await drag(page,'middle',480,420,60,28);assert.notDeepEqual((await snapshot(page)).target,before.target);
  const pole=await framing(page);
  await toggle.click();assertFraming(pole,await framing(page));
  await page.keyboard.press('Numpad5');assertFraming(pole,await framing(page));
  await page.locator('#view-toggle').click();await page.locator('#reset').click();
  assert.equal(await page.evaluate(()=>v.camera.isPerspectiveCamera),true);
  await page.keyboard.press('p');assert.equal(await page.evaluate(()=>v.camera.isPerspectiveCamera),true);
  assert.equal(await toggle.innerText(),'透视');assertFraming(initialFraming,await framing(page));
  await page.locator('#rotate').click();
  await page.waitForFunction(()=>v.spinPivot.rotation.y>0);
  const spin=await snapshot(page);
  await page.waitForFunction(old=>document.querySelector('.view-cube-body').style.transform!==old,spin.cube);
}
async function checkTouch(page) {
  await openModel(page);
  assert.equal(await page.locator('#send-to-blender,[data-send-blender]').count(),0);
  const toggle=page.locator('#projection-toggle'),box=await toggle.boundingBox();
  assert.ok(box.width>=44 && box.height>=44 && box.x>=0 && box.x+box.width<=page.viewportSize().width);
  await toggle.tap();assert.equal(await page.evaluate(()=>v.camera.isOrthographicCamera),true);
  await toggle.tap();assert.equal(await page.evaluate(()=>v.camera.isPerspectiveCamera),true);
  const face=page.locator('[data-view-face="front"]');
  await face.tap();assert.equal(await page.evaluate(()=>v.camera.isOrthographicCamera),true);
  const b=await face.boundingBox(),x=Math.round(b.x+b.width/2),y=Math.round(b.y+b.height/2);
  const touch=await page.context().newCDPSession(page);
  const event=(type,points)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  const before=await snapshot(page);
  await event('touchStart',[{x,y}]);await event('touchMove',[{x:x-35,y:y+22}]);await event('touchEnd',[]);
  await page.waitForFunction(old=>document.querySelector('.view-cube-body').style.transform!==old,before.cube);
  assert.notDeepEqual((await snapshot(page)).pose,before.pose);
  await event('touchStart',[{x:140,y:390,id:1},{x:220,y:390,id:2}]);
  await event('touchMove',[{x:110,y:390,id:1},{x:250,y:390,id:2}]);await event('touchEnd',[]);
  assert.ok((await snapshot(page)).zoom>before.zoom);
  await page.setViewportSize({width:320,height:640});
  for(const [lang,label,tip] of [['zh-TW','正交','小鍵盤'],['en','Orthographic','Numpad 5']]){
    await page.locator('#view-toggle').tap();await page.locator('#language-select').selectOption(lang);
    await page.locator('#close-view').tap();assert.equal(await toggle.innerText(),label);
    assert.ok((await toggle.getAttribute('aria-label')).includes(tip));
    const r=await toggle.boundingBox();
    assert.ok(r.x>=0 && r.x+r.width<=320);
    assert.ok(await toggle.evaluate(el=>{
      const b=el.getBoundingClientRect(),hint=document.querySelector('.view-hint').getBoundingClientRect();
      return b.right<=hint.left||b.left>=hint.right||b.bottom<=hint.top||b.top>=hint.bottom;
    }),'narrow projection button and operating hints overlap');
  }
  await toggle.tap();assert.equal(await page.evaluate(()=>v.camera.isPerspectiveCamera),true);
  await page.waitForFunction(()=>document.querySelector('#projection-toggle').textContent==='Perspective');
}
async function checkSendLayout(browser) {
  const page=await browser.newPage({viewport:{width:1280,height:840}});
  try{
    await page.addInitScript(()=>{
      window.sends=[];
      window.wupaiDesktop={checkBlender:async()=>'test',sendToBlender:async(format,bytes,name)=>{
        window.sends.push(name);return {imported:1};
      }};
    });
    await openModel(page);
    assert.equal(await page.locator('#send-to-blender').count(),0);
    await page.keyboard.press('Shift+b');await page.waitForFunction(()=>sends.length===1);
    for(const [width,height] of [[1396,907],[1280,840],[667,375],[390,844],[320,640]]){
      await page.setViewportSize({width,height});
      await page.waitForFunction(()=>v.perspective.view.width===innerWidth && v.perspective.view.height===innerHeight &&
        (!v.autoFrame||v.framedAspect===v.camera.aspect));
      const nav=page.locator('#view-navigation'),box=await nav.boundingBox(),actions=await page.locator('.gallery-console').boundingBox();
      assert.ok(actions.y+actions.height<=box.y-24,'top right actions clear bottom right navigation');
      assert.ok(width-box.x-box.width>=8 && Math.abs((width-box.x-box.width)-(height-box.y-box.height))<1);
      assert.ok(actions.x>=0 && actions.x+actions.width<=width);
      const center=await cubeCenter(page);assertCentered(center);
      const format=r=>[r.x,r.y,r.width,r.height].map(Math.round).join(',');
      const button=await page.locator('#measure-toggle').boundingBox();
      assert.ok(Math.abs(button.x+button.width/2-box.x-box.width/2)<1,'measurement and projection share a vertical axis');
      assert.ok(button.width>=44 && button.height>=44);
      assert.equal(await page.locator('#capture').count(),0);
      const frameBefore=await framing(page);
      {
        const trigger='#measure-toggle',popup='#measure-panel';
        await page.locator(trigger).click();
        await page.locator(popup).evaluate(el=>Promise.all(el.getAnimations().map(animation=>animation.finished)));
        const surface=await page.locator(popup).boundingBox();
        assert.ok(surface && surface.x>=0 && surface.x+surface.width<=actions.x-4 &&
          surface.y>=actions.y-1 && surface.y+surface.height<=box.y-5,JSON.stringify({width,popup,surface,box,actions}));
        assert.ok(await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('#measure-toggle'),{x:button.x+button.width/2,y:button.y+button.height/2}));
        await navigationHit(page);
        if(width===1396||width===320)await recordLayout(page,popup.slice(1));
        await page.keyboard.press('Escape');
      }
      // Opening the tool panel must preserve the full camera frame.
      assertFraming(frameBefore,await framing(page));
      assert.ok(await page.evaluate(()=>v.perspective.view.fullHeight>(innerHeight-document.querySelector('#site-header').getBoundingClientRect().bottom)*.75));
      if(process.env.WUPAI_CUBE_SCREENSHOTS){
        await page.locator('#viewport canvas').click({position:{x:width/2,y:height/2}});await recordLayout(page,'viewer-actions');
      }
      await page.locator('#fruit-toggle').click();assert.ok(await page.locator('#library-search').isVisible());
      await navigationHit(page);
      if(width===1396||width===320)await recordLayout(page,'viewer-library');
      await page.keyboard.press('Escape');
      await page.locator('#view-toggle').click();
      const panel=await page.locator('#view-panel').boundingBox();
      assert.ok(!await nav.isVisible()||panel.y+panel.height<=box.y-4 || panel.x+panel.width<=box.x || panel.x>=box.x+box.width,'open preferences clear navigation');
      assert.ok(panel.height>=Math.min(190,height*.39),'preferences remain usable');
      await navigationHit(page);
      if(width===1396||width===320)await recordLayout(page,'viewer-preferences');
      console.log(width+'x'+height+' tools='+format(actions)+' navigation='+format(box)+' visible cube='+center.width.toFixed(1)+'x'+center.height.toFixed(1)+' center error='+center.dx.toFixed(3)+','+center.dy.toFixed(3)+' preferences height='+Math.round(panel.height));
      await page.keyboard.press('Shift+b');assert.equal(await page.evaluate(()=>sends.length),1);
      if(width===320){
        await page.locator('#language-select').selectOption('en');
        await page.waitForFunction(()=>document.querySelector('#transfer-section summary').textContent==='Import and export');
        await page.locator('#help-open').click();await page.keyboard.press('Shift+b');await page.keyboard.press('Escape');
      }
      await page.locator('#close-view').click();
    }
    await page.locator('#back-to-library').click();
    assert.equal(await page.locator('#capture').isVisible(),false);
    await page.locator('#fruit-file').setInputFiles({name:'Other.stl',mimeType:'application/octet-stream',buffer:stl});
    const card=page.locator('#fruit-library .imported-model').filter({hasText:'Other'}),send=page.locator('#card-context-menu [data-send-blender]');
    await card.waitFor();assert.equal(await send.count(),0);
    await page.locator('#library-search').press('Shift+b');assert.equal(await page.evaluate(()=>sends.length),1);
    await page.locator('#library-search').fill('');
    await card.press('Shift+b');await page.waitForFunction(()=>sends.length===2);
    await card.click({button:'right'});
    assert.equal(await send.getAttribute('aria-label'),'Send to Blender');
    assert.equal(await send.evaluate(el=>el.previousElementSibling.getAttribute('aria-label')),'Move later');
    assert.equal(await send.getAttribute('aria-keyshortcuts'),'Shift+B');
    await send.click();await page.waitForFunction(()=>sends.length===3);
    await card.press('Shift+F10');await send.press('Shift+b');await page.waitForFunction(()=>sends.length===4);
    assert.deepEqual(await page.evaluate(()=>sends),['Wedge','Other','Other','Other']);
  }finally{await page.close();}
}
(async()=>{
  const server=process.env.WUPAI_TEST_URL?null:spawn(process.execPath,['server.cjs'],{env:{...process.env,MUSEUM_PORT:port},stdio:'ignore'});
  let browser;
  try{
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const desktop=await browser.newPage({viewport:{width:1250,height:820}});
    const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors=[];for(const p of [desktop,mobile])p.on('pageerror',e=>errors.push(e.message));
    await checkSendLayout(browser);
    await checkDesktop(desktop);await checkTouch(mobile);assert.deepEqual(errors,[]);
    console.log('PASS viewer and card Blender actions, Shift+B guards, single sends, navigation and preferences at 1280/390/320px, projection mouse/touch, P and Numpad5, six faces and trilingual controls.');
  }finally{await browser?.close();server?.kill();}
})().catch(e=>{console.error(e);process.exitCode=1;});
