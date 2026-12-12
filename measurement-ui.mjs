import {Raycaster, Vector2, Vector3} from 'three';
import {boxCorners,formatLength,lengthValue} from './measurement-data.mjs';
import {popovers} from './popovers.mjs';
import {translate} from './i18n.mjs';

const NS='http://www.w3.org/2000/svg';
const axes=['x','y','z'];
const edges=axes.map((_,axis)=>Array.from({length:8},(_,i)=>i)
  .filter(i=>!(i&(1<<axis))).map(i=>[i,i|(1<<axis)]));

function svgElement(tag,className) {
  const node=document.createElementNS(NS,tag);
  node.setAttribute('class',className);
  return node;
}

export function initMeasurements(viewer,getLibrary){
  const byId=id=>document.getElementById(id);
  const trigger=byId('measure-toggle'), panel=byId('measure-panel'), chart=byId('measure-extents');
  const picking=byId('measure-picking'), status=byId('measure-status'), again=byId('measure-again');
  const straight=byId('measure-straight'),vertical=byId('measure-vertical');
  const assign=byId('measure-assign'), display=byId('measure-display');
  const svg=svgElement('svg','measurement-overlay');
  svg.setAttribute('aria-hidden','true');
  const frame=svgElement('path','measurement-frame'),line=svgElement('path','measurement-distance');
  const guide=svgElement('path','measurement-guide');
  const markers=[svgElement('circle','measure-point'),svgElement('circle','measure-point')];
  for(const marker of markers)marker.setAttribute('r','4.5');
  svg.append(frame,guide,line,...markers);
  const layers=document.createElement('div');layers.className='measure-layers';layers.setAttribute('aria-hidden','true');
  const labels=Array.from({length:3},()=>{const label=document.createElement('span');label.className='measure-label';return label;});
  layers.append(svg,...labels);layers.hidden=true;viewer.container.append(layers);

  const canvas=viewer.renderer.domElement,ray=new Raycaster(),points=[],unitChoices=new WeakMap();
  const saving=new WeakSet();
  let mode='bounds', source=null, corners=[], size, pointer=null;
  let heightOnly=false, measuredEnd=null, measuredText='';
  const contacts=new Set(),labelSizes=new WeakMap();
  const controls={bounds:byId('measure-bounds'),distance:byId('measure-distance')};
  function record(){
    const key=viewer.currentKind;
    if(!key?.startsWith('custom:'))return;
    return getLibrary()?.previewRecord(key.slice(7),viewer.root?.sourceIdentity);
  }
  function loadUnits(){
    const entry=record();
    const settings=entry?entry.measurementUnits:unitChoices.get(source);
    assign.value=settings?.assign||'';display.value=settings?.display||'mm';
    assign.disabled=display.disabled=saving.has(source);
  }
  function unit(){return source.measurementSpace.metric||assign.value?display.value:'';}
  function number(value){return formatLength(lengthValue(value,source.measurementSpace,assign.value,display.value));}
  function lengthText(value){return number(value)+(unit()?' '+unit():'');}
  function caption(index){const axis=source.measurementSpace.axes[index];return lengthText(size[axis]);}
  function active(){return !panel.hidden && source && viewer.root?.sourceModel===source && !viewer.switching;}

  function sync(){
    straight.setAttribute('aria-pressed',String(!heightOnly));
    vertical.setAttribute('aria-pressed',String(heightOnly));
    labels.forEach(label=>label.hidden=true);
    controls.bounds.setAttribute('aria-pressed',String(mode==='bounds'));
    controls.distance.setAttribute('aria-pressed',String(mode==='distance'));
    chart.hidden=mode!=='bounds';picking.hidden=mode!=='distance';
    byId('measure-assign-row').hidden=source.measurementSpace.metric;
    byId('measure-display-row').hidden=!unit();
    byId('measure-unknown').hidden=!!unit();
    for(const [i,output] of [...chart.querySelectorAll('output')].entries())output.value=caption(i);
    measuredEnd=null;
    if(points.length===2){
      const [a,b]=points;
      // Prepared model coordinates are Y-up, including converted Z-up print and CAD files.
      measuredEnd=heightOnly?new Vector3(a.x,b.y,a.z):b;
      measuredText=lengthText(a.distanceTo(measuredEnd));
      status.textContent=translate(heightOnly?'垂直距离':'距离')+' '+measuredText;
    }else status.textContent=translate(points.length?'点选终点，可转动模型。':'点选表面起点，靠近顶点时会吸附。');
    again.hidden=!points.length;
    canvas.classList.toggle('point-picking',mode==='distance' && points.length<2);
    viewer.dirty=true;
  }
  function close(){
    panel.hidden=layers.hidden=true;
    canvas.classList.remove('point-picking');trigger.setAttribute('aria-expanded','false');
    pointer=null;contacts.clear();source=null;corners=[];points.length=0;
  }
  trigger.onclick=()=>{
    if(!panel.hidden){close();return;}
    source=viewer.root?.sourceModel;if(!source?.measurementBounds)return;
    popovers.closeAll();mode='bounds';heightOnly=false;points.length=0;
    loadUnits();
    corners=boxCorners(source.measurementBounds);size=source.measurementBounds.getSize(new Vector3());
    trigger.setAttribute('aria-expanded','true');panel.hidden=layers.hidden=false;sync();
  };
  for(const [name,button] of Object.entries(controls)){
    button.onclick=()=>{
      mode=name;
      if(name==='distance'){viewer.autoSpin=false;window.dispatchEvent(new Event('spinchange'));}
      sync();
    };
  }
  straight.onclick=()=>{heightOnly=false;sync();};
  vertical.onclick=()=>{heightOnly=true;sync();};
  again.onclick=()=>{points.length=0;sync();};
  assign.onchange=()=>{if(assign.value)display.value=assign.value;unitsChanged();};
  display.onchange=unitsChanged;
  async function unitsChanged(){
    const model=source,settings={assign:assign.value,display:display.value},entry=record();
    sync();
    if(!entry){unitChoices.set(model,settings);return;}
    assign.disabled=display.disabled=true;saving.add(model);
    try{
      await getLibrary().setMeasurementUnit(entry.id,viewer.root.sourceIdentity,settings);
    }finally{
      saving.delete(model);
      if(active() && source===model){loadUnits();sync();}
    }
  }
  window.addEventListener('librarychange',()=>{if(active() && !saving.has(source)){loadUnits();sync();}});
  window.addEventListener('languagechange',()=>{if(active())sync();});
  window.addEventListener('wupai-popover',close);
  document.addEventListener('keydown',e=>{
    if(!e.defaultPrevented && e.key==='Escape' && !panel.hidden){close();trigger.focus();e.preventDefault();}
  });

  function project(world,width,height){
    const p=world.clone().project(viewer.camera);
    return {x:(p.x+1)*width/2,y:(1-p.y)*height/2,visible:p.z>=-1 && p.z<=1};
  }
  function place(label,x,y,text,width,height){
    if(label.textContent!==text){label.textContent=text;labelSizes.delete(label);}
    // Anchor labels inside the viewport even when a long edge is zoomed in.
    label.hidden=x<0||x>width||y<0||y>height;
    if(label.hidden)return;
    let dimensions=labelSizes.get(label);
    if(!dimensions){dimensions=[label.offsetWidth/2+3,label.offsetHeight/2+3];labelSizes.set(label,dimensions);}
    const [dx,dy]=dimensions;
    label.style.left=Math.max(dx,Math.min(width-dx,x))+'px';
    label.style.top=Math.max(dy,Math.min(height-dy,y))+'px';
  }
  function drawBox(width,height){
    const projected=corners.map(p=>project(p.clone().applyMatrix4(source.matrixWorld),width,height));
    const segment=([a,b])=>projected[a].visible && projected[b].visible?'M'+projected[a].x+' '+projected[a].y+'L'+projected[b].x+' '+projected[b].y:'';
    frame.setAttribute('d',edges.flatMap(group=>group.map(segment)).join(' '));
    const occupied=[];
    for(let i=0;i<3;i++){
      const slot=axes.indexOf(source.measurementSpace.axes[i]);
      let best=null,score=-Infinity;
      for(const [a,b] of edges[slot]){
        const p=projected[a],q=projected[b];
        if(!p.visible||!q.visible)continue;
        const x=(p.x+q.x)/2,y=(p.y+q.y)/2;
        const clear=occupied.every(prev=>Math.abs(prev.x-x)>76||Math.abs(prev.y-y)>30);
        const inside=x>36&&x<width-36&&y>20&&y<height-20;
        const rank=(inside?1e4:0)+(clear?1e3:0)+Math.hypot(x-width/2,y-height/2)/2+Math.hypot(q.x-p.x,q.y-p.y)/4;
        if(rank>score){score=rank;best={x,y};}
      }
      if(best){
        occupied.push(best);place(labels[i],best.x,best.y,axes[i].toUpperCase()+' '+caption(i),width,height);
      }else labels[i].hidden=true;
    }
  }
  function update(){
    if(!active())return;
    source.updateWorldMatrix(true,false);
    const width=canvas.clientWidth,height=canvas.clientHeight;
    const box=mode==='bounds';
    frame.style.display=box?'':'none';
    line.setAttribute('d','');
    guide.setAttribute('d','');
    markers.forEach(marker=>marker.style.display='none');
    if(box){drawBox(width,height);return;}
    labels[0].hidden=true;
    const projected=points.map(p=>project(p.clone().applyMatrix4(source.matrixWorld),width,height));
    projected.forEach((p,i)=>{
      if(!p.visible)return;
      markers[i].style.display='';markers[i].setAttribute('cx',p.x);markers[i].setAttribute('cy',p.y);
    });
    if(measuredEnd){
      const [a,b]=projected;
      const end=heightOnly?project(measuredEnd.clone().applyMatrix4(source.matrixWorld),width,height):b;
      if(heightOnly && end.visible && b.visible)guide.setAttribute('d','M'+end.x+' '+end.y+'L'+b.x+' '+b.y);
      if(a.visible && end.visible){
        line.setAttribute('d','M'+a.x+' '+a.y+'L'+end.x+' '+end.y);
        place(labels[0],(a.x+end.x)/2,(a.y+end.y)/2,measuredText,width,height);
      }
    }
  }
  function pick(x,y){
    const rect=canvas.getBoundingClientRect(),relative=new Vector2(x-rect.left,y-rect.top);
    viewer.scene.updateMatrixWorld();viewer.camera.updateMatrixWorld();
    ray.setFromCamera(new Vector2(relative.x/rect.width*2-1,1-relative.y/rect.height*2),viewer.camera);
    const hit=ray.intersectObjects(viewer.meshes,false)[0];
    if(!hit){status.textContent=translate('请点在模型表面。');return;}
    const selected=hit.point.clone();
    let nearest=9;
    for(const key of ['a','b','c']){
      const vertex=hit.object.getVertexPosition(hit.face[key],new Vector3()).applyMatrix4(hit.object.matrixWorld);
      const p=project(vertex,rect.width,rect.height);
      const d=Math.hypot(p.x-relative.x,p.y-relative.y);
      if(p.visible && d<nearest){nearest=d;selected.copy(vertex);}
    }
    points.push(source.worldToLocal(selected));sync();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!active()||mode!=='distance'||points.length===2||e.button!==0)return;
    contacts.add(e.pointerId);
    pointer=contacts.size===1?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
  });
  canvas.addEventListener('pointermove',e=>{
    if(pointer?.id===e.pointerId && Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>5)pointer=null;
  });
  const release=(e,cancelled)=>{
    contacts.delete(e.pointerId);
    if(pointer?.id!==e.pointerId)return;
    const gesture=pointer;pointer=null;
    if(!cancelled && active() && mode==='distance' && Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)<=5)pick(e.clientX,e.clientY);
  };
  canvas.addEventListener('pointerup',e=>release(e,false));
  canvas.addEventListener('pointercancel',e=>release(e,true));
  canvas.addEventListener('lostpointercapture',e=>release(e,true));
  return {update,reset:close};
}
