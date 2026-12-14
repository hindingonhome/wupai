import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {prepareStaticModel} from '../static-mesh.mjs';
import {normalizeArtifact,meshCameraFrame} from '../models.mjs';

function bounds(object) {
  return new THREE.Box3().setFromObject(object, true);
}
function near(actual, expected) {
  assert.ok(actual.distanceTo(expected) < 1e-5, `${actual.toArray()} != ${expected.toArray()}`);
}

test('offset components share an origin, keep their scale, color and relative spacing', () => {
  const source = new THREE.Group();
  source.position.set(2700, 4210, -850);
  source.scale.set(2, 3, 4);
  source.rotation.y = .6;
  source.userData.missingResources = ['flower.png'];
  const group = new THREE.Group();
  group.rotation.z = .8;
  source.add(group);
  const original = new THREE.Mesh(new THREE.BoxGeometry(7, 11, 2).translate(100, 43, 52),
    new THREE.MeshPhysicalMaterial({color: '#f4732b', map: new THREE.Texture(), normalMap: new THREE.Texture(), metalness: 1}));
  original.name = 'piece';
  original.position.set(6, 9, 2);
  original.userData.privateInfo = 'draft';
  const second = original.clone();
  second.name = 'second';
  second.position.z += 20;
  group.add(original, second, new THREE.PerspectiveCamera(), new THREE.DirectionalLight());
  const before = bounds(source);
  const spacing = bounds(second).getCenter(new THREE.Vector3()).sub(bounds(original).getCenter(new THREE.Vector3()));
  const result = prepareStaticModel(source);
  assert.equal(result.children.length, 2);
  assert.ok(result.children.every(child => child.isMesh && !child.userData.privateInfo));
  const displayed = result.children[0];
  assert.equal(displayed.material.map, original.material.map);
  assert.equal(displayed.material.color.getHex(), original.material.color.getHex());
  assert.equal(displayed.material.normalMap, null);
  assert.equal(displayed.material.metalness, 0);
  assert.deepEqual(result.userData.missingResources, ['flower.png']);
  near(bounds(result).getCenter(new THREE.Vector3()), new THREE.Vector3());
  near(bounds(result).getSize(new THREE.Vector3()), before.getSize(new THREE.Vector3()));
  near(bounds(result.children[1]).getCenter(new THREE.Vector3()).sub(bounds(displayed).getCenter(new THREE.Vector3())), spacing);
  const wrapper = normalizeArtifact(result);
  near(bounds(wrapper).getCenter(new THREE.Vector3()), new THREE.Vector3());
  const size = bounds(wrapper).getSize(new THREE.Vector3());
  assert.ok(Math.abs(Math.max(size.x, size.y, size.z) - 1.8) < 1e-5);
});

test('vertex colors, instance placement and an active morph survive as static triangles', () => {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0,0,0, 2,0,0, 0,2,0], 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute([1,0,0, 0,1,0, 0,0,1], 3));
  const neutral = new THREE.MeshStandardMaterial();
  const inst = new THREE.InstancedMesh(geo.clone(), neutral, 2);
  inst.setMatrixAt(1, new THREE.Matrix4().makeTranslation(20, 0, 0));
  const morph = new THREE.Mesh(geo, neutral);
  geo.morphAttributes.position = [new THREE.Float32BufferAttribute([0,0,0, 2,0,0, 0,4,0],3)];
  morph.updateMorphTargets();
  morph.morphTargetInfluences[0] = .5;
  const result = prepareStaticModel(new THREE.Group().add(inst, morph));
  assert.equal(result.children.length, 3);
  near(bounds(result).getSize(new THREE.Vector3()), new THREE.Vector3(22,3,0));
  for (const child of result.children) {
    assert.equal(child.material.vertexColors, true);
    assert.equal(child.material.color.getHex(), 0xffffff);
    assert.ok(child.geometry.attributes.normal);
    assert.deepEqual(child.geometry.morphAttributes, {});
  }
  const noColor = prepareStaticModel(new THREE.Mesh(new THREE.BoxGeometry(), neutral)).children[0];
  assert.ok(noColor.material.color.getHex() < 0xcccccc);
});

test('wide and portrait views fit the mesh silhouette into the available stage', () => {
  const shape = new THREE.Mesh(new THREE.BoxGeometry(9, .15, 2));
  shape.rotation.z = .52;
  const root = normalizeArtifact(shape);
  const direction = new THREE.Vector3(.8,.56,1.65).normalize();
  for (const aspect of [1.95, .65]) {
    const {target,distance} = meshCameraFrame(root, direction, aspect, 38);
    const camera = new THREE.PerspectiveCamera(38, aspect, .05, 60);
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    const screen = new THREE.Box3();
    const vertex = new THREE.Vector3();
    const positions = shape.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      screen.expandByPoint(vertex.fromBufferAttribute(positions,i).applyMatrix4(shape.matrixWorld).project(camera));
    }
    assert.ok(screen.min.x >= -.821 && screen.max.x <= .821);
    assert.ok(screen.min.y >= -.741 && screen.max.y <= .741);
    const size = screen.getSize(new THREE.Vector3());
    assert.ok(size.x > 1.62 || size.y > 1.46);
  }
});
