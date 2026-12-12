import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { legacyDescriptor, recoverLegacyModel } from '../legacy-work.mjs';

test('home starts in the personal library, with new parametric parts available', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="library-home"/);
  assert.match(html, /id="new-part-toggle"[^>]*>新建/);
  assert.doesNotMatch(html, /导入水果|>水果派</);
});
test('older work models retain their original pose but foreign IDs and mismatched files are rejected', async () => {
  assert.equal(legacyDescriptor('mango').pose[1], Math.PI);
  assert.equal(legacyDescriptor('not-a-model'), undefined);
  await assert.rejects(recoverLegacyModel('apple', new File(['glTF'], 'apple.glb')), /不匹配/);
  await assert.rejects(recoverLegacyModel('apple', new File(['<html></html>'], 'Wupai.html')), /未找到/);
});
