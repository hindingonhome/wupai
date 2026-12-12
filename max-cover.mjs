// Range-read a named CFB stream. Thumbnail requests never load the Scene or geometry.
// Limits apply to malformed files as well as to large collections of legitimate metadata.
const END = 0xfffffffe, FREE = 0xffffffff, MAX_SUMMARY = 9 * 1024 ** 2;
const word = (v,n) => v.getUint16(n,true);
const dword = (v,n) => v.getUint32(n,true);

export async function readMaxCompoundStream(file, streamName, maxBytes = MAX_SUMMARY) {
  let budget = 15 * 1024 ** 2 + maxBytes, requests = 0;
  async function range(start,length) {
    if (start < 0 || length < 0 || start+length > file.size || (budget-=length)<0 || ++requests>4096) throw Error('CFB range');
    return new DataView(await file.slice(start,start+length).arrayBuffer());
  }
  const header = await range(0,512);
  if (header.getUint32(0)!==0xd0cf11e0 || header.getUint32(4)!==0xa1b11ae1 || word(header,28)!==0xfffe) return null;
  const major=word(header,26), shift=word(header,30);
  if (!((major===3 && shift===9) || (major===4 && shift===12)) || word(header,32)!==6 || dword(header,56)!==4096) return null;
  const sector=2**shift, total=Math.floor(file.size/sector)-1, perFat=sector/4;
  const valid=id=>Number.isInteger(id) && id>=0 && id<total;
  const readSector=id=>{
    if (!valid(id)) throw Error('CFB sector');
    return range((id+1)*sector,sector);
  };
  const fatCount=dword(header,44), fatIds=[];
  if (!fatCount || fatCount>Math.ceil(total/perFat)+1) return null;
  function addFat(view,start,count) {
    for(let k=0;k<count && fatIds.length<fatCount;k++){
      const id=dword(view,start+k*4);
      if(id===FREE)break;
      if(!valid(id))throw Error('CFB FAT');
      fatIds.push(id);
    }
  }
  addFat(header,76,109);
  let difat=dword(header,68);
  const chainSeen=new Set();
  while(fatIds.length<fatCount){
    if(chainSeen.has(difat) || chainSeen.size>=dword(header,72))return null;
    chainSeen.add(difat);
    const page=await readSector(difat);
    addFat(page,0,perFat-1);
    difat=dword(page,sector-4);
  }
  const fatCache=new Map();
  async function next(id) {
    const idx=Math.floor(id/perFat);
    if(!valid(id)||idx>=fatIds.length)throw Error('CFB chain');
    if(!fatCache.has(idx))fatCache.set(idx,await readSector(fatIds[idx]));
    return dword(fatCache.get(idx),id%perFat*4);
  }
  let root, entry, id=dword(header,48);
  const decoder=new TextDecoder('utf-16le'), seen=new Set();
  while((!root||!entry) && id!==END && seen.size*sector<2*1024**2) {
    if(seen.has(id))return null;
    seen.add(id);
    const dir=await readSector(id);
    for(let p=0;p<sector;p+=128) {
      const type=dir.getUint8(p+66), length=word(dir,p+64);
      if((type!==2 && type!==5)||length<2||length>64||length%2)continue;
      const name=decoder.decode(new Uint8Array(dir.buffer,p,length-2));
      const stream={id:dword(dir,p+116),size:dword(dir,p+120)};
      if(major===4 && dword(dir,p+124)!==0)continue;
      if(type===5)root=stream;
      if(type===2 && name===streamName)entry=stream;
    }
    if(!root||!entry)id=await next(id);
  }
  if(!root||!entry||entry.size===0||entry.size>maxBytes)return null;
  async function readChain(first,size) {
    const ids=[],seenIds=new Set();
    let s=first;
    while(ids.length<Math.ceil(size/sector)) {
      if(!valid(s)||seenIds.has(s))throw Error('CFB stream');
      ids.push(s);seenIds.add(s);s=await next(s);
    }
    const bytes=new Uint8Array(size);
    for(let i=0;i<ids.length;){
      let j=i+1;
      while(j<ids.length && ids[j]===ids[j-1]+1)j++;
      const count=Math.min(size-i*sector,(j-i)*sector);
      bytes.set(new Uint8Array((await range((ids[i]+1)*sector,count)).buffer),i*sector);
      i=j;
    }
    return new DataView(bytes.buffer);
  }
  if(entry.size>=4096)return readChain(entry.id,entry.size);
  const miniFatBytes=dword(header,64)*sector;
  if(!miniFatBytes||miniFatBytes>2*1024**2||root.size>4*1024**2)return null;
  const miniFat=await readChain(dword(header,60),miniFatBytes), mini=await readChain(root.id,root.size);
  const out=new Uint8Array(entry.size),miniSeen=new Set();
  let miniId=entry.id;
  for(let off=0;off<out.length;off+=64) {
    const length=Math.min(64,out.length-off);
    if(miniId*4+4>miniFat.byteLength||miniId*64+length>mini.byteLength||miniSeen.has(miniId))return null;
    miniSeen.add(miniId);out.set(new Uint8Array(mini.buffer,miniId*64,length),off);miniId=dword(miniFat,miniId*4);
  }
  return new DataView(out.buffer);
}

function thumbnailDib(v) {
  if(!v||word(v,0)!==0xfffe||dword(v,24)<1)return null;
  const section=dword(v,44), end=section+dword(v,section);
  if(end>v.byteLength)return null;
  const count=dword(v,section+4);
  if(count>512||section+8+count*8>end)return null;
  for(let i=0;i<count;i++){
    const p=section+8+i*8;
    if(dword(v,p)!==17)continue; // PIDSI_THUMBNAIL, VT_CF
    const value=section+dword(v,p+4), limit=value+8+dword(v,value+4);
    if(dword(v,value)!==71||limit>end||value+16>limit||dword(v,value+8)!==FREE)return null;
    const format=dword(v,value+12);
    if(format===8||format===17)return {offset:value+16,limit};
    if(format!==3)return null;
    // METAFILEPICT followed by the WMF header. Only inspect raster records.
    const wmf=value+24;
    if(wmf+18>limit||word(v,wmf+2)!==9)return null;
    for(let record=wmf+18;record+6<=limit;){
      const size=dword(v,record)*2, code=word(v,record+4);
      if(size<6||record+size>limit)return null;
      const fixed={0x0f43:28,0x0b41:26,0x0940:22}[code];
      if(fixed && fixed+40<=size)return {offset:record+fixed,limit:record+size};
      record+=size;
    }
  }
  return null;
}

function drawDib(view,{offset,limit}) {
  const length=dword(view,offset), width=view.getInt32(offset+4,true), signedHeight=view.getInt32(offset+8,true);
  const height=Math.abs(signedHeight), bits=word(view,offset+14), bytes=bits/8;
  if(![40,108,124].includes(length)||width<1||height<1||width>2048||height>2048
    ||word(view,offset+12)!==1||![24,32].includes(bits)||dword(view,offset+16)!==0)return null;
  const start=offset+length+dword(view,offset+32)*4, stride=Math.ceil(width*bytes/4)*4;
  if(start+stride*height>limit)return null;
  const factor=Math.min(1,384/Math.max(width,height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*factor));canvas.height=Math.max(1,Math.round(height*factor));
  const ctx=canvas.getContext('2d'), img=ctx.createImageData(canvas.width,canvas.height);
  for(let y=0;y<canvas.height;y++){
    const sy=Math.floor(y*height/canvas.height), row=start+(signedHeight>0?height-1-sy:sy)*stride;
    for(let x=0;x<canvas.width;x++){
      const p=row+Math.floor(x*width/canvas.width)*bytes, o=(y*canvas.width+x)*4;
      img.data[o]=view.getUint8(p+2);img.data[o+1]=view.getUint8(p+1);
      img.data[o+2]=view.getUint8(p);img.data[o+3]=255;
    }
  }
  ctx.putImageData(img,0,0);
  return canvas;
}

export async function readMaxCover(file) {
  try {
    const stream=await readMaxCompoundStream(file, '\x05SummaryInformation'), dib=thumbnailDib(stream);
    if(!dib)return null;
    const canvas=drawDib(stream,dib);
    if(!canvas)return null;
    const image=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.88));
    return image?.size<=256*1024 ? image : null;
  }catch{return null;}
}
