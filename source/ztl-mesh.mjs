// Native static PolyMesh3D reader. File records are little endian. Structural
// versions are contextual: a 13 in the tool table is different from a marker 13.
const START = 0x18003, END = 0x8803;
const MEMORY_LIMIT = 100 * 1024 * 1024;
const text = new TextDecoder();
const unsupported = () => {throw new Error('这份 ZBrush 工程使用了尚未支持的网格布局。');};
const invalid = () => {throw new Error('ZBrush 网格记录不完整或索引无效。');};

class MeshReader {
  constructor(input) {
    this.bytes = ArrayBuffer.isView(input)
      ? new Uint8Array(input.buffer,input.byteOffset,input.byteLength) : new Uint8Array(input);
    this.view = new DataView(this.bytes.buffer,this.bytes.byteOffset,this.bytes.byteLength);
    this.outputBytes = 0;
  }
  u16(at) {return this.view.getUint16(at,true);}
  u32(at) {return this.view.getUint32(at,true);}
  record(at,limit) {
    if (at < 0 || at+14 > limit || this.u32(at)!==START) invalid();
    const end=at+this.u32(at+6);
    if (end<at+14 || end>limit || this.u32(end-4)!==END) invalid();
    return {at,end,type:this.u16(at+4)};
  }
  // Skip complete sibling records, including image data, undo states and deformers.
  *children(parent) {
    const limit=parent.end-4;
    let at=parent.at+10;
    while (at+14<=limit) {
      if (this.bytes[at]!==3 || this.u32(at)!==START) {at++;continue;}
      const child=this.record(at,limit);
      yield child;
      at=child.end;
    }
  }
  reserve(size) {
    this.outputBytes+=size;
    if (this.outputBytes>MEMORY_LIMIT) throw new Error('ZBrush 网格超过本机预览大小上限。');
  }
  meshArray(parent,stride) {
    for (const item of this.children(parent)) {
      if (item.type!==4 || item.at+42>item.end || this.u32(item.at+14)!==stride) continue;
      const count=this.u32(item.at+19);
      if (!count || this.u32(item.at+23)!==count || this.bytes[item.at+27]!==1) unsupported();
      const packed=this.record(item.at+28,item.end-4);
      if (packed.end!==item.end-4 || packed.type!==6) unsupported();
      const at=packed.at, limit=packed.end-4;
      const size=count*stride;
      if (at+34>limit || this.u32(at+10)!==size || this.u16(at+14)!==stride ||
          this.u16(at+16)!==stride || this.u32(at+18)!==1) unsupported();
      const stripSize=this.u32(at+22), slots=this.u32(at+26);
      if (stripSize<stride || stripSize>131072 || stripSize%stride || !slots ||
          slots>Math.ceil(size/stripSize)+1 || at+30+slots*4>limit) invalid();
      this.reserve(size);
      const result=new Uint8Array(size), planes=new Uint8Array(Math.min(size,stripSize));
      let cursor=at+30+slots*4, out=0;
      for (let slot=0;slot<slots;slot++) {
        const length=this.u32(at+30+slot*4);
        if (!length) continue;
        const next=cursor+length, expected=Math.min(stripSize,size-out);
        if (length<8 || next>limit || expected===0 || this.u32(next-4)!==0) invalid();
        if (this.u32(cursor)!==1) unsupported();
        cursor+=4;
        let written=0;
        while (cursor<next-4) {
          const control=this.bytes[cursor++],literal=control>=128,run=literal?256-control:control;
          if (!run || written+run>expected || cursor+(literal?run:1)>next-4) invalid();
          if (literal) {planes.set(this.bytes.subarray(cursor,cursor+run),written);cursor+=run;}
          else planes.fill(this.bytes[cursor++],written,written+run);
          written+=run;
        }
        if (written!==expected || written%stride) invalid();
        const rows=written/stride;
        for (let col=0;col<stride;col++) {
          let dest=out+col;
          for (let row=0;row<rows;row++,dest+=stride) result[dest]=planes[col*rows+row];
        }
        out+=written;cursor=next;
      }
      if (cursor!==limit || out!==size) invalid();
      return result.buffer;
    }
    unsupported();
  }
  shape(node) {
    if (node.type!==13 || node.at+99>=node.end) unsupported();
    const marker=this.record(node.at+35,node.end-4);
    const rect=this.record(marker.end,node.end-4);
    const positions=this.record(rect.end,node.end-4);
    const topology=this.record(positions.end,node.end-4);
    if (marker.type!==13 || rect.type!==1 || positions.type!==93 || topology.type!==19 ||
        positions.at+79>positions.end-4 || topology.at+28>topology.end-4) unsupported();
    return {positions,topology};
  }
  part(shape,name) {
    const {positions:points,topology}=shape;
    const count=this.u32(points.at+75);
    // A multiresolution tool may contain only its coarse topology beside fine
    // sculpt points. Drawing that pair together would silently lose the sculpt.
    if (count!==this.u32(topology.at+23)) throw new Error('这份雕刻的精细顶点与基础拓扑属于不同细分层级，目前无法还原该层网格。');
    const positions=new Float32Array(this.meshArray(points,12));
    if (positions.length!==count*3 || count<3) invalid();
    for (let i=0;i<positions.length;i+=3) {
      if (!Number.isFinite(positions[i]) || !Number.isFinite(positions[i+1]) || !Number.isFinite(positions[i+2])) invalid();
      positions[i+1]=-positions[i+1];positions[i+2]=-positions[i+2];
    }
    const faces=new Uint32Array(this.meshArray(topology,16));
    let corners=0;
    for (let i=0;i<faces.length;i+=4) {
      const fourth=faces[i+3];
      if (faces[i]>=count || faces[i+1]>=count || faces[i+2]>=count || (fourth!==0xffffffff && fourth>=count)) invalid();
      corners+=fourth===0xffffffff || fourth===faces[i+2]?3:6;
    }
    this.reserve(corners*4);
    const indices=new Uint32Array(corners);
    let cursor=0;
    for (let i=0;i<faces.length;i+=4) {
      const a=faces[i],b=faces[i+1],c=faces[i+2],d=faces[i+3];
      indices[cursor++]=a;indices[cursor++]=b;indices[cursor++]=c;
      if (d!==0xffffffff && d!==c) {indices[cursor++]=a;indices[cursor++]=c;indices[cursor++]=d;}
    }
    return {name,positions,indices};
  }
  tool(tool) {
    const at=tool.at,limit=tool.end-4;
    if (tool.type!==1004 || at+29>limit || text.decode(this.bytes.subarray(at+10,at+16))!=='ZTool\0' ||
        text.decode(this.bytes.subarray(at+20,at+28))!=='DxfPoly\0') unsupported();
    const children=this.children(tool);
    const label=children.next().value,settings=children.next().value,main=children.next().value;
    if (label?.type!==12 || settings?.type!==10 || main?.type!==13) unsupported();
    const mainShape=this.shape(main);
    const active=this.u32(main.at+22),total=this.u32(main.at+26),end=main.end-4,parts=[];
    if (!total || total>2048 || active>=total) unsupported();
    let cursor=mainShape.topology.end+4;
    for (let i=0;i<total;i++) {
      if (cursor+4>end || this.u32(cursor)!==11) unsupported();
      cursor+=4;
      let node=main;
      if (i!==active) {
        const file=this.record(cursor,end), prefs=this.record(file.end,end);
        if (file.type!==12 || prefs.type!==10) unsupported();
        node=this.record(prefs.end,end);cursor=node.end;
      }
      if (cursor+9>end) invalid();
      const status=this.u32(cursor),nameStart=cursor+8,stop=this.bytes.indexOf(0,nameStart);
      if (stop<nameStart || stop>=end || stop-nameStart>2048) invalid();
      const name=text.decode(this.bytes.subarray(nameStart,stop)) || 'SubTool '+(i+1);
      // Every row stores a second C string for its folder name, including empty names.
      const folderEnd=this.bytes.indexOf(0,stop+1);
      if (folderEnd<0 || folderEnd>=end || folderEnd-stop>2048) invalid();
      cursor=folderEnd+1+(i===total-1?12:13);
      if (cursor>end) invalid();
      if (i===active || status&1) parts.push(this.part(i===active?mainShape:this.shape(node),name));
    }
    if (cursor!==end) unsupported();
    return {parts,subToolCount:total};
  }
}

export function decodeZtlMesh(buffer) {
  const reader=new MeshReader(buffer), {bytes}=reader;
  if (bytes.length<106 || text.decode(bytes.subarray(0,11))!=='ZBrush File' || reader.u32(76)!==0x5a544c) unsupported();
  let tool;
  for (let at=92;at<bytes.length;) {
    const item=reader.record(at,bytes.length);
    if (item.type===1004) {if (tool) unsupported();tool=item;}
    at=item.end;
  }
  if (!tool) unsupported();
  return reader.tool(tool);
}

export function decodeZtlTool(buffer,{start,end}) {
  const reader=new MeshReader(buffer);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start<0 || end>reader.bytes.length) invalid();
  const tool=reader.record(start,end);
  if (tool.end!==end) invalid();
  return reader.tool(tool);
}
