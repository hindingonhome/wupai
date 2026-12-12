import {Vector3} from 'three';
import {defaultPart,fieldBounds,fieldLabels,partTypes,validatePart} from './part-recipe.mjs';
import {makePartFile,partGeometry} from './part-geometry.mjs';
import {UNCATEGORIZED} from './collection-store.mjs';
import {popovers} from './popovers.mjs';

// Draw the same triangles that are written to the GLB. A small orthographic
// canvas keeps input feedback independent of the main WebGL view on mobile.
function drawPart(canvas,part) {
  const geometry=partGeometry(part);
  try {
    const ctx=canvas.getContext('2d'), positions=geometry.attributes.position, index=geometry.index;
    const eye=new Vector3(.8,-1.3,.85).normalize();
    const right=new Vector3().crossVectors(new Vector3(0,0,1),eye).normalize();
    const up=new Vector3().crossVectors(eye,right);
    const light=new Vector3(-.5,-.6,1).normalize();
    const a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3(),edge=new Vector3();
    const projected=[],faces=[];
    let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
    for (let i=0;i<positions.count;i++) {
      a.fromBufferAttribute(positions,i);
      const x=a.dot(right),y=-a.dot(up);
      projected.push([x,y,a.dot(eye)]);
      xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);
    }
    for (let i=0;i<(index?.count??positions.count);i+=3) {
      const ids=index?[index.getX(i),index.getX(i+1),index.getX(i+2)]:[i,i+1,i+2];
      a.fromBufferAttribute(positions,ids[0]);b.fromBufferAttribute(positions,ids[1]);c.fromBufferAttribute(positions,ids[2]);
      normal.crossVectors(b.sub(a),edge.subVectors(c,a)).normalize();
      if (normal.dot(eye)<=0) continue;
      const points=ids.map(id=>projected[id]);
      faces.push({points,depth:points.reduce((n,p)=>n+p[2],0),shade:Math.round(112+79*Math.max(0,normal.dot(light)))});
    }
    faces.sort((a,b)=>a.depth-b.depth);
    const scale=.78*Math.min(canvas.width/(xmax-xmin),canvas.height/(ymax-ymin));
    ctx.clearRect(0,0,canvas.width,canvas.height);
    for (const {points,shade} of faces) {
      ctx.fillStyle=ctx.strokeStyle='rgb('+shade+','+(shade+9)+','+(shade+18)+')';
      ctx.beginPath();
      for (const [i,[x,y]] of points.entries()) {
        const px=canvas.width/2+(x-(xmin+xmax)/2)*scale,py=canvas.height/2+(y-(ymin+ymax)/2)*scale;
        if (i===0) ctx.moveTo(px,py); else ctx.lineTo(px,py);
      }
      ctx.closePath();ctx.fill();ctx.lineWidth=.6;ctx.stroke();
    }
  } finally { geometry.dispose(); }
}

export function initPartEditor({library,preview,status}) {
  const el=id=>document.getElementById(id), form=el('part-form'),kind=el('part-kind'), shelf=el('part-shelf');
  const error=el('part-error'),sketch=el('part-sketch'), save=el('part-save'), edit=el('edit-part');
  let selection=null, target=null, busy=false, openingEditor=false, frame=0;
  let draft=defaultPart(), newShelf=UNCATEGORIZED;
  for (const [key,[name]] of Object.entries(partTypes)) kind.add(new Option(name,key));
  function fields(id,values) {
    const grid=el(id);
    grid.replaceChildren();
    for (const [key,value] of Object.entries(values)) {
      const label=document.createElement('label'),name=document.createElement('span'),input=document.createElement('input');
      const [min,max]=fieldBounds(key);
      name.textContent=fieldLabels[key]||key.toUpperCase();
      input.type='number';input.id='part-'+key;input.name=key;input.required=true;
      input.step=key==='sides'?'1':'any';input.min=min;input.max=max;input.value=value;
      label.append(name,input);grid.append(label);
    }
  }
  function read() {
    const recipe=defaultPart(kind.value);
    for (const values of [recipe.dimensions,recipe.center]) {
      for (const key of Object.keys(values)) values[key]=el('part-'+key).valueAsNumber;
    }
    return validatePart(recipe);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      try {
        const part=read();
        drawPart(sketch,part);
        if (!target) draft=part;
        error.hidden=true;
      } catch (reason) {
        sketch.getContext('2d').clearRect(0,0,sketch.width,sketch.height);
        error.textContent=reason.message;error.hidden=false;
      }
    });
  }
  function populate(part) {
    kind.value=part.kind;
    fields('part-dimensions',part.dimensions);fields('part-center',part.center);
    const shelves=library.store.state.collections;
    shelf.replaceChildren(new Option('未分类',UNCATEGORIZED));
    for (const c of shelves) {
      const option=new Option(c.name,c.id);option.dataset.userContent='';shelf.add(option);
    }
    shelf.value=shelves.some(c=>c.id===newShelf)?newShelf:UNCATEGORIZED;
    el('part-shelf-row').hidden=!!target;
    el('part-heading').textContent=target?'编辑基础件':'新建基础件';
    save.textContent=target?'保存修改':'加入派库';error.hidden=true;refresh();
  }
  kind.onchange=()=>{fields('part-dimensions',defaultPart(kind.value).dimensions);refresh();};
  shelf.onchange=()=>{newShelf=shelf.value;};
  form.addEventListener('input',refresh);
  form.addEventListener('focusin',()=>window.dispatchEvent(new Event('libraryediting')));
  function setSelection(metadata) {
    selection=metadata?.part ? metadata : null;
    edit.hidden=!selection;
  }
  edit.onclick=()=>{
    if (!selection) return;
    target=selection.id?selection:selection.editTarget;
    openingEditor=true;
    try { popovers.open('part');populate(selection.part); } finally { openingEditor=false; }
  };
  function openNew() {
    if (openingEditor) return;
    target=null;populate(draft);
  }
  async function generate(persist) {
    if (busy || !form.reportValidity()) return;
    const editing=target,destination=shelf.value;
    try {
      const part=read();
      const name=editing && editing.name!==partTypes[editing.part.kind][0] ? editing.name : partTypes[part.kind][0];
      busy=true;save.disabled=el('part-preview').disabled=true;error.hidden=true;
      const file=await makePartFile(part,name);
      if (!popovers.isOpen('part')) return;
      if (persist) {
        await library.savePart({file,name,part,target:editing,collectionId:destination});
        if (!editing) draft=defaultPart();
        status(editing?'基础件参数已保存。':'基础件已加入派库。');
      } else {
        await preview(file,{name,part,editTarget:editing});
      }
    } catch (reason) {
      error.textContent=reason.message;error.hidden=false;status(reason.message,true);
    } finally { busy=false;save.disabled=el('part-preview').disabled=false; }
  }
  el('part-preview').onclick=()=>generate(false);
  form.onsubmit=event=>{event.preventDefault();generate(true);};
  return {setSelection,openNew};
}
