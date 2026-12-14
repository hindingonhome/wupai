import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync, strToU8} from '../vendor/package/examples/jsm/libs/fflate.module.js';
import {readExtraModel} from '../extra-model-readers.mjs';

const faces = [
  'v 0 0 0', 'v 0 1 0', 'v 1 0 0',
  'usemtl first', 'f 1 2 3', 'usemtl second', 'f 3 2 1'
].join('\n');

for (const declaration of [
  'mtllib a.mtl\nmtllib sub/paint colors.mtl',
  'mtllib a.mtl "sub/paint colors.mtl"',
  'mtllib a.mtl sub/paint colors.mtl'
]) {
  test('all OBJ materials resolve from ' + declaration.replaceAll('\n', ' / '), async () => {
    const entries = {
      'models/object.obj': strToU8(declaration + '\n' + faces),
      'models/a.mtl': strToU8('newmtl first\nKd 1 0 0'),
      'models/sub/paint colors.mtl': strToU8('newmtl second\nKd 0 1 0'),
      'a.mtl': strToU8('newmtl first\nKd 0 0 1')
    };
    const file = new File([zipSync(entries)], 'model.zip');
    const scene = await readExtraModel(file);
    assert.deepEqual(scene.children[0].material.map(m => m.color.getHexString()), ['ff0000', '00ff00']);
  });
}
