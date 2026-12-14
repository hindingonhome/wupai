// Write a self-contained static scene. Keep source-unit measurements until the user assigns a unit.
export async function maxPreviewGLB(file,objects,resolveTexture){
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0],extras:{wupaiMeasurement:{version:1,unit:'raw',up:'Z'}}}],
    nodes:[{name:'MAX',children:[],extras:{wupaiMeasurement:{version:1,unit:'raw',up:'Z'}}}],
    meshes:[],materials:[],accessors:[],bufferViews:[],buffers:[{byteLength:0}]};
  const parts=[],views=new Map(),materials=new Map(),meshCache=new Map();
  let length=0;
  function view(array){
    if(views.has(array))return views.get(array);
    const i=doc.bufferViews.length;
    doc.bufferViews.push({buffer:0,byteOffset:length,byteLength:array.byteLength});parts.push(array);
    length+=array.byteLength;
    const pad=(4-length%4)%4;
    if(pad){parts.push(new Uint8Array(pad));length+=pad;}
    if(length>100*1024**2)throw Error('MAX 预览超出 100 MiB。');
    views.set(array,i);return i;
  }
  function accessor(attr,bounds){
    const info={bufferView:view(attr.array),count:attr.count,componentType:attr.array instanceof Float32Array?5126:5125,type:['','SCALAR','VEC2','VEC3'][attr.itemSize]};
    if(bounds){info.min=bounds.min.toArray();info.max=bounds.max.toArray();}
    return doc.accessors.push(info)-1;
  }
  async function material(filename,color){
    const key=JSON.stringify([filename,color]);
    if(materials.has(key))return materials.get(key);
    const pbr={metallicFactor:0,roughnessFactor:.76};
    if(filename && resolveTexture){
      const bytes=await resolveTexture(filename);
      if(bytes && bytes.byteLength<=64*1024**2){
        let mime;
        if(bytes.length>=8 && [137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))mime='image/png';
        else if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)mime='image/jpeg';
        if(mime){
          doc.images??=[];doc.textures??=[];
          const source=doc.images.push({name:filename,mimeType:mime,bufferView:view(bytes)})-1;
          pbr.baseColorTexture={index:doc.textures.push({source})-1};
        }
      }
    }
    if(!pbr.baseColorTexture)pbr.baseColorFactor=[...(color||[.52,.54,.56]),1];
    const index=doc.materials.push({pbrMetallicRoughness:pbr,doubleSided:true})-1;materials.set(key,index);return index;
  }
  for(const object of objects){
    const geometry=object.geometry,texture=geometry.attributes.uv?object.texture:'';
    const mat=await material(texture,object.baseColor),key=object.meshIndex+'/'+mat;
    let mesh=meshCache.get(key);
    if(mesh===undefined){
      const attributes={POSITION:accessor(geometry.attributes.position,geometry.boundingBox),NORMAL:accessor(geometry.attributes.normal)};
      if(geometry.attributes.uv)attributes.TEXCOORD_0=accessor(geometry.attributes.uv);
      const primitive={attributes,indices:accessor(geometry.index),material:mat};
      mesh=doc.meshes.push({primitives:[primitive]})-1;meshCache.set(key,mesh);
    }
    const index=doc.nodes.push({name:object.name,mesh,matrix:object.matrix.toArray()})-1;doc.nodes[0].children.push(index);
  }
  doc.buffers[0].byteLength=length;
  const json=new TextEncoder().encode(JSON.stringify(doc)),jsonSize=Math.ceil(json.length/4)*4;
  const header=new ArrayBuffer(20),v=new DataView(header);
  for(const [i,value] of [0x46546c67,2,28+jsonSize+length,jsonSize,0x4e4f534a].entries())v.setUint32(4*i,value,true);
  const binHeader=new DataView(new ArrayBuffer(8));binHeader.setUint32(0,length,true);binHeader.setUint32(4,0x004e4942,true);
  return new File([header,json,new Uint8Array(jsonSize-json.length).fill(32),binHeader,...parts],
    (file.name||'MAX').replace(/\.max$/i,'')+'.glb',{type:'model/gltf-binary'});
}
