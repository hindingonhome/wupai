// Rebuild a scene from native polygon node records. Original file commands,
// scripting nodes, expressions, external references and plug-in requests
// never enter the Maya process.
const types={
 XFRM:'transform',JOIN:'joint',JONT:'joint',DMSH:'mesh',PCUB:'polyCube',PSPH:'polySphere',PCON:'polyCone',PCYL:'polyCylinder',PMES:'polyPlane',PTOR:'polyTorus',
 PBVL:'polyBevel',PBV2:'polyBevel2',PBV3:'polyBevel3',PEXF:'polyExtrudeFace',PEXE:'polyExtrudeEdge',PEXV:'polyExtrudeVertex',PSMF:'polySmoothFace',PMVE:'polyMergeVert',PMEE:'polyMergeEdge',
 PDEE:'polyDelEdge',PDEF:'polyDelFacet',PSPL:'polySplit',PSPR:'polySplitRing',PUNI:'polyUnite',PBOP:'polyBoolOp',PCVB:'polyCBoolOp',PMIR:'polyMirror',PCHI:'polyChipOff',PNOR:'polyNormal',PSOE:'polySoftEdge',PTWK:'polyTweak',GRPP:'groupParts',GPID:'groupId',SHAD:'shadingEngine',RLAM:'lambert',RBLN:'blinn',RPHO:'phong'
};
const nativeTypes=new Set(Object.values(types));
const attribute=/^\.[a-zA-Z_][a-zA-Z_0-9.:\[\]-]*$/;
const nodeName=/^[\p{L}\p{N}_:|]+$/u;
const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const tokens=new Set(['matrix','double3','double2','float3','float2','polyFaces','componentList','mesh','pointArray','doubleArray','Int32Array','vectorArray','v','vn','vt','e','f','h','mu','mf','mh','mc','fc','smooth','hard','yes','no','on','off','true','false']);
const attrs=new Set(['DBLE','DBL2','DBL3','FLT2','FLT3','FLGS','BOOL','EN16','LONG','MESH','MATR','CMP#']);
const okPlug=(plug,known)=>{
 const i=plug.indexOf('.');
 return i>0 && known.has(plug.slice(0,i)) && attribute.test(plug.slice(i));
};
function supportedLink(source,destination,known){
 if(!okPlug(destination,known))return false;
 if(okPlug(source,known))return true;
 if(/\.(?:i|inMesh|ip|inputGeometry|inputPolymesh)(?:$|\[)/.test(destination))throw Error('这个 Maya 建模链依赖未支持的节点。可关联已烘焙的网格。');
 return false;
}
function register(known,name){
 known.add(name);known.add(name.replace(/^\|/,'').split('|').pop());
}
const invalid=()=>Error('Maya 文件结构无效或超过可读取范围。');
function* commands(text){
 let start=0,quote=false,comment=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(comment){if(c==='\n'){comment=false;start=i+1;}continue;}
  if(quote&&c==='\\'){i++;continue;}
  if(c==='"'){quote=!quote;continue;}
  if(!quote&&c==='/'&&text[i+1]==='/'&&!text.slice(start,i).trim()){comment=true;continue;}
  if(!quote&&c===';'){yield text.slice(start,i).trim();start=i+1;}
 }
}
function ascii(data){
 const out=['//Maya ASCII 2020 scene','requires maya "2020";'], links=[],known=new Set([':initialShadingGroup','initialShadingGroup']);
 let active=false;
 for(const cmd of commands(data.toString('utf8'))){
  if(!/^(createNode|currentUnit|setAttr|select|connectAttr)\s/.test(cmd))continue;
  const words=cmd.match(/"(?:[^"\\]|\\.)*"|[^\s]+/g)||[];
  const raw=words.map(s=>s.startsWith('"')?s.slice(1,-1):s);
  const flag=f=>raw.includes(f)?raw[raw.indexOf(f)+1]:null;
  switch(raw[0]){
   case 'createNode':{
    const type=raw[1],name=flag('-n'),parent=flag('-p');
    active=nativeTypes.has(type)&&nodeName.test(name||'')&&(!parent||nodeName.test(parent));
    if(active){register(known,name);out.push('createNode '+type+' -n "'+name+'"'+(parent?' -p "'+parent+'"':'')+';');}
    break;
   }
   case 'select':active=false;break;
   case 'currentUnit':{
    const linear=flag('-l'),angle=flag('-a');
    if(/^(mm|cm|m|km|in|ft|yd|millimeter|centimeter|meter|kilometer|inch|foot|yard)$/.test(linear))out.push('currentUnit -l '+linear+';');
    if(/^(rad|deg|degree|radian)$/.test(angle))out.push('currentUnit -a '+angle+';');
    break;
   }
   case 'setAttr':{
    // Preserve only whitelisted typed numeric literals; do not forward flags,
    // substitutions, escape sequences, scripts or unrecognised string payloads.
    if(!active)break;
    const which=raw.findIndex(arg=>attribute.test(arg));if(which<1)break;
    const rest=raw.slice(which+1);
    const type=rest[0]==='-type'?rest.splice(0,2)[1]:undefined;
    if((type&&!tokens.has(type))||!rest.length||!rest.every(arg=>numeric.test(arg)||tokens.has(arg)||/^(?:f|e|vtx)\[(?:\*|\d+(?::\d+)?)\]$/.test(arg)))break;
    out.push('setAttr "'+raw[which]+'"'+(type?' -type "'+type+'"':'')+' '+rest.map(x=>x.includes('[')?'"'+x+'"':x).join(' ')+';');
    break;
   }
   case 'connectAttr':{
    const pair=raw.slice(1).filter(s=>s.includes('.'));
    if(pair.length===2)links.push({pair,next:raw.includes('-na')});
    break;
   }
  }
 }
 for(const {pair,next} of links)if(supportedLink(pair[0],pair[1],known))out.push('connectAttr "'+pair[0]+'" "'+pair[1]+'"'+(next?' -na':'')+';');
 return Buffer.from(out.join('\n')+'\n');
}

function binary(buf){
 const kind=buf.toString('ascii',0,4),wide=kind==='FOR8',align=wide?8:4,header=wide?16:8;
 if(!['FOR4','FOR8'].includes(kind)||buf.toString('ascii',header,header+4)!=='Maya')throw invalid();
 let count=0;
 const nameAt=(start,end)=>{const zero=buf.indexOf(0,start);if(zero<0||zero>=end)throw invalid();return [buf.toString('utf8',start,zero),zero+1];};
 function* chunks(start,end){
  for(let p=start;p<end;){
   if(p+header>end||++count>2000000)throw invalid();
   const type=buf.toString('ascii',p,p+4),size=wide?Number(buf.readBigUInt64BE(p+8)):buf.readUInt32BE(p+4);
   const a=p+header,b=a+size;
   const group=type===kind||type===(wide?'LIS8':'LIS4');
   const next=group?b:b+(align-size%align)%align;
   if(!Number.isSafeInteger(size)||next>end||(group&&size<4))throw invalid();
   yield {type,a,b,tag:group?buf.toString('ascii',a,a+4):'',raw:buf.subarray(p,next)};
   p=next;
  }
 }
 function group(type,tag,children){
  const body=Buffer.concat([Buffer.from(tag),...children]),h=Buffer.alloc(header);h.write(type);
  if(wide)h.writeBigUInt64BE(BigInt(body.length),8);else h.writeUInt32BE(body.length,4);
  return Buffer.concat([h,body]);
 }
 const root=[...chunks(0,buf.length)];
 if(root.length!==1 || root[0].tag!=='Maya')throw invalid();
 const content=[], connections=[],known=new Set([':initialShadingGroup','initialShadingGroup']);
 for(const node of chunks(root[0].a+4,root[0].b)){
  if(node.tag==='HEAD'){
   const kept=[];
   for(const item of chunks(node.a+4,node.b))if(['VERS','LUNI','AUNI','TUNI'].includes(item.type)&&/^[a-zA-Z0-9.]+$/.test(buf.toString('ascii',item.a,item.b)))kept.push(item.raw);
   if(kept.length)content.push(group(node.type,'HEAD',kept));
  }else if(Object.hasOwn(types,node.tag)){
   const kept=[];let valid=false;
   for(const item of chunks(node.a+4,node.b)){
    if(item.type==='CREA'){
     const [name,pos]=nameAt(item.a+1,item.b);if(!nodeName.test(name))throw invalid();
     if(!(buf[item.a]&0x80)&&pos<item.b){const [parent]=nameAt(pos,item.b);if(parent&&!nodeName.test(parent))throw invalid();}
     register(known,name);valid=true;kept.push(item.raw);
    }else if(attrs.has(item.type)){
     const [key]=nameAt(item.a,item.b);if(attribute.test('.'+key))kept.push(item.raw);
    }
   }
   if(valid)content.push(group(node.type,node.tag,kept));
  }else if(node.tag==='CONS'){
   for(const linkGroup of chunks(node.a+4,node.b))if(linkGroup.tag==='CONN'){
    for(const item of chunks(linkGroup.a+4,linkGroup.b))if(item.type==='CWFL'){
     const [src,pos]=nameAt(item.a+1,item.b),[dst,end]=nameAt(pos,item.b);
     if(end===item.b&&supportedLink(src,dst,known))connections.push(item.raw);
    }
   }
   if(connections.length)content.push(group(node.type,'CONS',[group(kind,'CONN',connections)]));
  }
 }
 return group(kind,'Maya',content);
}
module.exports={ascii,binary};
