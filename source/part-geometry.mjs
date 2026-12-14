import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {partTypes,validatePart} from './part-recipe.mjs';

// Revolve a closed section around Z. Adjacent faces share a position but have
// separate normals at each profile corner to preserve the shoulder of a pin.
function revolve(profile) {
  const positions=[], normals=[], indices=[], segments=64;
  for (let j=0;j<profile.length;j++) {
    const [r0,z0]=profile[j], [r1,z1]=profile[(j+1)%profile.length];
    if (!r0 && !r1) continue;
    const dz=z1-z0, dr=r1-r0, scale=Math.hypot(dz,dr), first=positions.length/3;
    for (let i=0;i<segments;i++) {
      const angle=2*Math.PI*i/segments, c=Math.cos(angle), s=Math.sin(angle);
      positions.push(r0*c,r0*s,z0,r1*c,r1*s,z1);
      normals.push(c*dz/scale,s*dz/scale,-dr/scale,c*dz/scale,s*dz/scale,-dr/scale);
      const a=first+i*2, b=first+((i+1)%segments)*2;
      if (r0) indices.push(a,b,a+1);
      if (r1) indices.push(b,b+1,a+1);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geometry.setIndex(indices);
  return geometry;
}

function slopedBox(p,slider) {
  const geometry=new THREE.BoxGeometry(p.length,p.width,p.height).toNonIndexed();
  const pos=geometry.attributes.position;
  for (let i=0;i<pos.count;i++) {
    const top=pos.getZ(i)>0;
    if (slider) {
      if (top) pos.setY(i,pos.getY(i)*p.topWidth/p.width);
    } else {
      const sign=top ? .5 : -.5;
      pos.setXY(i,pos.getX(i)+sign*p.offsetX,pos.getY(i)+sign*p.offsetY);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Source geometry uses X/Y on the drawing plane, Z as height, in mm.
export function partGeometry(input) {
  const {kind,dimensions:p}=validatePart(input);
  const r=p.diameter/2, h=p.height/2, head=p.head/2;
  switch(kind) {
    case 'box': return new THREE.BoxGeometry(p.length,p.width,p.height);
    case 'roundedBox': return new RoundedBoxGeometry(p.length,p.width,p.height,4,p.radius);
    case 'shearedBox': return slopedBox(p,false);
    case 'slider': return slopedBox(p,true);
    case 'cylinder': return revolve([[0,-h],[r,-h],[r,h],[0,h]]);
    case 'cone': return revolve([[0,-h],[r,-h],[p.topDiameter/2,h],...(p.topDiameter?[[0,h]]:[])]);
    case 'tube': return revolve([[p.bore/2,-h],[r,-h],[r,h],[p.bore/2,h]]);
    case 'insert': return revolve([[p.bore/2,-h],[r,-h],[r,h-p.lip],[head,h-p.lip],[head,h],[p.bore/2,h]]);
    case 'ejectorPin': return revolve([[0,-h],[head,-h],[head,-h+p.lip],[r,-h+p.lip],[r,h],[0,h]]);
    case 'stretchRod': {
      const shoulder=(p.height-2*p.grip)/4;
      return revolve([[0,-h],[head,-h],[head,-h+p.grip],[r,-h+p.grip+shoulder],
        [r,h-p.grip-shoulder],[head,h-p.grip],[head,h],[0,h]]);
    }
    case 'torus': return new THREE.TorusGeometry((p.diameter-p.section)/2,p.section/2,24,64);
    case 'sphere': return new THREE.SphereGeometry(r,64,32);
    case 'pyramid': {
      const geometry=new THREE.ConeGeometry(Math.SQRT1_2,p.height,4,1,false,Math.PI/4)
        .rotateX(Math.PI/2).scale(p.length,p.width,1).toNonIndexed();
      geometry.computeVertexNormals();
      return geometry;
    }
    case 'prism': {
      const geometry=new THREE.CylinderGeometry(r,r,p.height,p.sides).rotateX(Math.PI/2).toNonIndexed();
      geometry.computeVertexNormals();
      return geometry;
    }
  }
}

export async function makePartFile(input,name) {
  const part=validatePart(input), geometry=partGeometry(part);
  // glTF uses metres and Y-up. Keep translation on the node so large centre
  // offsets do not sacrifice the precision of very small vertex coordinates.
  geometry.rotateX(-Math.PI/2).scale(.001,.001,.001);
  const material=new THREE.MeshStandardMaterial({color:0xadb7c0,roughness:.55,metalness:.18});
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name=name||partTypes[part.kind][0];
  mesh.position.set(part.center.x,part.center.z,-part.center.y).multiplyScalar(.001);
  mesh.userData.wupaiMeasurement={version:1,up:'Z',unit:'m'};
  mesh.userData.wupaiPart=part;
  try {
    const bytes=await new GLTFExporter().parseAsync(mesh,{binary:true});
    return new File([bytes],mesh.name.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-')+'.glb',{type:'model/gltf-binary'});
  } finally {
    geometry.dispose();
    material.dispose();
  }
}
