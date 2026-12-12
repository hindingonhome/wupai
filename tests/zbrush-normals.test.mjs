import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from '../vendor/package/examples/jsm/libs/fflate.module.js';
import {readExtraModel} from '../extra-model-readers.mjs';

const obj = [
  'o curve','v 0 0 0','v 1 0 0','v 0 1 0','v 0 -1 0.5',
  'f 1 2 3','f 2 1 4',
  'o right_angle','v 0 -1 0','v 0 0 1','f 1 2 3','f 2 1 6',
  'o authored','vn 1 0 0','f 1//1 2//1 3//1',
].join('\n');

test('only converted ZBrush curves gain shared normals, with hard edges and authored normals preserved', async () => {
  const archive = zipSync({'scene.obj':strToU8(obj)});
  const plain = await readExtraModel(new File([archive],'plain.zip'));
  const sculpt = await readExtraModel(new File([archive],'sculpt.zip',{type:'application/vnd.wupai.zbrush-preview+zip'}));
  const [curve,corner,authored] = sculpt.children;
  assert.deepEqual(curve.geometry.attributes.position.array,plain.children[0].geometry.attributes.position.array);
  const n = curve.geometry.attributes.normal;
  assert.ok(n.getY(0) > 0.1 && n.getY(0) < 0.4);
  assert.ok(Math.abs(n.getY(0) - n.getY(4)) < 1e-6);
  assert.deepEqual(corner.geometry.attributes.normal.array,plain.children[1].geometry.attributes.normal.array);
  assert.deepEqual(authored.geometry.attributes.normal.array,plain.children[2].geometry.attributes.normal.array);
  assert.equal(plain.children[0].geometry.attributes.normal.getY(0),0);
});
