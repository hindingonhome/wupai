import {Matrix4, Quaternion, Vector3} from 'three';
import {popovers} from './popovers.mjs';

// The renderer converts Z-up modeling coordinates to (X, Z, -Y).
// The front looks along source +Y, and source +Y points up on the top view.
export const standardViews = {
  front:  {label:'正', name:'正视图', normal:[0,0,1],  up:[0,1,0]},
  back:   {label:'后', name:'后视图', normal:[0,0,-1], up:[0,1,0]},
  left:   {label:'左', name:'左视图', normal:[-1,0,0], up:[0,1,0]},
  right:  {label:'右', name:'右视图', normal:[1,0,0],  up:[0,1,0]},
  top:    {label:'顶', name:'顶视图', normal:[0,1,0],  up:[0,0,-1]},
  bottom: {label:'底', name:'底视图', normal:[0,-1,0], up:[0,0,1]}
};

export function initViewCube(viewer) {
  const host=document.getElementById('view-cube');
  const projection=document.createElement('button');
  projection.type='button';projection.id='projection-toggle';
  projection.setAttribute('aria-keyshortcuts','P');
  host.after(projection);
  function syncProjection(){
    const ortho=!!viewer.camera.isOrthographicCamera;
    const mode=ortho?'orthographic':'perspective';
    if(projection.dataset.projection===mode)return;
    projection.dataset.projection=mode;
    projection.textContent=ortho?'正交':'透视';
    projection.dataset.tooltip=ortho?'切换到透视投影':'切换到正交投影';
    projection.title=ortho?'正交投影，切换到透视（小键盘 5 / P）':'透视投影，切换到正交（小键盘 5 / P）';
    projection.setAttribute('aria-label',projection.title);
  }
  syncProjection();
  projection.addEventListener('click',()=>viewer.toggleProjection());
  document.addEventListener('keydown',event=>{
    if(event.code!=='Numpad5' && event.key.toLowerCase()!=='p')return;
    if(event.defaultPrevented||event.repeat||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return;
    if(!viewer.root||viewer.switching||document.body.classList.contains('library-home')||popovers.hasOpen()||document.querySelector('dialog[open]'))return;
    if(event.target.isContentEditable||event.target.closest?.('input,textarea,select,[role=textbox]'))return;
    if(event.target!==document.body && event.target!==document.documentElement && event.target!==projection &&
      !host.contains(event.target) && !viewer.container.contains(event.target))return;
    event.preventDefault();viewer.toggleProjection();
  });
  const body=document.createElement('div');
  body.className='view-cube-body';
  host.append(body);
  let drag, moved=false;
  const labels=[];
  for (const [face,{label,name,normal}] of Object.entries(standardViews)) {
    const button=document.createElement('button');
    button.type='button';button.dataset.viewFace=face;
    button.setAttribute('aria-label',name);button.title=name;
    button.addEventListener('click',event=>{
      if (!event.detail || !moved) viewer.setStandardView(face);
    });
    body.append(button);
    const caption=document.createElement('span');
    caption.className='view-face-name';caption.textContent=label;caption.hidden=true;
    caption.setAttribute('aria-hidden','true');host.append(caption);
    labels.push({caption,normal:new Vector3(...normal)});
  }
  host.addEventListener('pointerdown',e=>{
    if (e.button!==0 || drag) return;
    moved=false;drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    e.target.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove',e=>{
    if (drag?.id!==e.pointerId) return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if (!moved && Math.hypot(dx,dy)<4) return;
    moved=true;drag.x=e.clientX;drag.y=e.clientY;
    viewer.stopSpin();
    viewer.rotateModel(dx,dy,.018);
  });
  const end=e=>{if(drag?.id===e.pointerId)drag=null;};
  host.addEventListener('pointerup',end);host.addEventListener('lostpointercapture',end);
  host.addEventListener('pointercancel',end);
  const orientation=new Quaternion(),matrix=new Matrix4(),flipY=new Matrix4().makeScale(1,-1,1),screenNormal=new Vector3();
  return function syncCube(){
    syncProjection();
    if(!viewer.artifactPivot)return;
    // DOM 3D has the same positive Z as camera space, but a downward Y axis.
    orientation.copy(viewer.camera.quaternion).invert().multiply(viewer.spinPivot.quaternion).multiply(viewer.artifactPivot.quaternion);
    matrix.makeRotationFromQuaternion(orientation).premultiply(flipY).multiply(flipY);
    body.style.transform='matrix3d('+matrix.elements.join(',')+')';
    // Keep the labels readable even on oblique faces. The actual hit surfaces rotate in 3D.
    for (const {caption,normal} of labels) {
      screenNormal.copy(normal).applyQuaternion(orientation);
      caption.hidden=screenNormal.z<.20;
      if(!caption.hidden){
        caption.style.left='calc(50% + var(--half) * '+screenNormal.x+')';
        caption.style.top='calc(50% - var(--half) * '+screenNormal.y+')';
      }
    }
  };
}
