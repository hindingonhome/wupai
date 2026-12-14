// OBJLoader expands polygon corners and emits face normals for an OBJ without vn.
// Smooth only coincident corners of the same SubTool, never positions across parts.
export function smoothZBrushNormals(root, source) {
  const authored = new Set();
  let part = '';
  for (const match of source.matchAll(/^(o|vn|s)[ \t]+([^\r\n]+)/gm)) {
    if (match[1] === 'o') part = match[2].trim();
    else authored.add(part);
  }
  const creaseCosine = Math.cos(Math.PI / 4);
  for (const mesh of root.children) {
    if (!mesh.isMesh || authored.has(mesh.name)) continue;
    const {position, normal} = mesh.geometry.attributes;
    if (!normal || !position) continue;
    const corners = new Map();
    for (let i = 0; i < position.count; i++) {
      const key = position.getX(i) + ',' + position.getY(i) + ',' + position.getZ(i);
      const shared = corners.get(key);
      if (shared) shared.push(i);
      else corners.set(key, [i]);
    }
    const result = normal.clone();
    for (const shared of corners.values()) {
      // Avoid quadratic work on degenerate exports with thousands of overlapping faces.
      if (shared.length < 2 || shared.length > 256) continue;
      for (const index of shared) {
        const x = normal.getX(index), y = normal.getY(index), z = normal.getZ(index);
        let sx = 0, sy = 0, sz = 0, curved = false;
        for (const neighbor of shared) {
          const nx = normal.getX(neighbor), ny = normal.getY(neighbor), nz = normal.getZ(neighbor);
          const dot = x * nx + y * ny + z * nz;
          if (dot <= creaseCosine) continue;
          sx += nx; sy += ny; sz += nz;
          if (dot < 0.999999) curved = true;
        }
        if (curved) {
          const length = Math.hypot(sx, sy, sz);
          result.setXYZ(index, sx / length, sy / length, sz / length);
        }
      }
    }
    mesh.geometry.setAttribute('normal', result);
  }
}
