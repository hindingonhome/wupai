import {Vector3} from 'three';

export const metresPerUnit = {mm:0.001, cm:0.01, m:1, in:0.0254};
const metricFormats = new Set(['glb','gltf','fbx','3mf','3dm','dae','usd','usda','usdc','usdz','ma','mb','step','stp','iges','igs']);

// The display wrapper, manual rotation and camera never participate in these numbers.
export function measurementSpace(extension, raw) {
  const format = raw.measurementExtension || extension;
  // The GLB exporter stores the static root as the scene's single child.
  const saved=raw.userData.wupaiMeasurement ?? (raw.children.length===1 ? raw.children[0].userData.wupaiMeasurement : null);
  if(['glb','gltf'].includes(format) && saved?.version===1 && ['m','raw','raw-mm'].includes(saved.unit)){
    return {metric:saved.unit==='m',nativeScale:saved.unit==='raw-mm'?1000:1,axes:saved.up==='Z'?['x','z','y']:['x','y','z']};
  }
  const convertedZUp = raw.userData.wupaiSourceUp==='Z' || ['stl','3mf','3dm','step','stp','iges','igs','brep'].includes(format) ||
    (['ma','mb','dae','usd','usda','usdc','usdz'].includes(format) && Math.abs(raw.rotation.x + Math.PI/2) < 1e-5);
  return {
    metric:metricFormats.has(format) && !raw.userData.unitNote,
    nativeScale:format === 'brep' ? 1000 : 1,
    // For inputs rotated from Z-up to Y-up, source Y points along negative viewer Z.
    axes:convertedZUp ? ['x','z','y'] : ['x','y','z']
  };
}
export function measurementTag(space) {
  return {version:1,up:space.axes[1]==='z'?'Z':'Y',unit:space.metric?'m':space.nativeScale===1000?'raw-mm':'raw'};
}
export function lengthValue(length, space, assignedUnit, displayUnit) {
  if (space.metric) return length / metresPerUnit[displayUnit];
  const nativeLength = length * space.nativeScale;
  return assignedUnit ? nativeLength * metresPerUnit[assignedUnit] / metresPerUnit[displayUnit] : nativeLength;
}
const lengthFormatter=new Intl.NumberFormat(undefined,{maximumSignificantDigits:6,useGrouping:false});
export function formatLength(length) {
  if (length===0) return '0';
  if (Math.abs(length)<0.0001) return length.toExponential(2);
  return lengthFormatter.format(length);
}
export function boxCorners(bounds) {
  return Array.from({length:8},(_,i)=>new Vector3(
    (i&1?bounds.max:bounds.min).x,(i&2?bounds.max:bounds.min).y,(i&4?bounds.max:bounds.min).z
  ));
}
