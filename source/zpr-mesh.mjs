import {decodeZtlTool} from './ztl-mesh.mjs';

const text = new TextDecoder('utf-8', {fatal:true});
const START = 0x18003, END = 0x8803;
const invalid = () => {throw new Error('ZBrush 工程的活动工具记录不完整。');};
const unsupported = () => {throw new Error('这份 ZBrush 工程的活动工具布局尚未支持。');};
const view = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function stringAt(bytes, start) {
  const end=bytes.indexOf(0,start);
  if(end<start || end-start>4096) invalid();
  return {name:text.decode(bytes.subarray(start,end)),next:end+1};
}

// Offset table for projects saved with the 2026.0.1 serialization version.
// All addresses are file offsets, including those of inactive tools.
async function activeTool(size,read) {
  async function record(start,limit,expected) {
    if(!Number.isSafeInteger(start) || start<0 || start+14>limit) invalid();
    const h=view(await read(start,10)),end=start+h.getUint32(6,true);
    if(h.getUint32(0,true)!==START || h.getUint16(4,true)!==expected ||
       end<start+14 || end>limit || view(await read(end-4,4)).getUint32(0,true)!==END) invalid();
    return {start,end};
  }
  if(size<92) invalid();
  const header=await read(0,92);
  if(text.decode(header.subarray(0,11))!=='ZBrush File' || view(header).getUint32(76,true)!==0x5a5052 ||
     view(header).getUint32(80,true)!==1009 || text.decode(header.subarray(84,92))!=='20260001') unsupported();
  let cursor=92;
  for(const type of [12,1,10]) cursor=(await record(cursor,size,type)).end;
  const project=await record(cursor,size,14), limit=project.end-4;
  if(project.start+10+116>limit) invalid();
  const directory=view(await read(project.start+10,116));
  if(directory.getUint32(0,true)!==14) unsupported();
  const offset=index=>Number(directory.getBigUint64(4+8*index,true));
  const shelfOffset=offset(5), selectionOffset=offset(4);
  if(shelfOffset<project.start+126 || selectionOffset<=shelfOffset || selectionOffset>=limit) invalid();
  const shelf=await record(shelfOffset,selectionOffset,1);
  const scene=await record(selectionOffset,limit,1);
  // This scene state stores a camera record followed by the active slot and its name.
  if((await read(scene.start+10,1))[0]!==1) unsupported();
  const camera=await record(scene.start+11,scene.end-4,1);
  const length=scene.end-4-camera.end;
  if(length<6 || length>4101) invalid();
  const selected=await read(camera.end,length), slot=view(selected).getUint32(0,true);
  const sceneName=stringAt(selected,4);
  if(!sceneName.name || sceneName.next!==length) invalid();

  let active=null, tools=0;
  const shelfLimit=shelf.end-4;
  cursor=shelf.start+10;
  while(cursor<shelfLimit) {
    const state=(await read(cursor++,1))[0];
    if(state===0) break;
    if(state!==1 && state!==2) unsupported();
    if(++tools>2048) invalid();
    const tool=await record(cursor,shelfLimit,1004);
    if(state===2) {
      if(active) invalid();
      active=tool;
    }
    cursor=tool.end;
  }
  if(!active) unsupported();
  const catalog=await record(cursor,shelfLimit,2);
  if(catalog.end!==shelfLimit || catalog.end-catalog.start>2*1024*1024 || catalog.end-catalog.start<18) invalid();
  const entries=await read(catalog.start+10,catalog.end-catalog.start-14);
  const count=view(entries).getUint32(0,true);
  if(count<tools || count>4096) invalid();
  let named=false;
  cursor=4;
  for(let i=0;i<count;i++) {
    if(cursor+5>entries.length) invalid();
    const id=view(entries).getUint32(cursor,true),entry=stringAt(entries,cursor+4);
    if(id===slot) {
      if(named || sceneName.name!==entry.name) invalid();
      named=true;
    }
    cursor=entry.next;
  }
  if(!named || cursor!==entries.length) invalid();

  // Confirm the active record's own tool name too. Archives can contain several
  // tool slots with the same name, so the name alone is never a selection key.
  const label=await record(active.start+64,active.end-4,12);
  const nameLength=label.end-label.start-16;
  if(nameLength<2 || nameLength>4097) invalid();
  const bytes=await read(label.start+12,nameLength),path=stringAt(bytes,0);
  if(path.next!==nameLength || path.name.split(/[\\/]/).pop()!==sceneName.name) unsupported();
  if(active.end-active.start>160*1024*1024) throw new Error('ZBrush 活动工具超过本机预览大小上限。');
  return active;
}

async function decodeFrom(size,read) {
  const {start,end}=await activeTool(size,read);
  const bytes=await read(start,end-start);
  return decodeZtlTool(bytes,{start:0,end:bytes.length});
}

export function decodeZprMesh(buffer) {
  const bytes=ArrayBuffer.isView(buffer)?new Uint8Array(buffer.buffer,buffer.byteOffset,buffer.byteLength):new Uint8Array(buffer);
  return decodeFrom(bytes.length,(offset,length)=>bytes.subarray(offset,offset+length));
}

export function readZprMesh(file) {
  return decodeFrom(file.size,async(offset,length)=>new Uint8Array(await file.slice(offset,offset+length).arrayBuffer()));
}
