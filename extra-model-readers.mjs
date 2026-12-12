import * as THREE from 'three';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {MTLLoader} from 'three/addons/loaders/MTLLoader.js';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {TDSLoader} from './vendor/package/examples/jsm/loaders/TDSLoader.js';
import {PLYLoader} from 'three/addons/loaders/PLYLoader.js';
import {ThreeMFLoader} from './vendor/package/examples/jsm/loaders/3MFLoader.js';
import {ColladaLoader} from './vendor/package/examples/jsm/loaders/ColladaLoader.js';
import {USDLoader} from './vendor/package/examples/jsm/loaders/USDLoader.js';
import {parseGltfScene} from './gltf-reader.mjs';
import {Rhino3dmLoader} from 'three/addons/loaders/3DMLoader.js';
import {unzipSync} from './vendor/package/examples/jsm/libs/fflate.module.js';
import {readZprMesh} from './zpr-mesh.mjs';
import {decodeZtlMesh} from './ztl-mesh.mjs';
import {readMaxMesh} from './max-mesh.mjs';
import {readMayaModel} from './maya-model.mjs';
import {readCadModel} from './cad-model.mjs';
import {modelExtension,previewLimit,zbrushPreviewType} from './model-formats.mjs';
import {smoothZBrushNormals} from './zbrush-normals.mjs';

const decode = bytes => new TextDecoder().decode(bytes);
const neutral = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAG7buVgAAAABJRU5ErkJggg==';
const mime = {png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',bmp:'image/bmp',ktx2:'image/ktx2',bin:'application/octet-stream'};
function pathKey(value) {
  const parts = [];
  for(const part of value.replaceAll('\\','/').split('/')) {
    if(part==='..')parts.pop();else if(part&&part!=='.')parts.push(part);
  }
  return parts.join('/').toLowerCase();
}

async function readScene(name,bytes,entries={},zbrushPreview=false) {
  const ext=modelExtension(name), folder=name.includes('/')?name.slice(0,name.lastIndexOf('/')+1):'';
  const manager=new THREE.LoadingManager(), urls=new Map(),lookup=new Map(Object.keys(entries).map(k=>[pathKey(k),k]));
  const find = raw => {
    const key=pathKey(raw);
    if(lookup.has(key))return lookup.get(key);
    if(lookup.has(pathKey(folder+raw)))return lookup.get(pathKey(folder+raw));
    const matches=[...lookup].filter(([k])=>k.split('/').pop()===key.split('/').pop());
    return matches.length===1?matches[0][1]:undefined;
  };
  const missing=new Set();
  manager.setURLModifier(url=>{
    if(/^(?:blob:|data:)/i.test(url))return url;
    let filename=url;try{filename=decodeURIComponent(url);}catch{}
    const key=find(filename);
    if(!key) {
      if(ext==='gltf'||ext==='glb')throw Error('资源包缺少 glTF 引用的文件：'+filename);
      missing.add(filename);return neutral+'#missing-local-resource';
    }
    if(!urls.has(key))urls.set(key,URL.createObjectURL(new Blob([entries[key]],{type:mime[modelExtension(key)]||'application/octet-stream'})));
    return urls.get(key);
  });
  const loaded=new Promise(resolve=>{manager.onLoad=resolve;});
  manager.itemStart('model-parse');
  let result;
  try {
    if(ext==='max'){
      const glb=await readMaxMesh(new File([bytes],name),async filename=>{
        const entry=find(filename);
        return entry ? entries[entry] : undefined;
      });
      result=await parseGltfScene(await glb.arrayBuffer(),'',manager);
      result.userData.wupaiSourceUp='Z';
    }else if(ext==='ma'||ext==='mb'){
      const loader=new THREE.TextureLoader(manager);
      result=await readMayaModel(new File([bytes],name),async path=>{
        const local=find(folder+path)||find(path);
        if(!local || !['png','jpg','jpeg','bmp','webp'].includes(modelExtension(local)))return null;
        try{
          const map=await loader.loadAsync(local);
          map.colorSpace=THREE.SRGBColorSpace;
          return map;
        }catch{return null;}
      });
    }else if(ext==='obj'){
      const loader=new OBJLoader(manager), source=decode(bytes);
      const owners = new Map(), parsed = new Set();
      for (const match of source.matchAll(/^[ \t]*mtllib[ \t]+([^\r\n]+)/gm)) {
        const line = match[1].replace(/[ \t]+#.*$/, '').trim();
        const refs = line.match(/"[^"]+"|[^"]*?\.mtl(?=\s|$)/gi) || [line];
        for (const ref of refs) {
          const filename = ref.trim().replace(/^"(.*)"$/, '$1');
          const material = lookup.get(pathKey(folder + filename)) || find(filename);
          if (!material) { missing.add(filename); continue; }
          if (parsed.has(material)) continue;
          parsed.add(material);
          const directory = material.slice(0, material.lastIndexOf('/') + 1);
          const creator = new MTLLoader(manager).parse(decode(entries[material]), directory);
          for (const key of Object.keys(creator.materialsInfo)) {
            if (!owners.has(key)) owners.set(key, creator);
          }
        }
      }
      if (owners.size) loader.setMaterials({create: key => owners.get(key)?.create(key)});
      result=loader.parse(source);
      if (zbrushPreview || source.startsWith('# Wupai ZBrush preview\n')) smoothZBrushNormals(result, source);
    }else if(ext==='3mf'){
      result=new ThreeMFLoader(manager).parse(bytes,unpackModel(bytes));
    }else if(ext==='dae'){
      result=new ColladaLoader(manager).parse(decode(bytes),folder).scene;
    }else if(['usd','usda','usdc','usdz'].includes(ext)){
      const header=new Uint8Array(bytes);
      const archive=header[0]===0x50&&header[1]===0x4b?unpackModel(bytes):undefined;
      result=await new Promise((resolve,reject)=>new USDLoader(manager).parse(bytes,folder,resolve,reject,archive));
    }else if(ext==='ply'){
      const geometry=new PLYLoader(manager).parse(bytes);
      if(!geometry.attributes.normal)geometry.computeVertexNormals();
      result=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:!!geometry.attributes.color,side:THREE.DoubleSide}));
    }else if(ext==='fbx'){
      const scene=new FBXLoader(manager).parse(bytes,folder);
      // FBX GlobalSettings stores centimeters per unit. FBXLoader exposes it
      // as metadata; glTF and Blender transfer require world coordinates in meters.
      const centimeters=Number(scene.userData.unitScaleFactor??1);
      if(!Number.isFinite(centimeters)||centimeters<=0)throw Error('FBX 单位设置无效。');
      result=new THREE.Group();result.scale.setScalar(centimeters/100);
      result.add(scene);result.animations=scene.animations;
    }
    else if(ext==='3ds'){
      const header=new DataView(bytes);
      if(bytes.byteLength<6||header.getUint16(0,true)!==0x4d4d||header.getUint32(2,true)>bytes.byteLength)throw Error('3DS 文件头无效');
      result=new TDSLoader(manager).parse(bytes,folder);
    }else{
      result=await parseGltfScene(bytes,folder,manager);
    }
    result.measurementExtension=ext;
    return result;
  }finally{
    manager.itemEnd('model-parse');await loaded;
    if(result && missing.size){
      result.userData.missingResources=[...missing];
      result.traverse(node=>{
        for(const material of [].concat(node.material||[])){
          if(material.map?.image?.src===neutral+'#missing-local-resource'){
            material.map.dispose();material.map=null;
          }
        }
      });
    }
    for(const url of urls.values())URL.revokeObjectURL(url);
  }
}
function unpackModel(bytes){
  let total=0,count=0;
  return unzipSync(new Uint8Array(bytes),{filter(entry){
    if(++count>2048||(total+=entry.originalSize)>previewLimit)throw Error('模型资源包解压后超过预览限制');
    return !entry.name.endsWith('/')&&!/(^|\/)__MACOSX\//.test(entry.name);
  }});
}
function readBundle(bytes,zbrushPreview){
  const entries=unpackModel(bytes);
  const primary=Object.keys(entries).filter(f=>/\.(obj|3ds|fbx|gltf|glb|ply|dae|usd|usda|usdc|ma|mb|max)$/i.test(f));
  if(primary.length!==1)throw Error('资源包应包含一份主模型及其贴图或材质文件');
  const part=entries[primary[0]];
  return readScene(primary[0],part.buffer.slice(part.byteOffset,part.byteOffset+part.byteLength),entries,zbrushPreview);
}
async function readRhino(bytes){
  if(!decode(bytes.slice(0,24)).startsWith('3D Geometry File Format'))throw Error('3DM 文件头无效');
  const manager=new THREE.LoadingManager();
  manager.setURLModifier(url=>globalThis.MUSEUM_ASSETS?.[url]||url);
  const loader=new Rhino3dmLoader(manager).setLibraryPath('./assets/decoders/').setWorkerLimit(1);
  let timeout;
  try{
    const object=await new Promise((resolve,reject)=>{
      timeout=setTimeout(()=>reject(Error('Rhino 预览超时。可保留原件并关联轻量预览。')),90000);
      loader.parse(bytes,resolve,reject);
    });
    const units=object.userData.settings?.modelUnitSystem?.name?.replace(/^UnitSystem_/,'');
    const metres={
      Angstroms:1e-10,Nanometers:1e-9,Microns:1e-6,Millimeters:.001,Centimeters:.01,Decimeters:.1,
      Meters:1,Dekameters:10,Hectometers:100,Kilometers:1000,Megameters:1e6,Gigameters:1e9,
      Microinches:2.54e-8,Mils:.0000254,Inches:.0254,Feet:.3048,Yards:.9144,Miles:1609.344,
      PrinterPoints:.0254/72,PrinterPicas:.0254/6,NauticalMiles:1852,
      AstronomicalUnits:149597870700,LightYears:9.4607304725808e15,Parsecs:3.085677581491367e16
    };
    // Rhino uses Z-up and the document's unit system. glTF uses metres and Y-up.
    const root=new THREE.Group();
    root.rotation.x=-Math.PI/2;
    root.scale.setScalar(metres[units]??1);
    if(!Object.hasOwn(metres,units))root.userData.unitNote='Rhino 文件未声明已知的长度单位。';
    root.add(object);
    return root;
  }finally{
    clearTimeout(timeout);
    loader.dispose();
    if(loader.workerSourceURL)URL.revokeObjectURL(loader.workerSourceURL);
  }
}

function readGoZ(bytes){
  const view=new DataView(bytes);
  if(!decode(bytes.slice(0,32)).startsWith('GoZb'))throw Error('GoZ 文件头无效');
  let vertices, faces, uv, paint;
  for(let at=32;at+16<=bytes.byteLength;){
    const tag=view.getUint32(at,true),length=view.getUint32(at+4,true),n=view.getUint32(at+8,true);
    if(tag===0)break;
    if(length<16||length>bytes.byteLength-at)throw Error('GoZ 数据块不完整');
    const data=at+16;
    const stride={10001:12,20001:16,25001:32,35001:4}[tag];
    if(stride&&n*stride>length-16)throw Error('GoZ 数据数量无效');
    if(tag===10001)vertices=new Float32Array(bytes.slice(data,data+n*12));
    if(tag===20001)faces=new Uint32Array(bytes.slice(data,data+n*16));
    if(tag===25001)uv=new Float32Array(bytes.slice(data,data+n*32));
    if(tag===35001)paint=new Uint8Array(bytes,data,n*4);
    at+=length;
  }
  if(!vertices?.length||!faces?.length)throw Error('GoZ 缺少多边形网格');
  const positions=[],texcoords=[],colors=[];
  for(let i=0;i<faces.length;i+=4){
    const quad=faces[i+3]!==0xffffffff&&faces[i+3]!==faces[i+2];
    for(const corner of quad?[0,1,2,0,2,3]:[0,1,2]){
      const id=faces[i+corner];if(id*3+2>=vertices.length)throw Error('GoZ 顶点索引无效');
      positions.push(vertices[id*3],vertices[id*3+1],vertices[id*3+2]);
      if(uv&&uv.length>=faces.length*2)texcoords.push(uv[(i+corner)*2],1-uv[(i+corner)*2+1]);
      if(paint&&paint.length>=vertices.length/3*4)colors.push(paint[id*4+2]/255,paint[id*4+1]/255,paint[id*4]/255);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  if(texcoords.length)geometry.setAttribute('uv',new THREE.Float32BufferAttribute(texcoords,2));
  if(colors.length)geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:!!colors.length,side:THREE.DoubleSide}));
}

export async function readExtraModel(file){
  const ext=modelExtension(file.name);
  if(ext==='ma'||ext==='mb')return readMayaModel(file);
  if(ext==='ztl'||ext==='zpr'){
    if(ext==='ztl' && file.size>previewLimit)throw Error('ZTL 超过本机预览大小上限。');
    const {parts}=ext==='zpr'?await readZprMesh(file):decodeZtlMesh(await file.arrayBuffer());
    const group=new THREE.Group();
    for(const part of parts){
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.BufferAttribute(part.positions,3));
      geometry.setIndex(new THREE.BufferAttribute(part.indices,1));
      geometry.computeVertexNormals();
      const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({side:THREE.DoubleSide}));
      mesh.name=part.name;group.add(mesh);
    }
    return group;
  }
  if(file.size>previewLimit)throw Error('模型超过本地预览上限');
  const data=await file.arrayBuffer();
  if(['step','stp','iges','igs','brep'].includes(ext))return readCadModel(ext,data);
  if(ext==='3dm')return readRhino(data);
  if(ext==='goz')return readGoZ(data);
  if(ext==='zip')return readBundle(data,file.type===zbrushPreviewType);
  if(['max','obj','3ds','fbx','ply','3mf','dae','usd','usda','usdc','usdz'].includes(ext))return readScene(file.name,data);
  throw Error('此文件可保存原件，预览需要关联通用模型');
}
