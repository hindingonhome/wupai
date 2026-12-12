import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,unzipSync} from '../vendor/package/examples/jsm/libs/fflate.module.js';

test('small model archives may have individual ZIP64 sizes and a regular central-directory offset',()=>{
  const name='3D/sample.model', xml=new TextEncoder().encode('<model/>');
  const ordinary=Buffer.from(zipSync({[name]:xml},{level:0}));
  const end=ordinary.length-22, central=ordinary.readUInt32LE(end+16);
  const nameEnd=central+46+ordinary.readUInt16LE(central+28);
  const extra=Buffer.alloc(20);
  extra.writeUInt16LE(1);extra.writeUInt16LE(16,2);
  extra.writeBigUInt64LE(BigInt(xml.length),4);
  extra.writeBigUInt64LE(BigInt(xml.length),12);
  ordinary.writeUInt32LE(0xffffffff,central+20);
  ordinary.writeUInt32LE(0xffffffff,central+24);
  ordinary.writeUInt16LE(extra.length,central+30);
  ordinary.writeUInt32LE(ordinary.readUInt32LE(end+12)+extra.length,end+12);
  const packed=Buffer.concat([ordinary.subarray(0,nameEnd),extra,ordinary.subarray(nameEnd)]);
  const entries=unzipSync(packed,{filter:entry=>{
    assert.equal(entry.originalSize,xml.length);
    return true;
  }});
  assert.equal(new TextDecoder().decode(entries[name]),'<model/>');
});
