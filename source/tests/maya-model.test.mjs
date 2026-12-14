import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {Box3,Vector3} from 'three';
import {readMayaModel} from '../maya-model.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
test('Maya 2020 exports of a static mesh decode identically from MA and MB',async()=>{
 // Same Maya-generated scene: ModelRoot.translate=(5,6,7)cm, child rotation
 // (10,20,30) degrees, 8x6 polygon sphere, Lambert color (0.12,0.70,0.23).
 const meshes=[];
 for(const ext of ['ma','mb']){
  const name='static-sphere.'+ext;
  const bytes=await readFile(new URL('fixtures/'+name,import.meta.url));
  const scene=await readMayaModel(new File([bytes],name));
  const mesh=scene.getObjectByName('RoundShape');
  assert.ok(mesh?.isMesh);assert.equal(mesh.parent.parent.name,'ModelRoot');
  assert.equal(mesh.geometry.attributes.position.count,240);
  assert.equal(mesh.geometry.attributes.uv.count,240);
  mesh.material.color.toArray().forEach((n,i)=>near(n,[.12,.70,.23][i]));
  const box=new Box3().setFromObject(scene),center=box.getCenter(new Vector3());
  center.toArray().forEach((n,i)=>near(n,[.05,.06,.07][i]));
  meshes.push(mesh);
 }
 // Rounded ASCII positions may triangulate a planar quad along its other diagonal.
 function corners(mesh){
  const {position,normal,uv}=mesh.geometry.attributes,values=new Set();
  for(let i=0;i<position.count;i++){
   const vertex=[position.getX(i),position.getY(i),position.getZ(i),normal.getX(i),normal.getY(i),normal.getZ(i),uv.getX(i),uv.getY(i)];
   values.add(vertex.map(x=>Math.round(x*10000)).join(','));
  }
  return [...values].sort();
 }
 assert.deepEqual(corners(meshes[0]),corners(meshes[1]));
 meshes[0].matrixWorld.elements.forEach((n,i)=>near(n,meshes[1].matrixWorld.elements[i]));
});
test('unknown procedural geometry is retained as an archive candidate',async()=>{
 const scene='createNode transform -n "Cube";createNode mesh -n "Shape" -p "Cube";createNode customMesher -n "Construction";connectAttr "Construction.out" "Shape.inMesh";';
 await assert.rejects(readMayaModel(new File([scene],'history.ma')),/静态多边形/);
});
test('truncated Maya binary fails before a partial scene is presented',async()=>{
 const bytes=await readFile(new URL('fixtures/static-sphere.mb',import.meta.url));
 await assert.rejects(readMayaModel(new File([bytes.subarray(0,1090)],'incomplete.mb')),/不完整/);
});


test('Maya ASCII and binary primitive history, per-face materials and texture links survive import',async()=>{
 for(const ext of ['ma','mb']){
  const file=async base=>new File([await readFile(new URL('fixtures/maya-'+base+'.'+ext,import.meta.url))],base+'.'+ext);
  const map={name:'albedo.png'}, refs=[];
  const scene=await readMayaModel(await file('shapes'),async path=>{refs.push(path);return map;});
  const cube=scene.getObjectByName('pCubeShape1');
  scene.updateMatrixWorld(true);near(new Box3().setFromObject(cube).getSize(new Vector3()).x,.03);
  assert.equal(cube.material.map,map);assert.deepEqual(refs,['color/albedo.png']);
  const shapes=[];scene.traverseVisible(o=>{if(o.isMesh)shapes.push(o.name)});
  assert.equal(shapes.length,6);
  const colored=(await readMayaModel(await file('faces'))).getObjectByName('pCubeShape1');
  assert.deepEqual(colored.geometry.groups.map(g=>[colored.material[g.materialIndex].color.getHex(),g.count]),[[0x00ff00,18],[0xff0000,18]]);
 }
});
test('an unsupported node alongside readable geometry reports an incomplete preview',async()=>{
 const scene='createNode transform -n "A";createNode mesh -n "Shape" -p "A";createNode polyPlane -n "plane";connectAttr "plane.out" "Shape.i";createNode mesh -n "unresolved" -p "A";createNode thirdPartyOp -n "operator";connectAttr "operator.out" "unresolved.i";';
 const root=await readMayaModel(new File([scene],'mixed.ma'));
 assert.ok(root.getObjectByName('Shape').isMesh);assert.equal(root.userData.unresolvedMeshCount,1);
});
test('Maya centimeters convert to meters and live cube component edits affect actual vertices',async()=>{
 const scene='currentUnit -l meter;createNode transform -n "parent";createNode mesh -n "Shape" -p "parent";setAttr ".pt[1]" -type "float3" 0 .02 0;createNode polyCube -n "cube";connectAttr "cube.out" "Shape.i";';
 const root=await readMayaModel(new File([scene],'tweaks.ma')),box=new Box3().setFromObject(root);
 near(box.min.y,-.005);near(box.max.y,.015);
});
