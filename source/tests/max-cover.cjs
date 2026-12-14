// Opt-in check using an actual .max file containing a thumbnail property.
const {chromium}=require('playwright');
const fs=require('node:fs/promises'), path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const source=await fs.readFile(path.resolve(process.argv[2])), code=await fs.readFile(path.resolve('max-cover.mjs'),'utf8');
 const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||'msedge'});
 try{
   const page=await browser.newPage();
   await page.setContent('<input type=file>');
   await page.locator('input').setInputFiles(path.resolve(process.argv[2]));
   const stats=await page.evaluate(async code=>{
     const module=await import(URL.createObjectURL(new Blob([code],{type:'text/javascript'})));
     const file=document.querySelector('input').files[0];
     let reads=0,bytes=0;
     const blob=await module.readMaxCover({size:file.size,slice(a,b){reads++;bytes+=b-a;return file.slice(a,b);}});
     if(!blob)throw Error('No MAX thumbnail decoded');
     const image=await createImageBitmap(blob),ctx=document.createElement('canvas').getContext('2d');
     ctx.canvas.width=image.width;ctx.canvas.height=image.height;ctx.drawImage(image,0,0);
     const colors=ctx.getImageData(0,0,image.width,image.height).data;
     const levels=new Set();for(let i=0;i<colors.length;i+=16)levels.add(colors[i]>>3);
     const malformed=await module.readMaxCover(new Blob([new Uint8Array(1024)]));
     return {reads,bytes,width:image.width,height:image.height,imageBytes:blob.size,levels:levels.size,malformed};
   },code);
   assert.equal(stats.malformed,null);assert.ok(stats.imageBytes<256*1024&&stats.imageBytes>0);
   assert.ok(stats.width<=384&&stats.height<=384&&stats.levels>2);
   if(source.length>10*1024**2)assert.ok(stats.bytes<source.length*.2);
   console.log('MAX_EMBEDDED_COVER_PASS',stats);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
