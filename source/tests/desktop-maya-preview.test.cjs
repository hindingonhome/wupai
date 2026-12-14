const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {ascii,binary}=require('../desktop/maya-data.cjs');
const {findMaya,convertMaya}=require('../desktop/maya-preview.cjs');

test('native history filter keeps modeling commands and excludes external code and references',()=>{
 const original='requires somePlugin "1"; createNode script -n "unwanted";setAttr ".b" -type "string" "unwanted";file -r "unwanted.ma";createNode polyBevel3 -n "rounded";setAttr ".f" .2;createNode mesh -n "shape";connectAttr "rounded.out" "shape.i";';
 const data=ascii(Buffer.from(original)).toString();
 assert.doesNotMatch(data,/unwanted|somePlugin/);assert.match(data,/rounded.out/);assert.match(data,/setAttr ".f" .2/);
 assert.throws(()=>ascii(Buffer.from('createNode mesh -n "shape";connectAttr "thirdParty.out" "shape.i";')),/未支持/);
 assert.throws(()=>binary(Buffer.from([0,1,2])),/结构/);
});

test('available Maya bakes authored MA and MB bevel nodes with original scale, transforms and base color',async t=>{
 if(!await findMaya()){t.skip('Requires local Maya');return;}
 const {readMayaModel}=await import('../maya-model.mjs'),{Box3,Vector3}=await import('three');
 for(const ext of ['ma','mb']){
  const source=await fs.readFile(path.join(__dirname,'fixtures','maya-bevel.'+ext)),copy=Buffer.from(source);
  const result=await convertMaya(ext,source);
  assert.deepEqual(source,copy);
  assert.doesNotMatch(result.toString(),/createNode script|requires stereoCamera/);
  const scene=await readMayaModel(new File([result],'baked.ma'));scene.updateMatrixWorld(true);
  const mesh=scene.getObjectByName('pCubeShape1'),box=new Box3().setFromObject(mesh);
  assert.equal(mesh.geometry.attributes.position.count/3,140);
  for(const [actual,expected] of [[box.getSize(new Vector3()).toArray(),[.03,.02,.01]],[box.getCenter(new Vector3()).toArray(),[.04,.05,.06]],[mesh.material.color.toArray(),[.16,.32,.64]]]){
   actual.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-6));
  }
 }
});
