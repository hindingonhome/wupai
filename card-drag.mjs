import {dismissGlass} from './glass-motion.mjs';
import {translate} from './i18n.mjs';

const sourceSelector='.imported-model[data-model-id]';
const holdDelay=340;
const pointerTravel=6;

function scrollingParent(tile) {
  for(let el=tile.parentElement;el;el=el.parentElement){
    if(el.scrollHeight>el.clientHeight+2 && /auto|scroll/.test(getComputedStyle(el).overflowY))return el;
  }
  return null;
}
function edgeSpeed(position,low,high,margin=46) {
  if(position<low || position>high)return 0;
  return Math.max(0,(position-high+margin)/margin)-Math.max(0,(low+margin-position)/margin);
}
function gridId(tile) {
  const grid=tile.closest('.fruit-collection');
  return grid?.id || tile.dataset.collectionId;
}
function dragOverlay(card,rect,shelves) {
  for(const old of document.querySelectorAll('.card-drop-dock.glass-exiting,.card-drag-preview.glass-exiting'))old.remove();
  const preview=document.createElement('div');
  preview.className='card-drag-preview';preview.setAttribute('aria-hidden','true');
  const art=card.querySelector('img,svg'),name=card.querySelector('span');
  if(art)preview.append(art.cloneNode(true));
  const text=document.createElement('span');text.dataset.userContent='';text.textContent=name?.textContent||'';
  preview.append(text);
  const width=Math.min(158,rect.width),height=Math.min(130,rect.height);
  preview.style.width=width+'px';preview.style.height=height+'px';

  const dock=document.createElement('div');dock.className='card-drop-dock';dock.setAttribute('aria-hidden','true');
  let strip=null;
  if(shelves.length>1){
    strip=document.createElement('div');strip.className='card-drop-shelves';
    const label=document.createElement('span');label.className='drop-shelf-caption';label.textContent=translate('移动到');
    for(const shelf of shelves){
      const chip=document.createElement('span');chip.className='card-drop-shelf';
      chip.dataset.dropCollection=shelf.id;chip.dataset.userContent='';chip.textContent=shelf.name;strip.append(chip);
    }
    const row=document.createElement('div');row.className='card-drop-shelf-row';row.append(label,strip);dock.append(row);
  }
  const trash=document.createElement('div');
  trash.className='card-drop-trash';trash.dataset.cardDropzone='delete';
  trash.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 6.5h15M9 6V4h6v2M6.5 7l.8 12a1.6 1.6 0 0 0 1.6 1.5h6.2a1.6 1.6 0 0 0 1.6-1.5l.8-12M10 10v7m4-7v7"/></svg>';
  for(const [state,label] of [['idle','删除'],['over','放开删除']]){
    const text=document.createElement('span');text.className='trash-'+state;text.textContent=translate(label);trash.append(text);
  }
  dock.append(trash);document.body.append(preview,dock);
  return {preview,width,height,dock,strip,trash};
}

// One delegated controller survives card rebuilds and the panel moving between the library and viewer.
export function installCardDrag({host,onReorder,onRemove,onContext,canOrder=()=>true,getShelves=()=>[]}) {
  let gesture=null,renderToken=0,suppressClick=false;
  const controller=new AbortController();
  const listen=(element,type,handler,options={})=>element.addEventListener(type,handler,{...options,signal:controller.signal});

  function clearMark(g){
    if(g.mark){g.mark.el.classList.remove(g.mark.className);g.mark=null;}
    if(g.expandTimer){clearTimeout(g.expandTimer);g.expandTimer=null;}
    g.expandSection=null;
  }
  function mark(g,el,className,section=null){
    if(g.mark?.el===el && g.mark.className===className)return;
    clearMark(g);
    if(!el)return;
    el.classList.add(className);g.mark={el,className};
    if(section && !section.open){
      g.expandSection=section;
      g.expandTimer=setTimeout(()=>{if(gesture===g && g.expandSection===section && section.isConnected)section.open=true;},550);
    }
  }
  function stop(){
    const g=gesture;
    if(!g)return;
    gesture=null;
    clearTimeout(g.holdTimer);clearMark(g);cancelAnimationFrame(renderToken);
    g.tile.classList.remove('drag-ready');
    if(g.held || g.view)suppressClick=true;
    if(g.view){
      g.tile.classList.remove('drag-source');document.body.classList.remove('card-dragging');
      g.view.trash.removeAttribute('data-card-dropzone');
      dismissGlass(g.view.preview);
      dismissGlass(g.view.dock);
      if(g.type==='pointer' && g.card.hasPointerCapture(g.key))g.card.releasePointerCapture(g.key);
    }
  }
  function begin(g){
    if(gesture!==g || !g.tile.isConnected || document.querySelector('dialog[open]')){stop();return;}
    const bounds=g.card.getBoundingClientRect();
    g.view=dragOverlay(g.card,bounds,getShelves());
    g.offsetX=Math.max(0,Math.min(1,(g.startX-bounds.left)/bounds.width))*g.view.width;
    g.offsetY=Math.max(0,Math.min(1,(g.startY-bounds.top)/bounds.height))*g.view.height;
    g.scroller=scrollingParent(g.tile);g.tile.classList.add('drag-source');document.body.classList.add('card-dragging');
    if(g.type==='pointer'){
      try{g.card.setPointerCapture(g.key);}catch{stop();return;}
    }
    g.lastTime=performance.now();paint(g,g.lastTime);
  }
  function start(target,type,key,x,y){
    stop();suppressClick=false;
    const card=target.closest?.(sourceSelector);
    if(!card || !host.contains(card) || card.disabled || document.querySelector('dialog[open]'))return;
    const tile=card.closest('.personal-model');
    if(!tile?.dataset.collectionId)return;
    const g={card,tile,key,type,startX:x,startY:y,x,y,source:{id:card.dataset.modelId,collectionId:tile.dataset.collectionId,gridId:gridId(tile)}};
    gesture=g;
    if(type==='touch')g.holdTimer=setTimeout(()=>{
      if(gesture!==g || !g.tile.isConnected || document.querySelector('dialog[open]')){stop();return;}
      g.held=true;g.tile.classList.add('drag-ready');
    },holdDelay);
  }
  function move(x,y){
    const g=gesture;if(!g)return;
    g.x=x;g.y=y;
    if(!g.view && Math.hypot(x-g.startX,y-g.startY)>=pointerTravel){
      if(g.type==='touch' && !g.held)stop();
      else begin(g);
    }
  }
  function endTarget(g,targetCollectionId,targetGridId){
    const data={...g.source,targetId:null,targetCollectionId,targetGridId,placement:'end'};
    return canOrder(data)?data:null;
  }
  function destination(g){
    const hit=document.elementFromPoint(g.x,g.y);
    if(!hit)return {};
    if(g.view.trash.contains(hit))return {el:g.view.trash,className:'is-over',remove:true};
    const chip=hit.closest('[data-drop-collection]');
    if(chip && g.view.dock.contains(chip)){
      const data=endTarget(g,chip.dataset.dropCollection,null);
      return data?{data,el:chip,className:'is-over'}:{};
    }
    if(!host.contains(hit))return {};
    const section=hit.closest('details.library-section[data-collection-id]');
    if(section && hit.closest('summary,.import-card,.shelf-upload')){
      const data=endTarget(g,section.dataset.collectionId,section.querySelector('.fruit-collection')?.id || section.dataset.collectionId);
      return data?{data,el:section,className:'drag-shelf-over',section}:{};
    }
    const grid=hit.closest('.fruit-collection');
    if(!grid)return {};
    let tile=hit.closest('.personal-model');
    if(!tile){
      // A pointer between grid cells still has an unambiguous nearest card.
      let min=Infinity;
      for(const cell of grid.querySelectorAll(':scope > .personal-model')){
        const r=cell.getBoundingClientRect();
        const dx=Math.max(r.left-g.x,g.x-r.right,0),dy=Math.max(r.top-g.y,g.y-r.bottom,0);
        const distance=dx*dx+dy*dy;
        if(distance<min){tile=cell;min=distance;}
      }
      if(min>28*28)tile=null;
    }
    if(!tile){
      if(!section || grid.querySelector('.personal-model'))return {};
      const data=endTarget(g,section.dataset.collectionId,grid.id||section.dataset.collectionId);
      return data?{data,el:section,className:'drag-shelf-over',section}:{};
    }
    const targetId=tile.querySelector(sourceSelector)?.dataset.modelId;
    if(!targetId || targetId===g.source.id)return {};
    const rect=tile.getBoundingClientRect();
    const placement=g.x<rect.left+rect.width/2?'before':'after';
    const data={...g.source,targetId,targetCollectionId:tile.dataset.collectionId,targetGridId:gridId(tile),placement};
    return canOrder(data)?{data,el:tile,className:'drag-insert-'+placement}:{};
  }
  function position(g,dest){
    const x=g.x-g.offsetX,y=g.y-g.offsetY;
    g.view.preview.style.setProperty('--drag-x',Math.round(x)+'px');
    g.view.preview.style.setProperty('--drag-y',Math.round(y)+'px');
    if(dest.el)mark(g,dest.el,dest.className,dest.section);else if(g.mark)clearMark(g);
  }
  function paint(g,now){
    if(gesture!==g)return;
    if(!g.tile.isConnected || !g.card.getClientRects().length || document.querySelector('dialog[open]')){stop();return;}
    const dest=destination(g);
    position(g,dest);
    const dt=Math.max(0,Math.min(32,now-g.lastTime));
    g.lastTime=now;
    if(g.view.strip){
      const box=g.view.strip.getBoundingClientRect();
      if(g.y>=box.top && g.y<=box.bottom)g.view.strip.scrollLeft+=edgeSpeed(g.x,box.left,box.right,27)*dt*.62;
    }
    if(g.scroller && !dest.el?.closest('.card-drop-dock')){
      const box=g.scroller.getBoundingClientRect();
      if(g.x>=box.left&&g.x<=box.right)g.scroller.scrollTop+=edgeSpeed(g.y,Math.max(0,box.top),Math.min(innerHeight,box.bottom))*dt*.85;
    }
    renderToken=requestAnimationFrame(time=>paint(g,time));
  }
  function release(x,y){
    const g=gesture;if(!g)return;
    g.x=x;g.y=y;
    const valid=g.tile.isConnected && !document.querySelector('dialog[open]');
    const dest=valid && g.view?destination(g):{};
    const openMenu=valid && g.held && !g.view && Math.hypot(x-g.startX,y-g.startY)<pointerTravel;
    stop();
    if(openMenu)onContext?.({id:g.source.id,collectionId:g.source.collectionId,x,y,trigger:g.card});
    else if(dest.remove)onRemove(g.source.id);
    else if(dest.data)onReorder(dest.data);
  }

  listen(host,'pointerdown',e=>{
    if(e.pointerType==='touch')return;
    suppressClick=false;
    if(e.button===0 && e.isPrimary)start(e.target,'pointer',e.pointerId,e.clientX,e.clientY);
  });
  listen(window,'pointermove',e=>{
    // Some touch browsers report small displacements here before the first touchmove.
    if(gesture?.type==='touch' && e.pointerType==='touch' && e.isPrimary)move(e.clientX,e.clientY);
    if(gesture?.type==='pointer' && e.pointerId===gesture.key){move(e.clientX,e.clientY);if(gesture?.view)e.preventDefault();}
  },{passive:false});
  listen(window,'pointerup',e=>{if(gesture?.type==='pointer' && e.pointerId===gesture.key)release(e.clientX,e.clientY);});
  for(const type of ['pointercancel','lostpointercapture'])listen(window,type,e=>{if(gesture?.type==='pointer' && e.pointerId===gesture.key)stop();});
  listen(host,'touchstart',e=>{
    if(e.touches.length!==1){stop();return;}
    const t=e.touches[0];start(e.target,'touch',t.identifier,t.clientX,t.clientY);
  },{passive:true});
  listen(window,'touchmove',e=>{
    if(gesture?.type!=='touch')return;
    const t=e.touches[0];if(e.touches.length!==1 || t.identifier!==gesture.key){stop();return;}
    move(t.clientX,t.clientY);
    if(gesture?.view && e.cancelable)e.preventDefault();
  },{passive:false});
  listen(window,'touchend',e=>{
    if(gesture?.type!=='touch')return;
    const t=Array.from(e.changedTouches).find(t=>t.identifier===gesture.key);
    if(t){if((gesture.view || gesture.held) && e.cancelable)e.preventDefault();release(t.clientX,t.clientY);}
  },{passive:false});
  listen(window,'touchcancel',()=>{if(gesture?.type==='touch')stop();});
  listen(host,'dragstart',e=>{if(e.target.closest(sourceSelector))e.preventDefault();});
  listen(host,'contextmenu',e=>{
    if(gesture?.type==='touch' || gesture?.view){e.preventDefault();e.stopImmediatePropagation();}
  },{capture:true});
  listen(document,'click',e=>{
    if(suppressClick && e.detail>0){suppressClick=false;e.preventDefault();e.stopImmediatePropagation();}
  },{capture:true});
  // Do not suppress the next deliberate press when the browser omits a synthesized click.
  listen(window,'pointerdown',()=>{suppressClick=false;},{capture:true});
  listen(window,'touchstart',e=>{if(e.touches.length>1 && gesture?.type==='touch')stop();},{capture:true,passive:true});
  listen(window,'keydown',e=>{if(e.key==='Escape'&&gesture){stop();e.preventDefault();e.stopImmediatePropagation();}},{capture:true});
  listen(window,'blur',stop);
  listen(document,'visibilitychange',()=>{if(document.hidden)stop();});
  return ()=>{stop();controller.abort();};
}
