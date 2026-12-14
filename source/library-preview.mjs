import * as THREE from 'three';
import {catalogModel,silhouetteKey} from './smart-collections.mjs';
import {readModelFile} from './viewer.mjs';

export async function makeLibraryPreview(file, viewer, onCatalog) {
  const object = await readModelFile(file);
  try {
    const bounds = new THREE.Box3().setFromObject(object);
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) throw Error('模型没有可显示的几何体。');
    const catalog=onCatalog?catalogModel(object,bounds.getSize(new THREE.Vector3())):null;
    try {return await renderThumbnail(object,sphere,bounds,viewer,catalog);}
    catch { return null; }
    finally {if(catalog)onCatalog(catalog);} // A GPU failure should not lose a valid imported mesh.
  } finally { viewer.disposeRoot(object); }
}

function croppedCover(pixels, size, catalog) {
  const source = document.createElement('canvas');
  source.width = source.height = size;
  const ctx = source.getContext('2d');
  const image = ctx.createImageData(size, size);
  let left = size, right = -1, top = size, bottom = -1;
  for (let y = 0; y < size; y++) {
    const row = pixels.subarray((size-y-1)*size*4, (size-y)*size*4);
    image.data.set(row, y*size*4);
    for (let x = 0; x < size; x++) {
      if (row[x*4+3] < 12) continue;
      left = Math.min(left,x); right = Math.max(right,x);
      top = Math.min(top,y); bottom = Math.max(bottom,y);
    }
  }
  if (right < left) return null;
  ctx.putImageData(image, 0, 0);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const crop = canvas.getContext('2d'), width = right-left+1, height = bottom-top+1;
  if(catalog)catalog.shape=silhouetteKey(image.data,size,left,top,width,height,catalog.ratio);
  const scale = canvas.width * 0.90 / Math.max(width,height);
  crop.imageSmoothingQuality = 'high';
  crop.drawImage(source,left,top,width,height,(256-width*scale)/2,(256-height*scale)/2,width*scale,height*scale);
  return new Promise(resolve => canvas.toBlob(resolve,'image/webp',0.94));
}

function shadeRecesses(pixels,depth,size) {
  // Compare opposite samples so a flat, tilted surface keeps its original color.
  const distances=new Float32Array(size*size);
  for(let i=0;i<distances.length;i++)distances[i]=(depth[i*4]+depth[i*4+1]/256)/256;
  const pairs=[[3,0],[0,3],[3,3],[3,-3],[8,0],[0,8],[6,6],[6,-6]];
  for(let y=8;y<size-8;y++)for(let x=8;x<size-8;x++){
    const i=y*size+x;
    if(pixels[i*4+3]<220)continue;
    let shade=0;
    for(const [dx,dy] of pairs){
      const offset=dy*size+dx;
      if(pixels[(i+offset)*4+3]<220 || pixels[(i-offset)*4+3]<220)continue;
      const recess=distances[i]-(distances[i+offset]+distances[i-offset])/2;
      shade+=Math.min(1,Math.max(0,(recess-0.00035)*360));
    }
    const gain=1-shade*0.045;
    for(let channel=0;channel<3;channel++)pixels[i*4+channel]*=gain;
  }
}
function reliefScore(depth,size){
  // A medallion may have a completely flat back. Count depth changes across
  // its interior, excluding silhouette pixels, to choose the sculpted face.
  let detail=0,samples=0;
  const z=i=>depth[i*4]+depth[i*4+1]/256;
  for(let y=5;y<size-5;y+=3)for(let x=5;x<size-5;x+=3){
    const i=y*size+x, mid=z(i), left=z(i-4), right=z(i+4), top=z(i-4*size), bottom=z(i+4*size);
    if(!mid||!left||!right||!top||!bottom)continue;
    detail+=Math.min(1,Math.abs(2*mid-left-right)+Math.abs(2*mid-top-bottom));samples++;
  }
  return detail/Math.max(1,samples);
}
function renderThumbnail(object, sphere, bounds, viewer, catalog) {
  const renderer = viewer.renderer, scene = new THREE.Scene();
  scene.environment = viewer.scene.environment;
  scene.environmentIntensity = 0.18;
  scene.add(object, new THREE.HemisphereLight(0xf4f7ff,0x8d8174,0.68));
  const key = new THREE.DirectionalLight(0xfff6eb,1.9);
  key.position.set(-3,5,4);
  const fill = new THREE.DirectionalLight(0xdbe9ff,0.48);
  fill.position.set(4,1,-3);
  scene.add(key,fill);

  const radius = sphere.radius, margin = radius*1.04;
  const camera = new THREE.OrthographicCamera(-margin,margin,margin,-margin,radius*0.01,radius*7);
  const view=new THREE.Vector3(1,0.78,1.35);
  const dimensions=bounds.getSize(new THREE.Vector3());
  // Tilt toward the broad face of thin reliefs and flat scans.
  let thinAxis;
  for(const [axis,a,b] of [['x','y','z'],['y','x','z'],['z','x','y']]){
    if(dimensions[axis]<0.28*Math.min(dimensions[a],dimensions[b])){thinAxis=axis;view[axis]=2.55;}
  }
  camera.position.copy(sphere.center).addScaledVector(view.normalize(),radius*3);
  camera.lookAt(sphere.center);
  const size = 384;
  const target = new THREE.WebGLRenderTarget(size,size,{
    colorSpace:THREE.SRGBColorSpace, samples:Math.min(4,renderer.capabilities.maxSamples)
  });
  const previous = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  const pixels = new Uint8Array(size*size*4), depth=new Uint8Array(pixels.length);
  const depthTarget=new THREE.WebGLRenderTarget(size,size);
  const depthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide});
  function captureDepth(){
    scene.overrideMaterial=depthMaterial;
    renderer.setRenderTarget(depthTarget);renderer.clear();renderer.render(scene,camera);
    renderer.readRenderTargetPixels(depthTarget,0,0,size,size,depth);
    scene.overrideMaterial=null;
  }
  try {
    renderer.setClearColor(0,0);
    captureDepth();
    if(thinAxis){
      const first=reliefScore(depth,size), original=camera.position.clone();
      camera.position[thinAxis]=2*sphere.center[thinAxis]-original[thinAxis];
      camera.lookAt(sphere.center);captureDepth();
      if(reliefScore(depth,size)<first*1.1+0.002){
        camera.position.copy(original);camera.lookAt(sphere.center);captureDepth();
      }
    }
    key.position.set(-3,5,4).applyQuaternion(camera.quaternion);
    fill.position.set(4,1,-2).applyQuaternion(camera.quaternion);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0,0);
    renderer.clear();
    renderer.render(scene,camera);
    renderer.readRenderTargetPixels(target,0,0,size,size,pixels);

  } finally {
    renderer.setRenderTarget(previous);
    renderer.setClearColor(color,alpha);
    target.dispose();depthTarget.dispose();depthMaterial.dispose();
  }
  shadeRecesses(pixels,depth,size);
  return croppedCover(pixels,size,catalog);
}
