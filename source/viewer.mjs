import {measurementSpace,measurementTag} from './measurement-data.mjs';
import {safeViewport} from './layout.mjs';
import {LIGHT_DEFAULTS} from './lighting.mjs';
import {RectAreaLightUniformsLib} from 'three/addons/lights/RectAreaLightUniformsLib.js';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {parseGltfScene} from './gltf-reader.mjs';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {normalizeArtifact,meshCameraFrame} from './models.mjs';
import {prepareStaticModel} from './static-mesh.mjs';
import {readExtraModel} from './extra-model-readers.mjs';
import {sourcePreviewLimit} from './model-formats.mjs';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {ORBIT_LIMIT} from './gallery-config.mjs';
import {initViewCube,standardViews} from './view-cube.mjs';

const assetURL=path=>globalThis.MUSEUM_ASSETS?.[path]||path;
RectAreaLightUniformsLib.init();

function validateGLTFResources(json){
 const referenced=[...(json.buffers||[]),...(json.images||[])].some(value=>value.uri&&!value.uri.startsWith('data:'));
 if(referenced)throw Error('模型引用了外部资源，请将模型和配套文件按原目录装入 ZIP 导入。');
}
async function readGltf(format,data){
 let input=data;
 if(format==='gltf'){
  input=new TextDecoder().decode(data);validateGLTFResources(JSON.parse(input));
 }else{
  const view=new DataView(data);
  if(data.byteLength<20||view.getUint32(0,true)!==0x46546c67)throw Error('不是有效的 GLB 文件。');
  let found=false;
  for(let pos=12;pos+8<=data.byteLength;){
   const length=view.getUint32(pos,true),type=view.getUint32(pos+4,true);
   if(length>data.byteLength-pos-8)throw Error('GLB 数据不完整。');
   if(type===0x4e4f534a){
    validateGLTFResources(JSON.parse(new TextDecoder().decode(new Uint8Array(data,pos+8,length))));
    found=true;
   }
   pos+=length+8;
  }
  if(!found)throw Error('GLB 缺少场景描述。');
 }
 return parseGltfScene(input);
}
export async function readModelFile(file){
 const format=file.name.split('.').pop().toLowerCase();
 const limit=sourcePreviewLimit(file.name);
 if(file.size>limit)throw Error(`模型超过 ${limit/1024**2} MiB 预览上限。`);
 let raw;
 if(format==='gltf'||format==='glb'){
  raw=await readGltf(format,await file.arrayBuffer());
 }else if(format==='stl'){
  const geometry=new STLLoader().parse(await file.arrayBuffer());geometry.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({color:0xffffff,
   vertexColors:!!geometry.hasColors,opacity:geometry.alpha??1,transparent:geometry.alpha<1,roughness:.45});
  raw=new THREE.Mesh(geometry,material);raw.name=file.name.slice(0,-4);raw.rotation.x=-Math.PI/2; // Print meshes use Z up; glTF and the viewer use Y up.
 }else raw=await readExtraModel(file);
 const prepared=prepareStaticModel(raw);
 prepared.measurementSpace=measurementSpace(format,raw);
 prepared.userData.wupaiMeasurement=measurementTag(prepared.measurementSpace);
 return prepared;
}

export class GalleryViewer{
 constructor(container,report){
  this.container=container;this.report=report;this.token=0;this.meshes=[];this.modelCache=new Map();this.lighting={...LIGHT_DEFAULTS};
  this.renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});this.renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=.95;container.append(this.renderer.domElement);
  this.scene=new THREE.Scene();
  this.perspective=new THREE.PerspectiveCamera(38,1,.05,60);
  this.panOffset=new THREE.Vector3();this.activateCamera(this.perspective);
  this.syncCube=initViewCube(this);
  this.makeLighting();this.setLight();this.reset();this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(container);const header=document.querySelector('#site-header .nav-inner');if(header)this.resizeObserver.observe(header);this.resize();
  this.bindGestures();
  this.clock=new THREE.Clock();this.renderer.setAnimationLoop(()=>{const dt=Math.min(this.clock.getDelta(),.05);this.controls.update(dt);if(this.switching)return;if(this.autoSpin&&this.spinPivot)this.spinPivot.rotation.y+=dt*.12;if(this.dirty||this.autoSpin){this.renderer.render(this.scene,this.camera);this.syncCube();this.measurementOverlay?.update();this.dirty=false;}});
  const pmrem=new THREE.PMREMGenerator(this.renderer);
  new RGBELoader().load(assetURL('./assets/mobile-museum.hdr'),hdr=>{const env=pmrem.fromEquirectangular(hdr);this.scene.environment=env.texture;this.updateLighting();this.dirty=true;hdr.dispose();pmrem.dispose();},undefined,()=>{pmrem.dispose();this.report('HDR 未加载，当前使用展厅灯光。');});
  this.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();this.report('三维上下文中断，请刷新页面恢复。',true);});
 }
 makeLighting(){
  if(this.lights){this.lights.traverse(o=>{o.shadow?.map?.dispose();o.shadow?.mapPass?.dispose();});this.scene.remove(this.lights);this.disposeRoot(this.lights);}
  this.lights=new THREE.Group();this.scene.add(this.lights);
  this.setTheme(this.theme||'light');this.scene.fog=null;
  this.hemi=new THREE.HemisphereLight('#f3f2e9','#666156',1.6);this.lights.add(this.hemi);
  this.key=new THREE.SpotLight('#fff4e2',45,18,Math.PI/5,.8,1.5);this.key.position.set(-2.4,5.4,3);this.key.target.position.set(0,0,0);this.key.castShadow=true;this.key.shadow.mapSize.set(1024,1024);this.key.shadow.bias=-.00015;this.key.shadow.normalBias=.025;this.lights.add(this.key,this.key.target);
  this.fill=new THREE.DirectionalLight('#e5e9e8',.3);this.fill.position.set(3,3,2);this.lights.add(this.fill);this.rim=new THREE.DirectionalLight('#e5dcc8',.35);this.rim.position.set(-1,3,-2);this.lights.add(this.rim);
  this.softbox=new THREE.RectAreaLight('#fff8ec',3.2,3.5,4);this.softbox.position.set(-3,3.5,4);this.softbox.lookAt(0,0,0);this.lights.add(this.softbox);this.softFill=new THREE.RectAreaLight('#edf2ff',1.6,2.5,3);this.softFill.position.set(3,2,1);this.softFill.lookAt(0,0,0);this.lights.add(this.softFill);this.dirty=true;
 }
 resize(){
  const w=this.container.clientWidth,h=this.container.clientHeight;if(!w||!h)return;
  const bounds=this.container.getBoundingClientRect(),title=document.querySelector('#site-header .nav-inner')?.getBoundingClientRect();
  const area=safeViewport({height:h,titleBottom:title?.height?title.bottom-bounds.top:0,controlsTop:h});
  this.perspective.setViewOffset(w,area.height,0,-area.top,w,h);
  if(this.camera.isOrthographicCamera){
   const halfWidth=this.camera.top*w/area.height;
   this.camera.left=-halfWidth;this.camera.right=halfWidth;
   this.camera.setViewOffset(w,area.height,0,-area.top,w,h);
  }
  this.renderer.setSize(w,h,false);
  if(this.autoFrame&&this.root&&!this.autoSpin&&!document.body.classList.contains('library-home')&&this.framedAspect!==this.camera.aspect){
   clearTimeout(this.frameTimer);
   if(!this.framedAspect)this.frameCamera();
   else this.frameTimer=setTimeout(()=>{if(this.autoFrame&&this.root&&!this.autoSpin)this.frameCamera();},100);
  }
  this.dirty=true;
 }
 bindGestures(){
  const canvas=this.renderer.domElement;let gesture;const touches=new Set();
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault();});
  canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'){touches.add(e.pointerId);if(touches.size>1){gesture=null;return;}}else if(e.pointerType!=='mouse'||![0,1,2].includes(e.button))return;if(e.button===1)e.preventDefault();this.isDragging=true;this.stopSpin();gesture={id:e.pointerId,button:e.pointerType==='touch'?0:e.button,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!gesture||gesture.id!==e.pointerId)return;const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;gesture.x=e.clientX;gesture.y=e.clientY;
   if(gesture.button===0)this.rotateModel(dx,dy,.0026);
   else if(gesture.button===1)this.panView(dx,dy);
   else if(gesture.button===2){this.updateLighting({direction:THREE.MathUtils.euclideanModulo(this.lighting.direction-dx*.2+180,360)-180,height:THREE.MathUtils.clamp(this.lighting.height-dy*.15,-35,45)});}this.dirty=true;
  });
  const end=e=>{touches.delete(e.pointerId);if(gesture?.id===e.pointerId){gesture=null;this.isDragging=false;}if(!touches.size&&!gesture)this.isDragging=false;};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);canvas.addEventListener('lostpointercapture',end);
 }
 activateCamera(camera){
  // OrbitControls captures the camera up vector at construction, including the pole views.
  this.controls?.dispose();this.camera=camera;
  this.controls=new OrbitControls(camera,this.renderer.domElement);
  this.controls.enableRotate=false;this.controls.enablePan=false;this.controls.zoomSpeed=.65;
  this.controls.mouseButtons={LEFT:null,MIDDLE:null,RIGHT:null};this.controls.touches.ONE=null;
  this.controls.minDistance=.75;this.controls.maxDistance=ORBIT_LIMIT;
  this.controls.minZoom=.12;this.controls.maxZoom=24;
  this.controls.addEventListener('change',()=>{this.dirty=true;});
  this.controls.addEventListener('start',()=>{this.autoFrame=false;this.manualZoom=true;});
  this.syncCube?.();
 }
 toggleProjection(){
  if(!this.root||this.switching)return;
  const previous=this.camera,target=this.controls.target.clone(),position=previous.position.clone();
  // At the orbit target, both projections must cover exactly the same height.
  const half=position.distanceTo(target)*Math.tan(THREE.MathUtils.degToRad(this.perspective.fov/2));
  let camera;
  if(previous.isPerspectiveCamera){
   const zoom=THREE.MathUtils.clamp(previous.zoom,this.controls.minZoom,this.controls.maxZoom);
   const extent=half*zoom/previous.zoom;
   camera=new THREE.OrthographicCamera(-extent,extent,extent,-extent,previous.near,previous.far);
   camera.zoom=zoom;
  }else{
   camera=this.perspective;
   camera.zoom=half*previous.zoom/previous.top;
  }
  camera.up.copy(previous.up);
  camera.position.copy(position);
  this.autoFrame=false;
  const maxDistance=this.controls.maxDistance;
  this.activateCamera(camera);
  this.controls.maxDistance=maxDistance;
  this.controls.target.copy(target);camera.position.copy(position);
  this.controls.update();this.resize();
 }
 stopSpin(){
  if(!this.autoSpin)return;
  this.autoSpin=false;window.dispatchEvent(new Event('spinchange'));
 }
 rotateModel(dx,dy,speed){
  if(!this.artifactPivot)return;
  const axis=new THREE.Vector3(dy,dx,0),distance=axis.length();
  if(!distance)return;
  this.autoFrame=false;axis.normalize().applyQuaternion(this.camera.quaternion);
  const turn=new THREE.Quaternion().setFromAxisAngle(axis,distance*speed),frame=this.spinPivot.quaternion;
  turn.premultiply(frame.clone().invert()).multiply(frame);
  this.artifactPivot.quaternion.premultiply(turn).normalize();this.dirty=true;
 }
 panView(dx,dy){
  // Unproject on the target plane so a dragged pixel moves exactly one pixel,
  // including the header offset, either projection and every zoom setting.
  this.camera.updateMatrixWorld();
  const anchor=this.controls.target.clone().project(this.camera);
  anchor.x-=2*dx/this.container.clientWidth;anchor.y+=2*dy/this.container.clientHeight;
  const offset=anchor.unproject(this.camera).sub(this.controls.target);
  this.controls.target.add(offset);this.camera.position.add(offset);this.panOffset.add(offset);
  this.autoFrame=false;this.controls.update();this.dirty=true;
 }
 setStandardView(face){
  if(!this.root||!standardViews[face])return;
  const {normal,up}=standardViews[face];
  let half=this.camera.isOrthographicCamera?this.camera.top:
    this.controls.target.distanceTo(this.camera.position)*Math.tan(THREE.MathUtils.degToRad(this.perspective.fov/2));
  const zoom=this.manualZoom?THREE.MathUtils.clamp(this.camera.zoom,this.controls.minZoom,this.controls.maxZoom):1;
  const direction=new THREE.Vector3(...normal);
  this.stopSpin();this.autoFrame=false;
  this.spinPivot.rotation.set(0,0,0);this.artifactPivot.rotation.set(0,0,0);
  if(!this.manualZoom){
   this.spinPivot.updateMatrixWorld(true);
   const size=new THREE.Box3().setFromObject(this.root).getSize(new THREE.Vector3());
   const vertical=new THREE.Vector3(...up),right=vertical.clone().cross(direction);
   half=Math.max(.05,Math.abs(size.dot(vertical))/.74/2,Math.abs(size.dot(right))/.82/2/this.perspective.aspect);
  }else half*=zoom/this.camera.zoom;
  const camera=new THREE.OrthographicCamera(-half,half,half,-half,.05,60);
  camera.zoom=zoom;camera.up.fromArray(up);camera.position.copy(direction).multiplyScalar(4);camera.lookAt(0,0,0);
  this.panOffset.applyQuaternion(this.camera.quaternion.clone().invert()).applyQuaternion(camera.quaternion);
  this.activateCamera(camera);
  this.controls.target.copy(this.panOffset);camera.position.copy(this.panOffset).addScaledVector(direction,4);
  this.controls.update();this.resize();this.dirty=true;
 }
 reset(){
  this.stopSpin();
  const restoreUp=this.perspective.up.y!==1;
  this.perspective.up.set(0,1,0);this.perspective.zoom=1;this.perspective.updateProjectionMatrix();
  if(this.camera!==this.perspective||restoreUp)this.activateCamera(this.perspective);
  this.panOffset.set(0,0,0);
  this.spinPivot?.rotation.set(0,0,0);this.artifactPivot?.rotation.set(0,0,0);
  this.autoFrame=true;this.manualZoom=false;this.framedAspect=0;
  if(!this.root||!document.body.classList.contains('library-home'))this.frameCamera();
 }
 frameCamera(){
  const direction=new THREE.Vector3(.8,.56,1.65).normalize();
  const {target,distance}=this.root?meshCameraFrame(this.spinPivot,direction,this.camera.aspect,this.camera.fov):{target:new THREE.Vector3(),distance:3.5};
  this.controls.target.copy(target);
  this.framedAspect=this.camera.aspect;this.controls.maxDistance=Math.max(ORBIT_LIMIT,distance);
  this.camera.position.copy(target).addScaledVector(direction,distance);
  this.controls.update();this.dirty=true;
 }
 setTheme(theme){this.theme=theme;this.scene.background=new THREE.Color(theme==='light'?'#f5f5f7':'#101012');this.dirty=true;}
 setLight(){this.updateLighting();}
 updateLighting(values={}){
  Object.assign(this.lighting,values);const s=this.lighting;this.renderer.toneMappingExposure=.95*s.brightness;this.key.color.set('#fffaf2');this.key.intensity=18;this.fill.color.set('#e5edf5');this.fill.intensity=.34*s.fill;this.hemi.intensity=.53*s.fill;this.softFill.intensity=.85*s.fill;this.scene.environmentIntensity=.30*s.fill;
  const target=this.key.target.position;for(const [light,base]of [[this.key,[-2.4,5.4,3]],[this.softbox,[-3,3.5,4]]]){const spherical=new THREE.Spherical().setFromVector3(new THREE.Vector3(...base).sub(target));spherical.theta+=THREE.MathUtils.degToRad(s.direction);spherical.phi=THREE.MathUtils.clamp(spherical.phi-THREE.MathUtils.degToRad(s.height),.12,2.8);light.position.copy(new THREE.Vector3().setFromSpherical(spherical).add(target));if(light.isRectAreaLight)light.lookAt(0,0,0);}
  this.dirty=true;window.dispatchEvent(new Event('lightingchange'));
 }

 disposeRoot(root){
  const geometries=new Set(),materials=new Set(),textures=new Set();
  root.traverse(node=>{
   if(node.geometry)geometries.add(node.geometry);
   for(const material of [node.material].flat().filter(Boolean)){
    materials.add(material);
    for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
   }
  });
  for(const texture of textures)texture.dispose();
  for(const material of materials)material.dispose();
  for(const geometry of geometries)geometry.dispose();
 }
 detachRoot(){
  if(!this.root)return;
  this.scene.remove(this.spinPivot);
  if(![...this.modelCache.values()].some(entry=>entry.root===this.root))this.disposeRoot(this.root);
 }
 clearSelection(){
  ++this.token;this.detachRoot();this.root=this.artifactPivot=this.spinPivot=null;
  this.currentKind=null;this.meshes=[];this.switching=false;this.reset();
 }
 install(kind,raw,file,pose,sourceIdentity=file){
  let display=raw;
  if(pose){const group=new THREE.Group();group.add(raw);group.rotation.set(...pose,'ZYX');display=group;}
  const root=normalizeArtifact(display),meshes=[];
  root.traverse(node=>{if(node.isMesh)meshes.push(node);});
  root.sourceModel=raw;root.sourceFile=file;root.sourceIdentity=sourceIdentity;
  this.detachRoot();this.currentKind=kind;this.root=root;this.meshes=meshes;
  this.artifactPivot=new THREE.Group();this.spinPivot=new THREE.Group();
  this.spinPivot.add(this.artifactPivot);this.artifactPivot.add(root);this.scene.add(this.spinPivot);
  this.reset();
  const info={meshes:meshes.length,hasUV:meshes.every(m=>!!m.geometry.attributes.uv)};
  if(kind!=='custom'){
   this.modelCache.set(kind,{root,meshes,artifactPivot:this.artifactPivot,spinPivot:this.spinPivot,info});
   while(this.modelCache.size>(navigator.maxTouchPoints?2:3)){
    const oldest=this.modelCache.keys().next().value,entry=this.modelCache.get(oldest);
    this.modelCache.delete(oldest);this.disposeRoot(entry.root);
   }
  }
  return info;
 }
 useCached(kind){
  const entry=this.modelCache.get(kind);
  if(!entry)return;
  this.detachRoot();this.modelCache.delete(kind);this.modelCache.set(kind,entry);
  this.currentKind=kind;
  Object.assign(this,{root:entry.root,meshes:entry.meshes,artifactPivot:entry.artifactPivot,spinPivot:entry.spinPivot});
  this.scene.add(this.spinPivot);this.reset();return entry.info;
 }
 async select(kind,descriptor){
  const token=++this.token,cached=this.useCached(kind);
  if(cached)return cached;
  if(!descriptor?.asset)throw Error('未找到这个模型。');
  const response=await fetch(assetURL(descriptor.asset));if(!response.ok)throw Error('模型文件读取失败。');
  const file=new File([await response.blob()],kind+'.glb',{type:'model/gltf-binary'}),raw=await readModelFile(file);
  if(token!==this.token){this.disposeRoot(raw);return null;}
  return this.install(kind,raw,file,descriptor.pose);
 }
 async importModel(file,modelId,sourceIdentity=file){
  const kind=modelId?'custom:'+modelId:'custom',token=++this.token;
  const existing=modelId&&this.modelCache.get(kind);
  if(existing?.root.sourceIdentity===sourceIdentity)return this.useCached(kind);
  if(existing){this.modelCache.delete(kind);if(existing.root!==this.root)this.disposeRoot(existing.root);}
  const raw=await readModelFile(file);
  if(token!==this.token){this.disposeRoot(raw);return null;}
  return this.install(kind,raw,file,undefined,sourceIdentity);
 }
 capture(){this.renderer.render(this.scene,this.camera);return this.renderer.domElement.toDataURL('image/png');}
 async blenderPayload(file=this.root?.sourceFile,exportName){
  if(!file)throw Error('请选择模型。');
  return {format:/\.stl$/i.test(file.name)?'stl-glb':'glb',bytes:await this.exportGLB(file,exportName)};
 }
 async exportGLB(file=this.root?.sourceFile,exportName){
  if(!file)throw Error('请选择模型。');
  const cached=file===this.root?.sourceFile ? this.root.sourceModel : null;
  // Read local transforms only. The renderer's outer fit and turntable belong to the view.
  const scene=cached||await readModelFile(file);
  try{
   // Keep the imported part names and meshes while naming the exported model's root.
   const root=exportName?scene.clone(true):scene;
   if(exportName)root.name=exportName;
   const bytes=await new GLTFExporter().parseAsync(root,{binary:true});
   return new Uint8Array(bytes);
  }finally{if(!cached)this.disposeRoot(scene);}
 }
}
