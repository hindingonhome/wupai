import {Euler,Matrix4,Quaternion,Vector3} from 'three';
import {readMaxCompoundStream} from './max-cover.mjs';
import {readMaxGeometry} from './max-mesh-geometry.mjs';
import {maxPreviewGLB} from './max-mesh-glb.mjs';

const MiB=1024**2;
const invalid=()=>{throw Error('MAX 工程缺少支持的静态网格或数据布局。');};
// Serialized class IDs are invariant when Max localizes display names.
const classIds=new Map(Object.entries({
  '010000000000000001000000':'Node','020000000000000001000000':'RootNode',
  '8d33f81b98602f1910000000':'Editable Poly','b3104fe40000000010000000':'Editable Mesh',
  '052000000000000008900000':'Position/Rotation/Scale','027e8f118a23eeff0b900000':'Position XYZ',
  '12200000000000000c900000':'Euler XYZ','017c8f118b23eefe0d900000':'ScaleXYZ',
  '072000000000000003900000':'Bezier Float','4002000000000000100c0000':'Bitmap',
  '2f3fbf375c693470000c0000':'VRayMtl'
}));
const utf16=new TextDecoder('utf-16le');
const bytes=v=>new Uint8Array(v.buffer,v.byteOffset,v.byteLength);

async function stream(file,name,limit){
  const raw=await readMaxCompoundStream(file,name,limit);
  if(!raw || raw.byteLength<2 || raw.getUint16(0)!==0x1f8b)return raw;
  const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader=stream.getReader(),parts=[];
  let size=0;
  for(;;){const {value,done}=await reader.read();if(done)break;
    size+=value.byteLength;if(size>limit){await reader.cancel();invalid();}parts.push(value);}
  return new DataView(await new Blob(parts).arrayBuffer());
}
function chunks(v){
  if(!v)return [];
  const result=[];
  for(let offset=0;offset<v.byteLength;){
    const id=v.getUint16(offset,true),word=v.getUint32(offset+2,true),header=word===0?14:6;
    let length=word&0x7fffffff,container=(word>>>31)!==0;
    if(!word){
      const high=v.getUint32(offset+10,true);if(high&0x7fffffff)invalid();
      length=v.getUint32(offset+6,true);container=(high>>>31)!==0;
    }
    if(length<header || length>v.byteLength-offset || result.length>=200000)invalid();
    result.push({id,container,body:new DataView(v.buffer,v.byteOffset+offset+header,length-header)});offset+=length;
  }
  return result;
}
const sub=(fields,id)=>fields.find(x=>x.id===id)?.body;
function references(fields){
  const indexed=sub(fields,0x2035),flat=sub(fields,0x2034),refs=new Map();
  if(indexed){
    if(indexed.byteLength<4 || (indexed.byteLength-4)%8 || indexed.byteLength>MiB)invalid();
    for(let i=4;i<indexed.byteLength;i+=8)refs.set(indexed.getInt32(i,true),indexed.getInt32(i+4,true));
  }else if(flat){
    if(flat.byteLength%4 || flat.byteLength>MiB)invalid();
    for(let i=0;i<flat.byteLength;i+=4)refs.set(i/4,flat.getInt32(i,true));
  }
  return refs;
}
const guid=v=>Array.from(bytes(v).subarray(0,16),b=>b.toString(16).padStart(2,'0')).join('');
function assets(v){
  const result=new Map();
  if(!v)return result;
  let offset=0;
  function string(){
    const count=v.getUint32(offset,true);offset+=4;
    if(count>32767 || offset+2*(count+1)>v.byteLength)invalid();
    const s=utf16.decode(bytes(v).subarray(offset,offset+2*count));offset+=2*(count+1);return s;
  }
  while(offset<v.byteLength){
    if(result.size>8192)invalid();
    const id=guid(new DataView(v.buffer,v.byteOffset+offset,16));offset+=16;
    const type=string(),basename=string().split(/[\\/]/).pop();
    if(type==='Bitmap' && basename && !/[\x00-\x1f:]/.test(basename))result.set(id,basename);
  }
  return result;
}
function baseColor(material,get){
  if(material?.type!=='VRayMtl')return null;
  const params=get(material.refs.get(1));
  const rgb=params?.fields.find(f=>f.id===0x100e && f.body.byteLength===27
    && f.body.getUint16(0,true)===1 && f.body.getUint16(2,true)===2);
  if(!rgb)return null;
  const values=vector(new DataView(rgb.body.buffer,rgb.body.byteOffset+15,12),3);
  return values.every(n=>n>=0 && n<=1)?values:null;
}
function bitmapName(material,get,assetMap){
  if(material?.type!=='VRayMtl')return '';
  const bitmap=get(material.refs.get(7));
  if(bitmap?.type!=='Bitmap')return '';
  const params=get(bitmap.refs.get(1)),prop=sub(params?.fields||[],3);
  if(!prop)return '';
  const asset=sub(chunks(prop),0x1260);
  const id=asset&&sub(chunks(asset),2);
  return id?.byteLength===16?(assetMap.get(guid(id))||''):'';
}
function vector(view,count,fallback){
  if(!view)return fallback;
  if(view.byteLength<count*4)invalid();
  return Array.from({length:count},(_,i)=>{const v=view.getFloat32(i*4,true);if(!Number.isFinite(v))invalid();return v;});
}
function staticFrame(node,get){
  const prs=get(node.refs.get(0));
  if(prs?.type!=='Position/Rotation/Scale')return null;
  function channel(slot,type){
    const ctrl=get(prs.refs.get(slot));
    if(ctrl?.type!==type)return null;
    if(type==='Euler XYZ' && sub(ctrl.fields,0x1003)?.getUint32(0,true)>0)return null;
    const values=[];
    for(let axis=0;axis<3;axis++){
      const key=get(ctrl.refs.get(axis));if(key?.type!=='Bezier Float')return null;
      const value=sub(chunks(sub(key.fields,0x7127)),0x2501)||sub(key.fields,0x2501);if(!value||value.byteLength!==4)return null;
      values.push(vector(value,1)[0]);
    }
    return values;
  }
  function direct(slot,types,id,count){
    const ctrl=get(prs.refs.get(slot));
    if(!ctrl || !types.includes(ctrl.type))return null;
    const value=sub(ctrl.fields,id);
    if(!value||value.byteLength!==count*4)return null;
    return vector(value,count);
  }
  const pos=channel(0,'Position XYZ')||direct(0,['Bezier Position','TCB Position'],0x2503,3);
  const rot=channel(1,'Euler XYZ');
  const packedScale=direct(2,['Bezier Scale','TCB Scale'],0x2505,7);
  const scale=channel(2,'ScaleXYZ')||packedScale?.slice(0,3);
  if(!pos||!rot||!scale)return null;
  const orientation=new Quaternion().setFromEuler(new Euler(...rot,'ZYX'));
  const matrix=new Matrix4().compose(new Vector3(...pos),orientation,new Vector3(1,1,1));
  const basis=packedScale?new Quaternion(...packedScale.slice(3)).normalize():new Quaternion();
  return matrix.multiply(new Matrix4().makeRotationFromQuaternion(basis)).multiply(new Matrix4().makeScale(...scale))
    .multiply(new Matrix4().makeRotationFromQuaternion(basis.invert()));
}
function pivot(node){
  const pos=vector(sub(node.fields,0x96a),3,[0,0,0]),rot=vector(sub(node.fields,0x96b),4,[0,0,0,1]);
  const scale=vector(sub(node.fields,0x96c),7,[1,1,1,0,0,0,1]);
  const orientation=new Quaternion(...scale.slice(3)).normalize(),q=new Quaternion(...rot).normalize();
  return new Matrix4().compose(new Vector3(...pos),q,new Vector3(1,1,1)).multiply(new Matrix4().makeRotationFromQuaternion(orientation))
    .multiply(new Matrix4().makeScale(...scale.slice(0,3))).multiply(new Matrix4().makeRotationFromQuaternion(orientation.invert()));
}
function geometryFields(body){
  const result=new Map();let channel=1;
  for(const field of chunks(body)){
    if([0x124,0x924,0x959].includes(field.id)){channel=field.body.getInt32(0,true);continue;}
    if([0x128,0x12b,0x916,0x918].includes(field.id) && channel!==1)continue;
    result.set(field.id,field.body);
  }
  return result;
}

export async function readMaxMesh(file,resolveTexture){
  if(!file || file.size>512*MiB)invalid();
  const scene=await stream(file,'Scene',128*MiB),directory=await stream(file,'ClassDirectory3',4*MiB);
  if(!scene||!directory)invalid();
  const classNames=chunks(directory).map(entry=>{
    const fields=chunks(entry.body),identity=sub(fields,0x2060),name=sub(fields,0x2042);
    if(identity?.byteLength===16){
      const type=classIds.get(guid(new DataView(identity.buffer,identity.byteOffset+4,12)));
      if(type)return type;
    }
    return name && name.byteLength<=2048?utf16.decode(bytes(name)).replace(/\0+$/,''):'';
  });
  const root=chunks(scene);
  if(root.length!==1 || !root[0].container)invalid();
  const table=chunks(root[0].body),cache=new Map();
  function get(index){
    if(!Number.isInteger(index)||index<0||index>=table.length)return null;
    if(!cache.has(index)){
      const r=table[index],fields=r.container?chunks(r.body):[];
      cache.set(index,{type:classNames[r.id],fields,refs:references(fields)});
    }
    return cache.get(index);
  }
  const transforms=new Map();
  function world(index,ancestors=new Set()){
    if(transforms.has(index))return transforms.get(index);
    const n=get(index);
    if(n?.type==='RootNode')return new Matrix4();
    if(n?.type!=='Node'||ancestors.has(index)||ancestors.size>128)return null;
    ancestors.add(index);
    const parent=sub(n.fields,0x960),base=parent?world(parent.getInt32(0,true),ancestors):new Matrix4(),local=staticFrame(n,get);
    if(!base||!local)return null;
    const result=base.clone().multiply(local);transforms.set(index,result);return result;
  }
  const assetMap=resolveTexture?assets(await stream(file,'FileAssetMetaData2',2*MiB)):new Map();
  const geometries=new Map(),objects=[];
  let vertexBudget=0;
  for(let i=0;i<table.length;i++){
    if(classNames[table[i].id]!=='Node')continue;
    const node=get(i),meshIndex=node.refs.get(1),mesh=get(meshIndex);
    if(!mesh||!['Editable Poly','Editable Mesh','Editable Mesh Object'].includes(mesh.type))continue;
    const parent=world(i);if(!parent)continue;
    if(!geometries.has(meshIndex)){
      const body=sub(mesh.fields,0x8fe);if(!body)continue;
      const geometry=readMaxGeometry(geometryFields(body));
      vertexBudget+=geometry.attributes.position.count;if(vertexBudget>2000000)invalid();geometries.set(meshIndex,geometry);
    }
    if(objects.length>=16384)invalid();
    const title=sub(node.fields,0x962),name=title&&title.byteLength<8192?utf16.decode(bytes(title)).replace(/\0+$/,''):file.name;
    const matrix=new Matrix4().makeRotationX(-Math.PI/2).multiply(parent).multiply(pivot(node));
    const material=get(node.refs.get(3));
    objects.push({name,meshIndex,baseColor:baseColor(material,get),geometry:geometries.get(meshIndex),matrix,texture:bitmapName(material,get,assetMap)});
  }
  if(!objects.length)invalid();
  return maxPreviewGLB(file,objects,resolveTexture);
}
