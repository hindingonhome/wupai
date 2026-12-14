import * as THREE from 'three';

// Only explicit Maya generator -> mesh connections are evaluated. A modeling
// operator after the generator can change topology and needs its evaluated mesh.
export const generatorTags={PCUB:'polyCube',PSPH:'polySphere',PCON:'polyCone',PCYL:'polyCylinder',PMES:'polyPlane',PTOR:'polyTorus'};
export const generatorTypes=new Set(Object.values(generatorTags));
export const generatorAttrs=new Set(['w','h','d','r','sr','sw','sh','sd','sa','sc','ax','rcp','rch','tw','cuv','tx','cs']);

function cubeAtlas(g,w,h,d){
 const {position,normal,uv}=g.attributes;
 for(let i=0;i<position.count;i++){
  const x=position.getX(i)/w+.5,y=position.getY(i)/h+.5,z=position.getZ(i)/d+.5;
  let u=.33+x/3,v;
  if(normal.getZ(i)>.5)v=y/4;
  else if(normal.getZ(i)<-.5)v=(3-y)/4;
  else if(normal.getY(i)>.5)v=(2-z)/4;
  else if(normal.getY(i)<-.5)v=(3+z)/4;
  else {u=normal.getX(i)>.5?(.33+1/3)+(1-z)*(1-.33-1/3):z*.33;v=y/4;}
  uv.setXY(i,u,v);
 }
}

export function generatedGeometry(node,unitScale,budget,tweaks){
 const attrs=node.attrs;
 const scalar=(name,fallback)=>attrs.get(name)?.[0]??fallback;
 const length=(name,cm)=>scalar(name,cm*.01/unitScale);
 const div=(name,fallback,min)=>{
  const n=scalar(name,fallback);
  if(!Number.isInteger(n)||n<min||n>1024)throw Error('Maya 生成节点的细分超出预览范围。');
  return n;
 };
 const type=node.type, w=length('w',1),h=length('h',['polyCylinder','polyCone'].includes(type)?2:1),d=length('d',1);
 const radius=length('r',1), sides=div('sa',20,3);
 if([w,h,d,radius].some(x=>!Number.isFinite(x)||x<=0))throw Error('Maya 生成节点的尺寸无效。');
 let g;
 const checkBudget=n=>{if(n>budget)throw Error('Maya 程序网格总细分超出预览容量。');};
 const cubeIndices=[];
 if(type==='polyCube'){
  const x=div('sw',1,1),y=div('sh',1,1),z=div('sd',1,1);
  if(tweaks.size && (x!==1||y!==1||z!==1))return null;
  checkBudget(2*((x+1)*(y+1)+(y+1)*(z+1)+(z+1)*(x+1)));
  g=new THREE.BoxGeometry(w,h,d,x,y,z);
  if(tweaks.size){
   const pos=g.attributes.position;
   for(let i=0;i<pos.count;i++)cubeIndices.push((pos.getX(i)>0?1:0)+(pos.getZ(i)>0?(pos.getY(i)>0?2:0):(pos.getY(i)>0?4:6)));
  }
  if(scalar('cuv',3)===3)cubeAtlas(g,w,h,d);
 }else if(tweaks.size){return null;
 }else if(type==='polyPlane'){
  checkBudget((div('sw',10,1)+1)*(div('sh',10,1)+1));
  g=new THREE.PlaneGeometry(w,h,div('sw',10,1),div('sh',10,1)).rotateX(-Math.PI/2);
 }else if(type==='polySphere'){
  checkBudget((sides+1)*(div('sh',20,2)+1));
  g=new THREE.SphereGeometry(radius,sides,div('sh',20,2),Math.PI+2*Math.PI/sides);
 }else if(type==='polyTorus'){
  if(scalar('tw',0)!==0)return null;
  checkBudget((sides+1)*(div('sh',20,3)+1));
  const tube=length('sr',.5);
  if(tube<=0)return null;
  g=new THREE.TorusGeometry(radius,tube,div('sh',20,3),sides).rotateX(-Math.PI/2).rotateY(2*Math.PI/sides);
 }else if(type==='polyCylinder'||type==='polyCone'){
  if(scalar('rcp',0))return null;
  checkBudget((sides+1)*(div('sh',1,1)+5));
  g=new THREE.CylinderGeometry(type==='polyCone'?0:radius,radius,h,sides,div('sh',1,1),false,Math.PI/2+2*Math.PI/sides);
 }else return null;
 if(scalar('cuv',1)===0)g.deleteAttribute('uv');
 const direction=new THREE.Vector3(...(attrs.get('ax')||[0,1,0])).normalize();
 if(direction.lengthSq())g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),direction));
 if(cubeIndices.length){
  const pos=g.attributes.position;
  for(let i=0;i<pos.count;i++){
   const delta=tweaks.get(cubeIndices[i]);
   if(delta)pos.setXYZ(i,pos.getX(i)+delta[0],pos.getY(i)+delta[1],pos.getZ(i)+delta[2]);
  }
  g.computeVertexNormals();
 }
 return g;
}
