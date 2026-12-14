import * as THREE from 'three';

// Fit actual projected vertices. A diagonal view of the world-aligned bounding box
// can be much larger than the silhouette (a handle, spout or thin plate).
export function meshCameraFrame(root, direction, aspect, fov) {
  root.updateWorldMatrix(true, true);
  const right = new THREE.Vector3(direction.z, 0, -direction.x).normalize();
  const up = new THREE.Vector3().crossVectors(direction, right);
  const tangent = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const horizontal = 1 / (.82 * tangent * aspect);
  const vertical = 1 / (.74 * tangent);
  const point = new THREE.Vector3();
  let left = -Infinity, rightEdge = -Infinity, top = -Infinity, bottom = -Infinity, front = -Infinity;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  root.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const positions = mesh.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
      const depth = point.dot(direction), x = point.dot(right) * horizontal, y = point.dot(up) * vertical;
      left = Math.max(left, depth - x); rightEdge = Math.max(rightEdge, depth + x);
      bottom = Math.max(bottom, depth - y); top = Math.max(top, depth + y);
      front = Math.max(front, depth);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  });
  // Center the silhouette between each pair of frustum planes. Only the camera
  // target moves; the model and its turntable retain the common world origin.
  const distance = Math.max(.75, front + .08, (left + rightEdge) / 2, (top + bottom) / 2);
  // On a very wide or tall viewport one pair of planes has room to spare.
  // Center that dimension on the shape within the interval that still fits it.
  const x = THREE.MathUtils.clamp((minX + maxX) / 2, rightEdge - distance, distance - left);
  const y = THREE.MathUtils.clamp((minY + maxY) / 2, top - distance, distance - bottom);
  const target = right.multiplyScalar(x / horizontal).addScaledVector(up, y / vertical);
  return {target, distance};
}

// Fit only the display wrapper. The centered asset retains its source dimensions for delivery.
export function normalizeArtifact(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root, true);
  const size = box.getSize(new THREE.Vector3());
  const maxExtent = Math.max(size.x, size.y, size.z);
  if (box.isEmpty() || !Number.isFinite(maxExtent) || maxExtent <= 0) throw Error('模型没有可显示的几何体。');
  const wrapper = new THREE.Group();
  const fit = new THREE.Group();
  const scale = 1.8 / maxExtent;
  fit.scale.setScalar(scale);
  fit.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-scale);
  fit.add(root);
  wrapper.add(fit);
  wrapper.userData.height = size.y * scale;
  wrapper.updateMatrixWorld(true);
  return wrapper;
}
