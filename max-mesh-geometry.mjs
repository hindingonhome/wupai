import {BufferAttribute,BufferGeometry,ShapeUtils,Vector2} from 'three';

const maxPoints=1000000, maxCorners=3000000;
const invalid=()=>{throw Error('MAX 多边形缓冲格式不受支持或数据不完整。');};
const u32=(v,offset)=>v.getUint32(offset,true);

function arrayCount(view,stride){
  if(!view || view.byteLength<4)invalid();
  const count=u32(view,0);
  if(!count || count>maxPoints || count*stride+4!==view.byteLength)invalid();
  return count;
}

// Stored MNFace diagonal endpoints index the polygon's own corners, including concave polygons.
function triangulate(indices,cuts,points){
  const count=indices.length;
  if(count===3)return [[0,1,2]];
  let pieces=[Array.from({length:count},(_,i)=>i)];
  if(cuts.length){
    for(const [a,b] of cuts){
      const k=pieces.findIndex(p=>p.length>3 && p.includes(a)&&p.includes(b));
      if(k<0)invalid();
      const p=pieces[k],x=Math.min(p.indexOf(a),p.indexOf(b)),y=Math.max(p.indexOf(a),p.indexOf(b));
      if(y-x<=1 || (x===0 && y===p.length-1))invalid();
      pieces.splice(k,1,p.slice(x,y+1),p.slice(y).concat(p.slice(0,x+1)));
    }
    if(pieces.some(p=>p.length!==3))invalid();
    return pieces;
  }
  // Ear clipping needs the projection with the largest non-degenerate area.
  const normal=[0,0,0];
  for(let i=0;i<count;i++){
    const a=indices[i]*3,b=indices[(i+1)%count]*3;
    for(let j=0;j<3;j++)normal[j]+=(points[a+(j+1)%3]-points[b+(j+1)%3])*(points[a+(j+2)%3]+points[b+(j+2)%3]);
  }
  const dominant=normal.map(Math.abs).indexOf(Math.max(...normal.map(Math.abs)));
  return ShapeUtils.triangulateShape(indices.map(i=>new Vector2(points[3*i+(dominant+1)%3],points[3*i+(dominant+2)%3])),[]);
}

export function readMaxGeometry(fields){
  const poly=fields.has(0x0100),pointsView=fields.get(poly?0x100:0x914),faces=fields.get(poly?0x11a:0x912);
  const count=arrayCount(pointsView,poly?16:12),points=new Float32Array(3*count);
  for(let i=0;i<count;i++)for(let j=0;j<3;j++){
    const off=4+i*(poly?16:12)+(poly?4:0)+4*j;
    const value=pointsView.getFloat32(off,true);
    if(!Number.isFinite(value))invalid();
    points[3*i+j]=value;
  }
  if(!faces||faces.byteLength<4)invalid();
  const faceCount=u32(faces,0);
  if(!faceCount || faceCount>maxPoints || (!poly&&faces.byteLength!==4+faceCount*20))invalid();
  const uv=fields.get(poly?0x128:0x916),uvFace=fields.get(poly?0x12b:0x918);
  const textured=Boolean(uv&&uvFace),uvCount=textured?arrayCount(uv,12):0;
  if(textured && !poly && (uvFace.byteLength!==4+faceCount*12 || u32(uvFace,0)!==faceCount))invalid();
  const positions=[],coords=[],indices=[],pairs=new Map();
  let p=4,t=poly?0:4,corners=0;
  for(let f=0;f<faceCount;f++){
    const degree=poly?u32(faces,p):3;
    if(poly)p+=4;
    if(degree<3 || degree>256 || p+4*degree>faces.byteLength || (corners+=degree)>maxCorners)invalid();
    if(textured&&poly){if(u32(uvFace,t)!==degree)invalid();t+=4;}
    const src=[],mapped=[],cuts=[];
    for(let j=0;j<degree;j++){
      const v=u32(faces,p);p+=4;
      if(v>=count)invalid();
      src.push(v);
      let id=v;
      if(textured){
        const u=u32(uvFace,t);t+=4;
        if(u>=uvCount)invalid();
        const key=v*uvCount+u;
        id=pairs.get(key);
        if(id===undefined){
          id=positions.length/3;pairs.set(key,id);
          positions.push(points[3*v],points[3*v+1],points[3*v+2]);
          const x=uv.getFloat32(4+12*u,true),y=uv.getFloat32(8+12*u,true);
          if(!Number.isFinite(x)||!Number.isFinite(y))invalid();
          coords.push(x,1-y);
        }
      }
      mapped.push(id);
    }
    if(poly){
      const flags=faces.getUint16(p,true);p+=2;
      if(flags&~0x39)invalid();
      if(flags&1)p+=4;
      if(flags&8)p+=2;
      if(flags&16)p+=4;
      if(flags&32)for(let k=3;k<degree;k++){cuts.push([u32(faces,p),u32(faces,p+4)]);p+=8;}
    }else p+=8;
    for(const [a,b,c] of triangulate(src,cuts,points))indices.push(mapped[a],mapped[b],mapped[c]);
  }
  if(p!==faces.byteLength || (textured&&t!==uvFace.byteLength) || !indices.length)invalid();
  const geom=new BufferGeometry();
  geom.setAttribute('position',new BufferAttribute(textured?Float32Array.from(positions):points,3));
  geom.setIndex(new BufferAttribute(Uint32Array.from(indices),1));
  if(textured)geom.setAttribute('uv',new BufferAttribute(Float32Array.from(coords),2));
  geom.computeVertexNormals();geom.computeBoundingBox();
  return geom;
}
