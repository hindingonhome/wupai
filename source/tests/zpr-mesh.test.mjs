import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeZprMesh,readZprMesh} from '../zpr-mesh.mjs';
import {ztlFixture} from './fixtures/ztl-fixture.mjs';

const byte=n=>Buffer.from([n]);
function word(n){const b=Buffer.alloc(4);b.writeUInt32LE(n);return b;}
function record(type,...pieces) {
  const payload=Buffer.concat(pieces),head=Buffer.alloc(10);
  head.writeUInt32LE(0x18003);head.writeUInt16LE(type,4);head.writeUInt32LE(14+payload.length,6);
  return Buffer.concat([head,payload,word(0x8803)]);
}

function project({firstState=1,secondState=2,scene='Study',catalogName='Study'}={}) {
  const head=Buffer.alloc(92);head.write('ZBrush File');head.write('RPZ',76);head.writeUInt32LE(1009,80);head.write('20260001',84);
  // The first tool is deliberately unreadable. Only the second is active.
  const other=record(1004,Buffer.alloc(32768)),tool=ztlFixture().subarray(92);
  const catalog=record(2,word(2),word(37),Buffer.from('Other\0'),word(48),Buffer.from(catalogName+'\0'));
  const shelf=record(1,byte(firstState),other,byte(secondState),tool,byte(0),catalog);
  const selection=record(1,byte(1),record(1,Buffer.alloc(52)),word(48),Buffer.from(scene+'\0'));
  const prelude=Buffer.concat([head,record(12,Buffer.from('Image\0')),record(1),record(10,Buffer.alloc(4096))]);
  const table=Buffer.alloc(116),shelfStart=prelude.length+10+table.length;
  table.writeUInt32LE(14);
  table.writeBigUInt64LE(BigInt(shelfStart),4+5*8);
  table.writeBigUInt64LE(BigInt(shelfStart+shelf.length),4+4*8);
  const bytes=Buffer.concat([prelude,record(14,table,shelf,selection)]);
  return {bytes,prelude,otherStart:shelfStart+11,otherEnd:shelfStart+11+other.length};
}

test('ZPR reads the selected ZTool and skips unrelated tool payloads and the cover',async()=>{
  const {bytes,otherStart,otherEnd}=project();
  const reads=[],file={size:bytes.length,slice(a,b){reads.push([a,b]);return new Blob([bytes.subarray(a,b)]);}};
  const result=await readZprMesh(file);
  assert.deepEqual(result.parts.map(p=>p.name),['Triangle']);
  assert.deepEqual([...result.parts[0].indices],[0,1,2]);
  assert.deepEqual(await decodeZprMesh(bytes),result);
  assert.ok(reads.every(([a,b])=>b<=otherStart+10 || a>=otherEnd-4));
  assert.ok(reads.reduce((n,[a,b])=>n+b-a,0)<bytes.length/2);
});

test('ZPR rejects conflicting selection, mismatched slot names, truncation and corrupt absolute addresses',async()=>{
  for(const options of [{firstState:2},{secondState:1},{scene:'Other'},{catalogName:'Wrong'},{scene:'Wrong',catalogName:'Wrong'}]) {
    await assert.rejects(decodeZprMesh(project(options).bytes));
  }
  const {bytes,prelude}=project();
  await assert.rejects(decodeZprMesh(bytes.subarray(0,bytes.length-7)));
  bytes.writeBigUInt64LE(0xffffffffffffffffn,prelude.length+10+4+5*8);
  await assert.rejects(decodeZprMesh(bytes));
});
