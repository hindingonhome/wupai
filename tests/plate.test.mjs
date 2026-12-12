import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyDescriptor,recoverLegacyModel} from '../legacy-work.mjs';
import {readFile} from 'node:fs/promises';

test('a saved work can reattach the removed scan using its original GLB', async()=>{
  assert.equal(legacyDescriptor('rodin-hand').id,'rodin-hand');
  const bytes=await readFile('assets/rodin-hand.glb');
  const file=await recoverLegacyModel('rodin-hand',new File([bytes],'rodin-hand.glb'));
  assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
});
