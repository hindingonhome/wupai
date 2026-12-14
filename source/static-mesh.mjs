import * as THREE from 'three';

const clayColor = new THREE.Color('#a4abb5');
const defaultMaterialName = /^(?:default(?:\s*material)?|material[_ .]?default|no name)?$/i;

function surfaceMaterial(source, hasVertexColor, instanceColor) {
  const map = source?.map || null;
  const color = source?.color?.clone() || new THREE.Color(0xffffff);
  if (instanceColor) color.multiply(instanceColor);
  // An unassigned white material would disappear on the light library background.
  if (!map && !hasVertexColor && !instanceColor && color.getHex() === 0xffffff &&
      defaultMaterialName.test(source?.name || '') && !source?.userData.authoredBaseColor) color.copy(clayColor);
  return new THREE.MeshStandardMaterial({
    name: source?.name || '',
    color, map, vertexColors: hasVertexColor,
    roughness: .73, metalness: 0, side: THREE.DoubleSide,
    opacity: source?.opacity ?? 1, transparent: !!source?.transparent, alphaTest: source?.alphaTest || 0,
    flatShading: !!source?.flatShading,
  });
}

function staticGeometry(mesh) {
  const original = mesh.geometry;
  const geometry = new THREE.BufferGeometry();
  const positions = original.getAttribute('position');
  const posed = mesh.isSkinnedMesh || mesh.morphTargetInfluences?.some(weight => weight !== 0);
  const localPosition = new THREE.Vector3();
  const center = new THREE.Vector3();
  const box = new THREE.Box3();
  function readPosition(index) {
    return posed ? mesh.getVertexPosition(index, localPosition) : localPosition.fromBufferAttribute(positions, index);
  }
  for (let i = 0; i < positions.count; i++) box.expandByPoint(readPosition(i));
  box.getCenter(center);
  const centered = new THREE.BufferAttribute(new Float32Array(positions.count * 3), 3);
  for (let i = 0; i < positions.count; i++) {
    const p = readPosition(i).sub(center);
    centered.setXYZ(i, p.x, p.y, p.z);
  }
  geometry.setAttribute('position', centered);
  for (const [name, attribute] of Object.entries(original.attributes)) {
    if (/^(color|uv\d*)$/.test(name) || (name === 'normal' && !posed)) geometry.setAttribute(name, attribute);
  }
  geometry.setIndex(original.index);
  for (const group of original.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
  geometry.setDrawRange(original.drawRange.start, original.drawRange.count);
  if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
  return {geometry, center};
}

function placePart(part, transform, center) {
  part.matrix.copy(transform).multiply(new THREE.Matrix4().makeTranslation(center.x, center.y, center.z));
  if (part.matrix.determinant() === 0) {
    // A zero scale on one axis can still describe a visible planar part.
    part.position.setFromMatrixPosition(part.matrix);
    part.geometry = part.geometry.clone().applyMatrix4(part.matrix.clone().setPosition(0, 0, 0));
    part.geometry.computeVertexNormals();
    part.updateMatrix();
    return;
  }
  part.matrix.decompose(part.position, part.quaternion, part.scale);
  const trs = new THREE.Matrix4().compose(part.position, part.quaternion, part.scale);
  // A rotated child of a nonuniformly scaled parent can have shear. glTF nodes only
  // support translation, rotation and scale. Retain the residual in the vertices.
  if (trs.elements.some((v,i) => Math.abs(v-part.matrix.elements[i]) > 1e-8*Math.max(1,Math.abs(v)))) {
    const residual = trs.clone().invert().multiply(part.matrix);
    part.geometry = part.geometry.clone().applyMatrix4(residual);
  }
  part.updateMatrix();
}

export function prepareStaticModel(source) {
  source.updateMatrixWorld(true);
  const result = new THREE.Group();
  result.name = source.name;
  const geometryCache = new Map();
  const materialCache = new Map();
  function materialFor(material, hasColors, tint) {
    if (tint) return surfaceMaterial(material, hasColors, tint);
    if (!materialCache.has(material)) materialCache.set(material, new Map());
    const variants = materialCache.get(material);
    if (!variants.has(hasColors)) variants.set(hasColors, surfaceMaterial(material, hasColors));
    return variants.get(hasColors);
  }
  source.traverseVisible(node => {
    if (!node.isMesh || !(node.geometry?.attributes.position?.count >= 3)) return;
    // Each skinned or morphed mesh can display a different pose of the same geometry.
    const reusable = !node.isSkinnedMesh && !node.morphTargetInfluences?.some(weight => weight !== 0);
    let piece = reusable && geometryCache.get(node.geometry);
    if (!piece && !node.morphTexture) {
      piece = staticGeometry(node);
      if (reusable) geometryCache.set(node.geometry, piece);
    }
    const hasColors = node.geometry.hasAttribute('color');
    const instances = node.isInstancedMesh ? node.count : 1;
    const instanceMatrix = new THREE.Matrix4();
    const morphMesh = node.morphTexture && new THREE.Mesh(node.geometry);
    for (let i = 0; i < instances; i++) {
      let tint;
      const transform = node.matrixWorld.clone();
      if (node.isInstancedMesh) {
        node.getMatrixAt(i, instanceMatrix);
        transform.multiply(instanceMatrix);
        if (node.instanceColor) { tint = new THREE.Color(); node.getColorAt(i, tint); }
        if (morphMesh) { node.getMorphAt(i, morphMesh); piece = staticGeometry(morphMesh); }
      }
      const material = Array.isArray(node.material) ? node.material.map(m => materialFor(m, hasColors, tint)) : materialFor(node.material, hasColors, tint);
      const part = new THREE.Mesh(piece.geometry, material);
      part.name = node.name;
      placePart(part, transform, piece.center);
      result.add(part);
    }
  });
  const box = new THREE.Box3().setFromObject(result, true);
  const size = box.getSize(new THREE.Vector3());
  if (box.isEmpty() || ![size.x, size.y, size.z].every(Number.isFinite) || Math.max(size.x, size.y, size.z) <= 0) {
    throw Error('模型没有可显示的几何体。');
  }
  const center = box.getCenter(new THREE.Vector3());
  for (const part of result.children) part.position.sub(center);
  result.updateMatrixWorld(true);
  if (source.userData.unresolvedMeshCount) {
    Object.defineProperty(result.userData,'unresolvedMeshCount',{value: source.userData.unresolvedMeshCount});
  }
  if (source.userData.missingResources?.length) {
    Object.defineProperty(result.userData, 'missingResources', {value: source.userData.missingResources});
  }
  result.measurementBounds=new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(),size);
  return result;
}
