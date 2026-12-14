import * as THREE from 'three';
import {generatorTags,generatorTypes,generatorAttrs,generatedGeometry} from './maya-primitives.mjs';

const LIMIT = 2_000_000;
const units = {mm:.001,millimeter:.001,cm:.01,centimeter:.01,m:1,meter:1,km:1000,kilometer:1000,in:.0254,inch:.0254,ft:.3048,foot:.3048,yd:.9144,yard:.9144};
const vectorAttrs = new Set(['t','r','s','sp','rp','rpt','spt','ra','sh','jo','c','baseColor']);
const rotations = ['ZYX','XZY','YXZ','ZXY','YZX','XYZ'];
const materialTypes = new Set(['lambert','blinn','phong','phongE','aiStandardSurface','standardSurface']);
const invalid = () => Error('Maya 静态网格数据不完整或超出预览范围。');

function newScene(){
 return {nodes:[],byPath:new Map(),byName:new Map(),shaders:new Map(),groups:new Map(),faceGroups:new Map(),inputs:new Map(),textures:new Map(),scale:.01,radians:false,zUp:false};
}
function lookup(scene,name){
 if(!name)return;
 return scene.byPath.get(name.startsWith('|')?name:'|'+name)||scene.byName.get(name);
}
function addNode(scene,type,name,parentName){
 if(!name)return;
 const parent=lookup(scene,parentName);
 const path=(parent?.path||'')+'|'+name;
 const node={type,name,path,parent,attrs:new Map(),verts:[],edges:[],faces:[],faceSets:new Map(),tweaks:new Map(),uv:[]};
 scene.nodes.push(node);scene.byPath.set(path,node);scene.byName.set(name,node);
 return node;
}

// Separate only commands outside quoted strings or comments. No MEL command is evaluated.
function* commands(source){
 let start=0,quote=false;
 for(let i=0;i<source.length;i++){
  const c=source[i];
  if(quote&&c==='\\'){i++;continue;}
  if(c==='"'){quote=!quote;continue;}
  if(quote)continue;
  if(c==='/'&&source[i+1]==='/'&&!source.slice(start,i).trim()){
   i=source.indexOf('\n',i+2);if(i<0)break;start=i+1;continue;
  }
  if(c===';'){const cmd=source.slice(start,i).trim();start=i+1;if(cmd)yield cmd;}
 }
}
function tokenAt(words,flag){const n=words.indexOf(flag);return n===-1?undefined:words[n+1];}
function readFaces(node,start,parts){
 let face,index=start,offset=0;
 while(offset<parts.length){
  const tag=parts[offset++],hasSet=tag==='mu'||tag==='mc',set=hasSet?Number(parts[offset++]):0;
  if(!['f','h','mu','mc','mf','mh','fc'].includes(tag))throw invalid();
  const count=Number(parts[offset++]);
  if(!Number.isSafeInteger(count)||count<0||offset+count>parts.length)throw invalid();
  const indices=parts.slice(offset,offset+count).map(Number);offset+=count;
  if(!indices.every(Number.isSafeInteger))throw invalid();
  if(tag==='f'){face={rings:[indices],uv:[]};node.faces[index++]=face;}
  else if(!face)throw invalid();
  else if(tag==='h')face.rings.push(indices);
  else if((tag==='mu'&&set===0)||tag==='mf'||tag==='mh')face.uv.push(...indices);
 }
}
function setAsciiAttr(node,attr,values){
 if(!node)return;
 if(values[0]==='-type')values=values.slice(2);
 if(!values.length)return;
 const tweak=/^pt\[(\d+)(?::(\d+))?\]$/.exec(attr);
 if(node.type==='mesh' && tweak){
  const start=Number(tweak[1]),end=Number(tweak[2]??start);
  if(end>=LIMIT||end<start||values.length!==(end-start+1)*3)throw invalid();
  for(let index=start;index<=end;index++){
   const i=(index-start)*3,v=[Number(values[i]),Number(values[i+1]),Number(values[i+2])];if(!v.every(Number.isFinite))throw invalid();
   node.tweaks.set(index,v);
  }
  return;
 }
 const slot=faceSlot(attr);
 if(slot && attr.endsWith('.gcl')){
  const ranges=[];
  for(const component of values.slice(1)){
   const m=/^f\[(\d+)(?::(\d+))?\]$/.exec(component);
   if(m)ranges.push([Number(m[1]),Number(m[2]??m[1])]);
  }
  node.faceSets.set(slot,ranges);return;
 }
 if(node.type==='file' && ['ftn','fileTextureName'].includes(attr)){node.attrs.set('ftn',values[0]);return;}
 if(generatorTypes.has(node.type)){
  if(generatorAttrs.has(attr)){const numbers=values.map(v=>v==='yes'||v==='on'?1:v==='no'||v==='off'?0:Number(v));if(numbers.every(Number.isFinite))node.attrs.set(attr,numbers);}
  return;
 }
 if(attr==='io'||attr==='v'){
  node.attrs.set(attr,['yes','on','1','true'].includes(values[0]));return;
 }
 if(vectorAttrs.has(attr)||attr==='ro'){
  const numbers=values.map(Number);if(numbers.every(Number.isFinite))node.attrs.set(attr,numbers);return;
 }
 const axis=/^([trs])([xyz])$/.exec(attr);
 if(axis){const v=node.attrs.get(axis[1])||(axis[1]==='s'?[1,1,1]:[0,0,0]);
  const value=Number(values[0]);if(Number.isFinite(value)){v['xyz'.indexOf(axis[2])]=value;node.attrs.set(axis[1],v);}return;}
 if(node.type!=='mesh')return;
 const range=/^(vt|ed|fc|uvst\[0\]\.uvsp)\[(\d+)(?::(\d+))?\]$/.exec(attr);
 if(!range)return;
 const start=Number(range[2]),end=Number(range[3]||range[2]);
 if(end>=LIMIT||start>end)throw invalid();
 if(range[1]==='fc'){readFaces(node,start,values);return;}
 const isUV=range[1].startsWith('uvst'),dim=isUV?2:3;
 const out=isUV?node.uv:range[1]==='vt'?node.verts:node.edges;
 if(values.length!==(end-start+1)*dim)throw invalid();
 for(let i=0;i<values.length;i++){
  const number=Number(values[i]);if(!Number.isFinite(number))throw invalid();out[start*dim+i]=number;
 }
}
function faceSlot(attr){return /(?:^|\.)og\[(\d+)\]/.exec(attr)?.[1];}
function connect(scene,source,destination){
 const i=source.indexOf('.'),j=destination.indexOf('.');
 if(i<1||j<1)return;
 const from=source.slice(0,i),attribute=source.slice(i+1),to=destination.slice(0,j),target=destination.slice(j+1);
 if(['oc','outColor'].includes(attribute)){
  if(['ss','surfaceShader'].includes(target))scene.shaders.set(to,from);
  if(['c','color','baseColor'].includes(target))scene.textures.set(to,from);
 }
 if((attribute.startsWith('iog')||attribute.startsWith('instObjGroups'))&&(target.startsWith('dsm')||target.startsWith('dagSetMembers'))){
  const slot=faceSlot(attribute);
  if(slot)scene.faceGroups.set(from+'#'+slot,to);else scene.groups.set(from,to);
 }
 if(['i','inMesh'].includes(target)&&['out','output','o','outMesh'].includes(attribute))scene.inputs.set(to,from);
}
function parseAscii(source){
 const scene=newScene();let current;
 for(const cmd of commands(source)){
  if(!/^(createNode|select|setAttr|connectAttr|currentUnit|upAxis)\s/.test(cmd))continue;
  if(cmd.startsWith('setAttr')&&!current)continue;
  const words=(cmd.match(/"(?:\\.|[^"\\])*"|[^\s]+/g)||[]).map(s=>s.startsWith('"')?s.slice(1,-1):s);
  switch(words[0]){
   case 'currentUnit':scene.scale=units[tokenAt(words,'-l')]??scene.scale;scene.radians=/^(rad|radian)$/.test(tokenAt(words,'-a'));break;
   case 'upAxis':scene.zUp=tokenAt(words,'-ax')==='z';break;
   case 'createNode':{
    const type=words[1];
    current=['mesh','transform','joint','file'].includes(type)||generatorTypes.has(type)||materialTypes.has(type)?addNode(scene,type,tokenAt(words,'-n'),tokenAt(words,'-p')):null;
    break;
   }
   case 'select':current=lookup(scene,words.at(-1));break;
   case 'setAttr':{
    const i=words.findIndex(w=>w.startsWith('.'));if(i>=0)setAsciiAttr(current,words[i].slice(1),words.slice(i+1));break;
   }
   case 'connectAttr':{
    const links=words.filter(w=>!w.startsWith('-')&&w.includes('.'));
    if(links.length<2)break;
    connect(scene,links[0],links[1]);
    break;
   }
  }
 }
 return scene;
}

function transformMatrix(node,scene){
 const a=node.attrs,zero=[0,0,0],factor=scene.radians?1:Math.PI/180;
 const matrix=new THREE.Matrix4(),temp=new THREE.Matrix4();
 const translate=(key,sign=1)=>{const [x,y,z]=a.get(key)||zero;matrix.multiply(temp.makeTranslation(sign*x,sign*y,sign*z));};
 const rotation=(key,order)=>{const [x,y,z]=a.get(key)||zero;matrix.multiply(temp.makeRotationFromEuler(new THREE.Euler(x*factor,y*factor,z*factor,order)));};
 translate('t');translate('rpt');translate('rp');
 rotation('jo','ZYX');rotation('r',rotations[a.get('ro')?.[0]||0]||'ZYX');rotation('ra','ZYX');
 translate('rp',-1);translate('spt');translate('sp');
 const [xy,xz,yz]=a.get('sh')||zero;
 matrix.multiply(temp.set(1,xy,xz,0,0,1,yz,0,0,0,1,0,0,0,0,1));
 matrix.multiply(temp.makeScale(...(a.get('s')||[1,1,1])));translate('sp',-1);
 return matrix;
}
function geometryFrom(node,faceMaterials,tweaks){
 const positions=[],uvs=[],normalIndices=[],parents=[],sums=[],neighbors=new Map();
 let anyUV=false;const materialIndices=new Map();
 function group(i){while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;}
 function join(a,b){
  const first=group(a),second=group(b);
  if(first!==second){parents[second]=first;sums[first].add(sums[second]);}
 }
 for(const [faceId,face] of node.faces.entries()){
  const firstVertex=normalIndices.length;
  if(!face)throw invalid();
  const rings=face.rings.map(loop=>loop.map(id=>{
   const i=(id>=0?id:-1-id)*3,v=node.edges[i+(id<0?1:0)];
   if(!Number.isSafeInteger(v)||v<0||v*3+2>=node.verts.length)throw invalid();
   const point=new THREE.Vector3().fromArray(node.verts,v*3),move=tweaks.get(v);
   if(move){point.x+=move[0];point.y+=move[1];point.z+=move[2];}return point;
  }));
  const outer=rings[0];if(outer.length<3)throw invalid();
  const normal=new THREE.Vector3();
  for(let i=0;i<outer.length;i++){const a=outer[i],b=outer[(i+1)%outer.length];
   normal.x+=(a.y-b.y)*(a.z+b.z);normal.y+=(a.z-b.z)*(a.x+b.x);normal.z+=(a.x-b.x)*(a.y+b.y);}
  if(!normal.lengthSq())continue;
  const firstCorner=parents.length;
  for(const loop of face.rings){
   const start=parents.length;
   for(let i=0;i<loop.length;i++){parents.push(start+i);sums.push(normal.clone());}
   for(let i=0;i<loop.length;i++){
    const ref=loop[i],edge=ref<0?-1-ref:ref;
    if(!node.edges[edge*3+2])continue;
    const next=start+(i+1)%loop.length;
    const pair=ref<0?[next,start+i]:[start+i,next];
    const prior=neighbors.get(edge);
    if(prior){join(pair[0],prior[0]);join(pair[1],prior[1]);}
    else neighbors.set(edge,pair);
   }
  }
  const ax=Math.abs(normal.x),ay=Math.abs(normal.y),az=Math.abs(normal.z);
  const projected=rings.map(r=>r.map(p=>ax>=ay&&ax>=az?new THREE.Vector2(p.y,p.z):ay>=az?new THREE.Vector2(p.z,p.x):new THREE.Vector2(p.x,p.y)));
  const triangles=outer.length===3&&rings.length===1?[[0,1,2]]:THREE.ShapeUtils.triangulateShape(projected[0],projected.slice(1));
  const vertices=rings.flat(),ab=new THREE.Vector3(),ac=new THREE.Vector3();
  for(const tri of triangles){
   const [a,b,c]=tri;
   if(ab.subVectors(vertices[b],vertices[a]).cross(ac.subVectors(vertices[c],vertices[a])).dot(normal)<0)[tri[1],tri[2]]=[c,b];
   for(const index of tri){
    const p=vertices[index];positions.push(p.x,p.y,p.z);normalIndices.push(firstCorner+index);
    const j=face.uv[index]*2;
    if(Number.isSafeInteger(j)&&j>=0&&j+1<node.uv.length){uvs.push(node.uv[j],node.uv[j+1]);anyUV=true;}
    else uvs.push(0,0);
   }
  }
  if(faceMaterials && normalIndices.length>firstVertex){
   const id=faceMaterials[faceId];if(!materialIndices.has(id))materialIndices.set(id,[]);
   const indices=materialIndices.get(id);
   for(let i=firstVertex;i<normalIndices.length;i++)indices.push(i);
  }
 }
 const g=new THREE.BufferGeometry();
 if(materialIndices.size){
  const ordered=[];
  for(const [id,indices] of materialIndices){g.addGroup(ordered.length,indices.length,id);for(const index of indices)ordered.push(index);}
  g.setIndex(ordered);
 }
 g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 if(anyUV)g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
 const normals=new Float32Array(normalIndices.length*3);
 sums.forEach((normal,i)=>{if(parents[i]===i)normal.normalize();});
 normalIndices.forEach((index,i)=>sums[group(index)].toArray(normals,i*3));
 g.setAttribute('normal',new THREE.BufferAttribute(normals,3));return g;
}
async function buildScene(scene,loadTexture){
 const root=new THREE.Group();root.scale.setScalar(scene.scale);
 if(scene.zUp)root.rotation.x=-Math.PI/2;
 let count=0,unresolved=0,remainingGeneratorVertices=2_000_000;const textureCache=new Map(),missing=new Set();
 function parentOf(node){
  if(!node)return root;if(node.object)return node.object;
  const g=new THREE.Group();g.name=node.name;g.matrixAutoUpdate=false;g.matrix.copy(transformMatrix(node,scene));
  g.visible=node.attrs.get('v')!==false;node.object=g;parentOf(node.parent).add(g);return g;
 }
 const materials=new Map();
 async function materialFor(group){
  if(materials.has(group))return materials.get(group);
  const shader=lookup(scene,scene.shaders.get(group));
  const color=shader?.attrs.get('baseColor')||shader?.attrs.get('c');
  const mat=new THREE.MeshStandardMaterial({color:color?new THREE.Color(...color):0xbababa,side:THREE.DoubleSide});
  if(shader){
   mat.name=shader.name;
   const filename=lookup(scene,scene.textures.get(shader.name))?.attrs.get('ftn');
   if(filename){
    if(!textureCache.has(filename))textureCache.set(filename,await loadTexture?.(filename)||null);
    const map=textureCache.get(filename);if(map){mat.map=map;mat.color.set(0xffffff);}else missing.add(filename);
   }
  }
  materials.set(group,mat);return mat;
 }
 for(const node of scene.nodes){
  if(node.type!=='mesh'||node.attrs.get('io')||node.attrs.get('v')===false)continue;
  let visible=true;for(let p=node.parent;p;p=p.parent){if(p.attrs.get('v')===false){visible=false;break;}}
  if(!visible)continue;
  const input=lookup(scene,scene.inputs.get(node.name)||scene.inputs.get(node.path));
  const baked=node.faces.length?node:input?.type==='mesh'&&input.faces.length?input:null;
  const groups=[scene.groups.get(node.name)||scene.groups.get(node.path)];
  let faceMaterials;
  if(baked && node.faceSets.size){
   faceMaterials=new Uint16Array(baked.faces.length);
   for(const [slot,ranges] of node.faceSets){
    const sg=scene.faceGroups.get(node.name+'#'+slot)||scene.faceGroups.get(node.path+'#'+slot);
    if(!sg)continue;
    if(!groups.includes(sg))groups.push(sg);
    const index=groups.indexOf(sg);
    for(const [first,last] of ranges){
     if(first>=0 && first<=last && first<baked.faces.length)faceMaterials.fill(index,first,Math.min(last+1,baked.faces.length));
    }
   }
  }
  const geom=baked?geometryFrom(baked,faceMaterials,node.tweaks):generatorTypes.has(input?.type)?generatedGeometry(input,scene.scale,remainingGeneratorVertices,node.tweaks):null;
  if(!geom){unresolved++;continue;}
  if(!baked)remainingGeneratorVertices-=geom.attributes.position.count;
  if(!geom.attributes.position.count){geom.dispose();continue;}
  const mat=groups.length===1?await materialFor(groups[0]):await Promise.all(groups.map(materialFor));
  const mesh=new THREE.Mesh(geom,mat);mesh.name=node.name;parentOf(node.parent).add(mesh);count++;
 }
 if(!count)throw Error('这个 Maya 场景没有已写入的静态多边形网格，可归档原件或另存带网格的 GLB。');
 if(unresolved)root.userData.unresolvedMeshCount=unresolved;
 if(missing.size)root.userData.missingResources=[...missing];
 return root;
}


// Read Maya IFF's bounded node chunks, never MEL, callback or plug-in payloads.
// Binary numeric transforms use Maya's internal centimeters and radians.
function parseBinary(buffer){
 const bytes=new Uint8Array(buffer),view=new DataView(buffer),decoder=new TextDecoder();
 const scene=newScene();scene.radians=true;
 const text=(start,end)=>decoder.decode(bytes.subarray(start,end));
 const kind=text(0,4),wide=kind==='FOR8',align=wide?8:4,header=wide?16:8;
 if(!['FOR4','FOR8'].includes(kind)||text(header,header+4)!=='Maya')throw invalid();
 const u32=at=>view.getUint32(at),f32=at=>view.getFloat32(at),f64=at=>view.getFloat64(at);
 const zero=(start,end)=>{const n=bytes.indexOf(0,start);if(n<start||n>=end)throw invalid();return n;};
 function readMesh(node,offset,end){
  const take=(size)=>{if(offset+size>end)throw invalid();const start=offset;offset+=size;return start;};
  const uint=()=>u32(take(4));
  function array(read,stride=1){
   const size=uint();if(size%stride||size>LIMIT*12||size>(end-offset)/4)throw invalid();
   const values=new Array(size);
   for(let i=0;i<size;i++)values[i]=read(take(4));
   return values;
  }
  const verts=array(f32,3),edgeWords=array(u32,2),polygon=array(u32);
  if(!verts.every(Number.isFinite))throw invalid();
  const edges=[];
  for(let i=0;i<edgeWords.length;i+=2)edges.push(edgeWords[i]&0x1fffffff,edgeWords[i+1]&0x1fffffff,(edgeWords[i]>>>31)?0:1);
  const faces=[];let face={rings:[],uv:[]},ring=[];
  for(const word of polygon){
   const id=word&0x1fffffff;
   ring.push(word>>>31?-1-id:id);
   if(word&0x60000000){face.rings.push(ring);ring=[];}
   if(word&0x40000000){faces.push(face);face={rings:[],uv:[]};}
  }
  if(ring.length||face.rings.length)throw invalid();
  node.verts=verts;node.edges=edges;node.faces=faces;
  // Following connectivity: explicit normal values, followed by named UV sets.
  array(f32);
  const nSets=uint();if(nSets>32)throw invalid();
  for(let i=0;i<nSets;i++){
   uint();offset=zero(offset,end)+1;
   const values=array(f32,2),indices=array(u32);
   if(i===0&&indices.length===polygon.length){
    node.uv=values;let first=0;
    for(const item of faces){
     const count=item.rings.reduce((n,r)=>n+r.length,0);
     item.uv=indices.slice(first,first+count);first+=count;
    }
   }
  }
 }
 function visit(start,end,group,depth=0){
  if(depth>48)throw invalid();
  const nodeType={...generatorTags,RTFT:'file',XFRM:'transform',JONT:'joint',DMSH:'mesh',RLAM:'lambert',RBLN:'blinn',RPHO:'phong'}[group];
  let node;
  for(let pos=start;pos<end;){
   if(pos+header>end)throw invalid();
   const type=text(pos,pos+4),size=wide?Number(view.getBigUint64(pos+8)):u32(pos+4);
   const data=pos+header,stop=data+size;
   if(!Number.isSafeInteger(size)||stop>end)throw invalid();
   if(type===kind||type===(wide?'LIS8':'LIS4')){
    if(size<4)throw invalid();
    visit(data+4,stop,text(data,data+4),depth+1);
    pos=stop;continue;
   }
   pos=stop+(align-size%align)%align;
   if(nodeType&&type==='CREA'){
    const last=zero(data+1,stop),name=text(data+1,last);
    let parent;
    if((bytes[data]&0x80)===0&&last+1<stop){
     const n=bytes.indexOf(0,last+1);
     if(n>last&&n<stop)parent=text(last+1,n);
    }
    node=addNode(scene,nodeType,name,parent);
   }else if(group==='CONN'&&type==='CWFL'){
    const one=zero(data+1,stop),two=zero(one+1,stop);
    connect(scene,text(data+1,one),text(one+1,two));
   }else if(node&&['MESH','DBL3','FLT3','BOOL','EN16','DBLE','STR ','CMP#','LONG'].includes(type)){
    const n=zero(data,stop),attr=text(data,n),first=n+2;
    if(first>stop)throw invalid();
    if(type==='MESH'&&node.type==='mesh'&&['o','i','outMesh','inMesh'].includes(attr))readMesh(node,first,stop);
    else if(type==='FLT3'&&node.type==='mesh'&&/^pt\[/.test(attr)){
     const values=[];
     for(let pos=first;pos+4<=stop;pos+=4)values.push(f32(pos));
     setAsciiAttr(node,attr,values);
    }
    else if(type==='CMP#'&&attr.endsWith('.gcl')&&faceSlot(attr)){
     let pos=first;
     if(pos+4>stop)throw invalid();
     const nTypes=u32(pos);pos+=4;const ranges=[];
     for(let i=0;i<nTypes;i++){
      if(pos+8>stop)throw invalid();
      if(text(pos,pos+4)!=='CMDF')break;
      const count=u32(pos+4);pos+=8;
      if(count>(stop-pos)/8)throw invalid();
      for(let j=0;j<count;j++,pos+=8)ranges.push([u32(pos),u32(pos+4)]);
     }
     node.faceSets.set(faceSlot(attr),ranges);
    }
    else if(type==='STR ' && node.type==='file' && attr==='ftn')node.attrs.set('ftn',text(first,zero(first,stop)));
    else if(generatorTypes.has(node.type) && generatorAttrs.has(attr) && ['DBLE','BOOL','EN16','LONG'].includes(type)){
     const widths={DBLE:8,BOOL:1,EN16:2,LONG:4};
     if(first+widths[type]>stop)throw invalid();
     node.attrs.set(attr,[type==='DBLE'?f64(first):type==='BOOL'?bytes[first]:type==='EN16'?view.getUint16(first):view.getInt32(first)]);
    }
    else if((vectorAttrs.has(attr)||attr==='ax')&&(type==='DBL3'||type==='FLT3')){
     const width=type==='DBL3'?8:4,read=width===8?f64:f32;
     if(first+3*width>stop)throw invalid();
     node.attrs.set(attr,[read(first),read(first+width),read(first+2*width)]);
    }else if(type==='BOOL'&&(attr==='io'||attr==='v')&&first<stop)node.attrs.set(attr,!!bytes[first]);
    else if(type==='EN16'&&attr==='ro'&&first+2<=stop)node.attrs.set(attr,[view.getUint16(first)]);
   }
  }
 }
 visit(0,bytes.length,'');return scene;
}
export async function readMayaModel(file, loadTexture){
 if(!file?.size||file.size>100*1024*1024)throw Error('Maya 文件大小超过预览范围。');
 const scene=/\.mb$/i.test(file.name)?parseBinary(await file.arrayBuffer()):parseAscii(await file.text());
 return buildScene(scene,loadTexture);
}
