import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {basename,dirname,join} from 'node:path';
import {readMaxGeometry} from '../max-mesh-geometry.mjs';
import {readMaxMesh} from '../max-mesh.mjs';

const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
function floats(values){return Buffer.from(Float32Array.from(values).buffer);}
function words(values){return Buffer.from(Uint32Array.from(values).buffer);}
function polygon(indices,cuts=[],uvIndices=indices){
  const coordinates=[[0,0,0],[2,0,0],[2,1,0],[1,.5,0],[0,1,0]];
  const positions=Buffer.concat([words([5]),...coordinates.map(v=>Buffer.concat([words([0]),floats(v)]))]);
  const uv=Buffer.concat([words([5]),...coordinates.map(v=>floats([v[0]/2,v[1],0]))]);
  const face=Buffer.concat([words([1,indices.length,...indices]),Buffer.from([cuts.length?32:0,0]),words(cuts.flat())]);
  return new Map([[0x100,view(positions)],[0x11a,view(face)],[0x128,view(uv)],[0x12b,view(words([uvIndices.length,...uvIndices]))]]);
}

test('MAX polygon uses the authored concave cuts and matching UV corner IDs',()=>{
  const mesh=readMaxGeometry(polygon([0,1,2,3,4],[[0,3],[1,3]]));
  assert.equal(mesh.index.count,9);assert.deepEqual(mesh.boundingBox.max.toArray(),[2,1,0]);
  let area=0;const verts=mesh.attributes.position;
  for(let i=0;i<mesh.index.count;i+=3){
    const [a,b,c]=Array.from(mesh.index.array.slice(i,i+3));
    area+=((verts.getX(b)-verts.getX(a))*(verts.getY(c)-verts.getY(a))-(verts.getY(b)-verts.getY(a))*(verts.getX(c)-verts.getX(a)))/2;
  }
  assert.equal(area,1.5);assert.equal(mesh.attributes.uv.getY(4),0);
});
test('MAX rejects bad references, invalid UV cardinality and malformed records',()=>{
  for(const fields of [polygon([0,1,15]),polygon([0,1,2],[],[0,1]),polygon([0,1,2,3],[[2,4]])]){
    assert.throws(()=>readMaxGeometry(fields));
  }
});
test('MAX triangle mesh accepts raw topology and validates every vertex',()=>{
  const p=Buffer.concat([words([3]),floats([0,0,0,2,0,0,0,3,0])]),f=words([1,0,1,2,0,0]);
  const fields=new Map([[0x914,view(p)],[0x912,view(f)]]);
  assert.deepEqual(Array.from(readMaxGeometry(fields).index.array),[0,1,2]);
  p.writeFloatLE(Infinity,4);assert.throws(()=>readMaxGeometry(fields));
});
test('unknown MAX container fails without invoking another application',async()=>{
  await assert.rejects(readMaxMesh(new File([new Uint8Array(1024)],'test.max')));
});

test('licensed scan reads its geometry, UV, base image and transform in process',{skip:!process.env.WUPAI_REAL_MAX},async()=>{
  const source=process.env.WUPAI_REAL_MAX,file=new File([await readFile(source)],basename(source)),names=[];
  const result=await readMaxMesh(file,async name=>{
    assert.equal(name,basename(name));names.push(name);return readFile(join(dirname(source),name));
  });
  const b=Buffer.from(await result.arrayBuffer()),d=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
  assert.equal(d.meshes.length,1);assert.equal(d.accessors[d.meshes[0].primitives[0].indices].count,199982*3);
  assert.equal(d.accessors[d.meshes[0].primitives[0].attributes.TEXCOORD_0].count,175142);
  assert.deepEqual(names,['3d66Model-21936066-files-001.png']);assert.equal(d.images[0].mimeType,'image/png');
  assert.equal(d.nodes[0].extras.wupaiMeasurement.unit,'raw');
  assert.ok(d.nodes[1].matrix.every((n,i)=>Math.abs(n-(i%5===0?1:0))<1e-6));
});

// A complete CFB document built only from synthetic geometry. Both streams use the mini FAT.
function triangleMAX(){
  function chunk(id,parts,folder=false){
    const data=Buffer.concat(parts),head=Buffer.alloc(6);
    head.writeUInt16LE(id);head.writeUInt32LE(6+data.length+(folder?0x80000000:0),2);
    return Buffer.concat([head,data]);
  }
  const classes=['RootNode','Node','Editable Mesh','Position/Rotation/Scale','Position XYZ','Euler XYZ','ScaleXYZ','Bezier Float'];
  const folder=(id,...children)=>chunk(id,children,true);
  const leaf=(id,payload)=>chunk(id,[payload]);
  const directory=Buffer.concat(classes.map(s=>folder(0x2040,leaf(0x2042,Buffer.from(s,'utf16le')))));
  const scene=folder(0x2017,
    folder(0),folder(1,leaf(0x2034,words([3,2])),leaf(0x960,words([0,0])),leaf(0x962,Buffer.from('Triangle','utf16le'))),
    folder(2,folder(0x8fe,leaf(0x914,Buffer.concat([words([3]),floats([0,0,0,1,0,0,0,1,0])])),
      leaf(0x912,words([1,0,1,2,0,0])))),
    folder(3,leaf(0x2034,words([4,5,6]))),folder(4,leaf(0x2034,words([7,7,7]))),
    folder(5,leaf(0x2034,words([7,7,7]))),folder(6,leaf(0x2034,words([8,8,8]))),
    folder(7,folder(0x7127,leaf(0x2501,floats([0])))),folder(7,folder(0x7127,leaf(0x2501,floats([1])))));
  const end=0xfffffffe,free=0xffffffff,streams=[['ClassDirectory3',directory],['Scene',scene]];
  let minis=0;
  for(const stream of streams){stream.push(minis);minis+=Math.ceil(stream[1].length/64);}
  const rootSize=minis*64,nRoot=Math.ceil(rootSize/512),file=Buffer.alloc((4+nRoot)*512);
  file.set([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]);
  file.writeUInt16LE(0x3e,24);file.writeUInt16LE(3,26);file.writeUInt16LE(0xfffe,28);
  file.writeUInt16LE(9,30);file.writeUInt16LE(6,32);file.writeUInt32LE(1,44);
  file.writeUInt32LE(1,48);file.writeUInt32LE(4096,56);file.writeUInt32LE(2,60);
  file.writeUInt32LE(1,64);file.writeUInt32LE(end,68);file.fill(255,76,512);file.writeUInt32LE(0,76);
  file.fill(255,512,1024);file.writeUInt32LE(0xfffffffd,512);file.writeUInt32LE(end,516);file.writeUInt32LE(end,520);
  for(let i=0;i<nRoot;i++)file.writeUInt32LE(i+1<nRoot?4+i:end,524+i*4);
  function entry(index,name,type,sector,size){
    const base=1024+128*index,title=Buffer.from(name+'\0','utf16le');file.set(title,base);
    file.writeUInt16LE(title.length,base+64);file[base+66]=type;file[base+67]=1;
    for(const offset of [68,72,76])file.writeUInt32LE(free,base+offset);
    file.writeUInt32LE(sector,base+116);file.writeUInt32LE(size,base+120);
  }
  entry(0,'Root Entry',5,3,rootSize);file.writeUInt32LE(1,1024+76);
  file.fill(255,1536,2048);
  for(const [i,[name,data,first]] of streams.entries()){
    entry(i+1,name,2,first,data.length);
    if(i===0)file.writeUInt32LE(2,1024+128+72);
    file.set(data,2048+first*64);
    for(let j=0;j<Math.ceil(data.length/64);j++)file.writeUInt32LE((j+1)*64<data.length?first+j+1:end,1536+(first+j)*4);
  }
  return new File([file],'三角.max');
}
test('complete MAX document converts to a stand-alone GLB with source axes and triangle topology',async()=>{
  const glb=await readMaxMesh(triangleMAX()),b=Buffer.from(await glb.arrayBuffer());
  assert.equal(glb.name,'三角.glb');assert.equal(b.readUInt32LE(0),0x46546c67);
  assert.equal(b.readUInt32LE(8),b.length);
  const doc=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
  assert.equal(doc.nodes[1].name,'Triangle');assert.equal(doc.accessors[doc.meshes[0].primitives[0].indices].count,3);
  assert.equal(doc.nodes[0].extras.wupaiMeasurement.up,'Z');assert.equal(doc.buffers[0].uri,undefined);
});
