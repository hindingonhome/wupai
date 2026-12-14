import {BufferAttribute,BufferGeometry,Color,DoubleSide,Group,Mesh,MeshStandardMaterial} from 'three';

// Runs in a short-lived worker. The WASM heap is released after each import.
async function triangulate(event) {
  const {file,extension,wasmBinary}=event.data;
  try {
    const occt=await occtimportjs({wasmBinary});
    const method={step:'ReadStepFile',stp:'ReadStepFile',iges:'ReadIgesFile',igs:'ReadIgesFile',brep:'ReadBrepFile'}[extension];
    const result=occt[method](new Uint8Array(file),{
      linearUnit:'millimeter',linearDeflectionType:'bounding_box_ratio',linearDeflection:0.001,angularDeflection:0.5
    });
    if(!result.success||!result.meshes?.length)throw Error('CAD 文件中没有可三角化的曲面或实体。');
    const transfer=[];
    const meshes=result.meshes.map(mesh=>{
      const position=new Float32Array(mesh.attributes.position.array), index=new Uint32Array(mesh.index.array);
      const normal=mesh.attributes.normal?new Float32Array(mesh.attributes.normal.array):null;
      transfer.push(position.buffer,index.buffer);
      if(normal)transfer.push(normal.buffer);
      // Adjacent faces often have the same color. Emit one draw group per run.
      const colors=[mesh.color||null], groups=[], palette=new Map([[colors[0]?.join(',')||'',0]]);
      let start=0, current=0;
      function change(at,next) {
        if(next===current)return;
        if(at>start)groups.push([start,at-start,current]);
        start=at;current=next;
      }
      let previousEnd=0;
      for(const face of mesh.brep_faces||[]) {
        const at=face.first*3;
        if(at>previousEnd)change(previousEnd,0);
        const color=face.color||mesh.color;
        const key=color?.join(',')||'';
        if(!palette.has(key)){palette.set(key,colors.length);colors.push(color);}
        change(at,palette.get(key));
        previousEnd=(face.last+1)*3;
      }
      if(previousEnd<index.length)change(previousEnd,0);
      if(start<index.length)groups.push([start,index.length-start,current]);
      return {name:mesh.name,position,normal,index,colors,groups};
    });
    self.postMessage({meshes},transfer);
  } catch(error) {
    self.postMessage({error:String(error.message||error)});
  }
}

async function decoderAsset(name) {
  const key='./assets/decoders/'+name;
  const response=await fetch(globalThis.MUSEUM_ASSETS?.[key]||key);
  if(!response.ok)throw Error('无法读取随软件提供的 CAD 解码器。');
  return response;
}

export async function readCadModel(extension,file) {
  const [script,wasmBinary]=await Promise.all([
    decoderAsset('occt-import-js.js').then(r=>r.text()),
    decoderAsset('occt-import-js.wasm').then(r=>r.arrayBuffer())
  ]);
  const source=new Blob([script,'\nself.onmessage=',triangulate.toString(),';'],{type:'text/javascript'});
  const url=URL.createObjectURL(source);
  let worker,timer;
  try {
    worker=new Worker(url);
    const meshes=await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(Error('CAD 曲面细分超时，可保留原件。')),90000);
      worker.onerror=e=>reject(Error(e.message||'CAD 解码器未能启动。'));
      worker.onmessageerror=()=>reject(Error('CAD 网格传输失败。'));
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.meshes);
      worker.postMessage({file,extension,wasmBinary},[file,wasmBinary]);
    });
    const root=new Group();
    root.scale.setScalar(0.001);
    root.rotation.x=-Math.PI/2;
    if(extension==='brep')root.userData.unitNote='BREP 文件未定义长度单位，此处按毫米预览。';
    for(const item of meshes){
      const geometry=new BufferGeometry();
      geometry.setAttribute('position',new BufferAttribute(item.position,3));
      geometry.setIndex(new BufferAttribute(item.index,1));
      if(item.normal)geometry.setAttribute('normal',new BufferAttribute(item.normal,3));
      else geometry.computeVertexNormals();
      const materials=item.colors.map(rgb=>new MeshStandardMaterial({
        color:rgb?new Color().fromArray(rgb):0xffffff,side:DoubleSide
      }));
      if(materials.length>1)for(const group of item.groups)geometry.addGroup(...group);
      const mesh=new Mesh(geometry,materials.length===1?materials[0]:materials);
      mesh.name=item.name||'';
      root.add(mesh);
    }
    return root;
  } finally {
    clearTimeout(timer);
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}
