import {dismissGlass} from './glass-motion.mjs';
import {originalExportName,hasBuiltinProjectReader,sourcePreviewLimit,originalMeshRevision,modelFormat,modelAccept,previewAccept,previewLimit,sourceLimit,isArchive,suggestShelfNames,modelPreviewFile as previewFile,zbrushPreviewType} from './model-formats.mjs';
import {zipSync} from './vendor/package/examples/jsm/libs/fflate.module.js';
import {installCardDrag} from './card-drag.mjs';
import {smartCollections} from './smart-collections.mjs';
import {readMaxMesh} from './max-mesh.mjs';
import {readMaxCover} from './max-cover.mjs';
import {readZBrushCover} from './zbrush-preview.mjs';
import {popovers} from './popovers.mjs';
import {CollectionStore,orderedShelfModels,UNCATEGORIZED,validThumbnail,thumbnailVersion,collectionLimit} from './collection-store.mjs';
import {translate} from './i18n.mjs';
const $=id=>document.getElementById(id);
const dialogFocus=()=>document.activeElement?.closest('.collection-menu')?document.querySelector('.collection-gear[aria-expanded=true]'):document.activeElement;
const restoreDialogFocus=target=>{if(target?.isConnected)target.focus({preventScroll:true});};
const icon=(name)=>{const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML=name==='model'?'<path d="M12 3L21 8V17L12 22L3 17V8Z M3 8L12 13L21 8 M12 13V22"/>':name==='rename'?'<path d="M4 17V21H8L20 9L16 5Z M14 7L18 11"/>':name==='plus'?'<path d="M12 5V19M5 12H19"/>':name==='minus'?'<path d="M5 12H19"/>':name==='open'?'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M9 10V7a4 4 0 0 1 8 0"/>':'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>';return svg;};
export function editDialog(title,fields){return new Promise(resolve=>{const returnFocus=dialogFocus(),dialog=document.createElement('dialog');dialog.className='library-dialog';const form=document.createElement('form');form.method='dialog';const h=document.createElement('h2');h.textContent=translate(title);form.append(h);for(const field of fields){const label=document.createElement('label'),span=document.createElement('span'),input=document.createElement(field.options?'select':field.multiline?'textarea':'input');span.textContent=translate(field.label);input.name=field.key;if(field.options){for(const option of field.options)input.add(new Option(option.name,option.id));}input.value=field.value||'';input.maxLength=field.max||80;input.required=!!field.required;input.dataset.userContent='';label.append(span,input);form.append(label);
  if(field.suggestions?.length){
    const group=document.createElement('div');group.className='shelf-suggestions';group.setAttribute('aria-label','栏目名称推荐');
    for(const name of field.suggestions)group.append(button(name,()=>{input.value=name;input.focus();input.select();}));
    form.append(group);
  }
}const actions=document.createElement('div');actions.className='dialog-actions';const cancel=document.createElement('button'),save=document.createElement('button');cancel.type='button';cancel.textContent=translate('取消');save.textContent=translate('保存');actions.append(cancel,save);form.append(actions);dialog.append(form);document.body.append(dialog);const finish=value=>{dialog.close();dialog.remove();restoreDialogFocus(returnFocus);resolve(value);};cancel.onclick=()=>finish(null);dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null)});form.onsubmit=e=>{e.preventDefault();if(form.reportValidity())finish(Object.fromEntries(new FormData(form)));};window.dispatchEvent(new Event('libraryediting'));dialog.showModal();const first=form.querySelector('input,textarea,select');first?.focus();first?.select?.();});}
function styleBlenderSend(button){
  button.dataset.tooltip='发送到 Blender';
  button.setAttribute('aria-keyshortcuts','Shift+B');
  // A small mesh meets an open bridge and the two bowls of a B.
  button.querySelector('.compact-action-name').innerHTML='<svg viewBox="0 0 28 28" aria-hidden="true" focusable="false"><path d="m2.5 11 5-3 5 3v6l-5 3-5-3z M2.5 11l5 3 5-3 M7.5 14v6 M12.5 14H17 M17 21V7h4a3.5 3.5 0 0 1 0 7h-4 4.5a3.5 3.5 0 0 1 0 7z"/></svg>';
}

function button(text,callback,{symbol,disabled=false}={}){const b=document.createElement('button');b.type='button';if(symbol)b.append(icon(symbol));const label=document.createElement('span');label.textContent=text;b.append(label);b.disabled=disabled;b.onclick=callback;return b;}
export function confirmRemoval(name,count,detail){return new Promise(resolve=>{const returnFocus=dialogFocus(),dialog=document.createElement('dialog');dialog.className='library-dialog confirm-dialog';const title=document.createElement('h2');title.textContent=translate('确认删除');const content=document.createElement('p');content.dataset.userContent='';content.textContent=name;const hint=document.createElement('p');hint.textContent=translate(detail || (count?'栏目及其中的模型将移除，可在首选项中撤销。':'此项将移除，可在首选项中撤销。'));const actions=document.createElement('div');actions.className='dialog-actions';const finish=value=>{dialog.close();dialog.remove();restoreDialogFocus(returnFocus);resolve(value);};const cancel=button(translate('取消'),()=>finish(false)),remove=button(translate('确认删除'),()=>finish(true));remove.className='destructive';actions.append(cancel,remove);dialog.append(title,content,hint,actions);document.body.append(dialog);dialog.addEventListener('cancel',e=>{e.preventDefault();finish(false);});window.dispatchEvent(new Event('libraryediting'));dialog.showModal();cancel.focus();});}
const isZBrushFile = name => /\.(zpr|ztl)$/i.test(name);
const hasDocumentCover = name => isZBrushFile(name) || /\.max$/i.test(name);
const readDocumentCover = file => isZBrushFile(file.name)?readZBrushCover(file):readMaxCover(file);
const resourceExtensions=['mtl','bin','png','jpg','jpeg','webp','bmp'];
const fileExtension=file=>file.name.split('.').pop().toLowerCase();
async function bundleWithResources(model,resources){
  const files=[model,...resources];
  if(files.length>2048 || files.reduce((sum,file)=>sum+file.size,0)>previewLimit)throw Error('模型与材质文件合计超过预览容量。请将整套资源打成 ZIP 导入，保留全部原件。');
  const entries=Object.create(null),names=new Set();
  for(const file of files){
    const path=file.webkitRelativePath||file.name, key=path.toLowerCase();
    if(names.has(key))throw Error('材质包存在重名文件，请保留目录结构打成 ZIP 再导入。');
    names.add(key);entries[path]=new Uint8Array(await file.arrayBuffer());
  }
  return new File([zipSync(entries,{level:0})],model.name.replace(/\.[^.]+$/,'.zip'),{type:'application/zip'});
}
async function readMaxWithLocalImages(file){
  return readMaxMesh(file,filename=>globalThis.wupaiDesktop.readMaxTexture(file,filename));
}
async function matchesSource(first,second){
  if(first.size!==second.size)return false;
  const step=1024*1024;
  for(let i=0;i<first.size;i+=step){
    const [left,right]=await Promise.all([first,second].map(f=>f.slice(i,i+step).arrayBuffer()));
    const other=new Uint8Array(right);
    if(new Uint8Array(left).some((byte,index)=>byte!==other[index]))return false;
  }
  return true;
}
export function createModelImporter({inspectMesh,persist,progress,readMaxPreview}) {
  let pending=Promise.resolve();
  async function importBatch(files,target) {
    const result={imported:0,failed:[]};
    const candidates=files.filter(file=>modelFormat(file.name));
    const resources=files.filter(file=>resourceExtensions.includes(fileExtension(file)));
    const withResources=resources.length && candidates.length===1 && ['max','obj','fbx','gltf','3ds','dae','usd','usda','usdc','ma','mb'].includes(fileExtension(candidates[0])) ? candidates[0] : null;
    const imports=withResources?files.filter(file=>!resources.includes(file)):files;
    for(const [index,file] of imports.entries()){
      try {
        const format=modelFormat(file.name);
        if(!format)throw Error('此文件扩展名未列入模型格式');
        if(!file.size||file.size>sourceLimit)throw Error('原件必须非空，单个文件最大 1 GiB。');
        if(file.name.length>240)throw Error('文件名过长');
        progress?.(index+1,imports.length);
        const name=file.name.replace(/\.[^.]+$/,'').trim().slice(0,120)||file.name;
        const model={id:'m_'+crypto.randomUUID(),filename:file.name,name,blob:file,description:''};
        const bundled=file===withResources?await bundleWithResources(file,resources):null;
        model.archivedOnly=!format.preview || file.size>sourcePreviewLimit(file.name);
        if (!model.archivedOnly) {
          if(hasBuiltinProjectReader(file.name))model.originalMeshVersion=originalMeshRevision;
          try {
            const generated=format.ext==='max' && !bundled && readMaxPreview ? await readMaxPreview(file) : null;
            const source=generated||bundled||file;
            const preview = await inspectMesh(source,info=>{model.catalog=info;});
            if(source!==file)model.companion={filename:source.name,blob:source};
            if(generated)model.generatedPreview=true;
            if (validThumbnail(preview)) model.thumbnail = preview;
          } catch (error) {
            if(bundled){model.filename=bundled.name;model.blob=bundled;model.archivedOnly=true;}
            else if (hasBuiltinProjectReader(file.name) || ['3dm','ma','mb','fbx','goz','zip','usd','usda','usdc','usdz','3mf','dae','step','stp','iges','igs','brep'].includes(format.ext)) model.archivedOnly=true;
            else throw error;
            model.previewIssue=String(error.message||'网格无法读取').slice(0,240);
          }
        }
        if(model.archivedOnly && hasDocumentCover(file.name)) {
          try { model.thumbnail = await readDocumentCover(file); } catch { /* Retain the original if the cover is damaged. */ }
        }
        await persist(target,model);
        result.imported++;
      }catch(error){result.failed.push({filename:file.name,reason:error.message});}
    }
    return result;
  }
  return (fileList,target=UNCATEGORIZED)=>{
    const files=Array.from(fileList||[]);
    const task=pending.then(()=>importBatch(files,target));
    pending=task.catch(()=>{});
    return task;
  };
}

export async function initCollectionUI({loadModel,inspectMesh,selectDefault,status,sendFile,download}){
 const store=new CollectionStore();
 let ready=false,opening=null,readError='',currentId=null,cacheWrite=null;
 async function readLibrary(){
   try{await store.open();ready=true;readError='';}
   catch(error){
     const reasons={
       UnknownError:'派库暂时无法读取。若其他物派窗口正在使用它，请先关闭，再重试。',
       AbortError:'派库读取中断，请重试。',
       InvalidStateError:'派库连接已中断，请重试。',
       SecurityError:'当前环境限制了本地存储，请允许存储权限后重试。',
       NotAllowedError:'当前环境限制了本地存储，请允许存储权限后重试。',
       QuotaExceededError:'本机存储空间不足，请释放空间后重试。',
       VersionError:'这份派库由更新版本创建，请使用较新版物派打开。'
     };
     readError=reasons[error.name] || (error.name==='LibraryBlocked'?error.message:'派库读取失败：'+error.message);
     console.warn('Wupai library open failed',error.name,error.message);
     throw new Error(readError,{cause:error});
   }
 }
 try{await readLibrary();}catch(error){status(error.message,true);}
 async function ensureReady(){
   if(ready)return;
   opening??=readLibrary().finally(()=>{opening=null;render();});
   await opening;
 }
 const message=(text,error=false)=>{if($('library-message'))$('library-message').textContent=text;status(text,error);};
 async function change(action,text){
   if(!ready)await ensureReady();
   if(cacheWrite)await cacheWrite.catch(()=>{});
   const previous=store.state.models.find(m=>m.id===currentId);
   window.dispatchEvent(new Event('beforelibrarychange'));
   await action();
   if(currentId && currentId===previous?.id && !store.state.models.some(m=>m.id===currentId&&m.blob===previous.blob)){currentId=null;await selectDefault();}
   const current=store.state.models.find(m=>m.id===currentId);
   if(current){
     for(const id of ['object-title','caption-name'])if($(id))$(id).textContent=current.name;
     if($('object-description'))$('object-description').textContent=current.description;
     if($('artifact-info'))$('artifact-info').hidden=!current.description.trim();
   }
   render();message(text);window.dispatchEvent(new Event('librarychange'));
 }
 async function run(action,text='已保存，可撤销。'){
   try{await change(action,text);return true;}catch(error){message(error.message,true);return false;}
 }
 async function removeImported(model){
   if(!await confirmRemoval(model.name,false,'将从素材库和所有精选集中移除这件模型。磁盘原文件会保留，本次会话可在首选项中撤销。'))return false;
   const removed=await run(()=>store.removeModel(model.id,{confirmedSource:model.blob}),'模型已移除，可在首选项中撤销。');
   if(removed)$('library-search').focus({preventScroll:true});
   return removed;
 }
 async function openPreview(model){
   if(await loadModel(previewFile(model),model.collectionId,model)){currentId=model.id;render();}
 }
 function insertArchiveCover(dialog,model){
   if(model.companion || !model.thumbnail || !hasDocumentCover(model.filename) || dialog.querySelector('.archive-cover'))return;
   const cover=previewFor(model);cover.className='archive-cover';cover.alt='工程内保存的封面';
   dialog.querySelector('.archive-meta')?.after(cover);
 }
 const converting=new Map();
 function showArchive(model,autoRead=false){
   const origin=document.activeElement, dialog=document.createElement('dialog');dialog.className='library-dialog archive-details';dialog.dataset.sourceId=model.id;
   const title=document.createElement('h2');title.textContent=model.name;
   const meta=document.createElement('p');meta.className='archive-meta';meta.textContent=modelFormat(model.filename).label+' · '+(model.blob.size/1024**2).toFixed(2)+' MiB';
   const info=document.createElement('p');info.textContent=model.previewIssue && !model.companion ? '原件已保存。'+model.previewIssue : model.companion?'已关联预览：'+model.companion.filename:'已保存原文件。关联一份同作品的通用模型，即可预览、导出 GLB 和发送到 Blender。';
   const actions=document.createElement('div');actions.className='dialog-actions';
   function close(){dialog.close();dialog.remove();if(origin?.isConnected)origin.focus();}
   const picker=document.createElement('input');picker.type='file';picker.accept=previewAccept;picker.hidden=true;
   picker.onchange=async()=>{
     const file=picker.files[0];if(!file)return;
     if(file.size>previewLimit){info.textContent='关联的预览应小于 100 MiB';return;}
     const attach=actions.querySelector('[data-attach]');attach.disabled=true;
     try{
       let catalog;const thumb=await inspectMesh(file,info=>{catalog=info;});
       if(await run(()=>store.attachPreview(model.id,file,validThumbnail(thumb)?thumb:undefined,false,catalog),'已关联预览，可撤销。'))close();
     }catch(error){info.textContent=error.message;}finally{attach.disabled=false;}
   };
   const converter=globalThis.wupaiDesktop;
   const ext=modelFormat(model.filename).ext;
   const isZBrush=isZBrushFile(model.filename),isMaya=ext==='ma'||ext==='mb';
   const readers={
     blend:{check:converter?.checkBlendReader,read:converter?.convertBlend,limit:256},
     max:{check:converter?.checkMaxReader,read:converter?.convertMax,limit:256}
   };
   const repairMax=ext==='max' && typeof converter?.readMaxTexture==='function' && (model.generatedPreview || !isArchive(model));
   const reader=isZBrush?{check:converter?.checkZBrush,read:converter?.convertZBrush,limit:512}:isMaya?{check:converter?.checkMayaReader,read:converter?.convertMaya,limit:100}:readers[ext];
   if(reader?.read && (!model.companion || (!isZBrush && !isMaya && model.generatedPreview))){
     const originalPicker=document.createElement('input');
     originalPicker.type='file';originalPicker.accept='.'+ext;originalPicker.hidden=true;originalPicker.dataset.sourcePicker='';
     originalPicker.onchange=()=>{const file=originalPicker.files[0];originalPicker.value='';if(file)readNative(file);};
     const open=(model.companion || repairMax)?button('从原文件夹补读贴图',()=>originalPicker.click()):button(isZBrush?'使用本机 ZBrush 读取':isMaya?'使用本机 Maya 补读':'使用本机 Blender 读取',()=>readNative());
     if(model.companion || repairMax){open.title='选择原来的工程文件，物派将重新查找同目录的颜色贴图。';actions.append(originalPicker);}
     open.className='native-open';actions.append(open);
     async function convert(reference){
       const limit=reader.limit;
       if(model.blob.size>limit*1024**2)throw Error('工程三维读取上限为 '+limit+' MiB。可以关联同作品的通用模型。');
       let file;
       if(repairMax && reference){
         if(!await matchesSource(model.blob,reference))throw Error('请选择入库时的同一份 MAX 原件。');
         file=await readMaxWithLocalImages(reference);
       }else{
         const source=await model.blob.arrayBuffer();
         const bytes=isZBrush||isMaya?await reader.read(ext,source):await reader.read(source,reference || (model.blob instanceof File?model.blob:undefined),!!reference);
         file=new File([bytes],model.filename.replace(/\.[^.]+$/i,isZBrush?'.zip':isMaya?'.ma':'.glb'),{type:isZBrush?zbrushPreviewType:isMaya?'application/octet-stream':'model/gltf-binary'});
       }
       let catalog;const thumbnail=await inspectMesh(file,info=>{catalog=info;});
       if(repairMax && reference && !catalog?.textured)throw Error('所选原件旁未找到可读取的颜色贴图。');
       const live=store.state.models.find(m=>m.id===model.id);
       if(!live || live.blob!==model.blob || live.companion?.blob!==model.companion?.blob)throw Error('原件或关联预览已更改。');
       const ok=await run(()=>store.attachPreview(model.id,file,validThumbnail(thumbnail)?thumbnail:undefined,true,catalog),'已读取三维模型。');
       if(!ok)throw Error('三维预览保存失败。');
       return store.state.models.find(m=>m.id===model.id);
     }
     async function readNative(reference){
       if(open.disabled)return;
       open.disabled=true;attach.disabled=true;
       info.textContent=repairMax && reference?'正在读取原件和同目录贴图…':isMaya?'正在用本机 Maya 计算几何和基础色。外部贴图保留在原件及配套文件中。':!isZBrush?'正在用本机 Blender 提取可见模型和颜色贴图。':'正在用本机 ZBrush 读取可见子工具，第一次打开可能需要一些时间。';
       try{
         let job=converting.get(model.id);
         if(!job){job=convert(reference).finally(()=>converting.delete(model.id));converting.set(model.id,job);}
         const updated=await job;
         if(dialog.open && updated){close();await openPreview(updated);}
       }catch(error){if(dialog.open)info.textContent=String(error.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');}
       finally{open.disabled=false;attach.disabled=false;}
     }
     if(autoRead && isMaya && !model.companion && reader.check)reader.check().then(available=>{
       if(!dialog.open)return;
       if(available)readNative();
       else info.textContent=isMaya?'本机未找到可用的 Maya。可关联同一作品的通用网格。':!isZBrush?'本机未找到 Blender。可关联通用模型，或导出工程原件。':'本机未找到 ZBrush 2026 或更新版本。可查看已有封面，或关联通用模型。';
     }).catch(()=>{});
   }
   const attach=button(model.companion?'更换关联预览':'关联预览模型',()=>picker.click());attach.dataset.attach='';
   if(model.companion)actions.append(button('打开关联预览',()=>{close();openPreview(model);}));
   actions.append(attach,button('导出原文件',async()=>{
     const url=URL.createObjectURL(model.blob);
     try{await download(url,originalExportName(model));}catch(error){info.textContent=error.message;}finally{setTimeout(()=>URL.revokeObjectURL(url),3000);}
   }),button('关闭',close));
   dialog.append(title,meta);
   if (!model.companion && model.thumbnail && hasDocumentCover(model.filename)){
     insertArchiveCover(dialog,model);
     info.textContent=model.previewIssue ? '工程封面 · '+model.previewIssue : '已读取工程封面。此工程尚无可用的内置三维预览。';
   }
   if(reader?.read && autoRead && isMaya && !model.companion)info.textContent='正在准备工程的三维预览…';
   if(reader?.read && model.generatedPreview && !isZBrush && !isMaya && model.catalog?.textured===false)
     info.textContent='预览使用基础材质。若原工程另有颜色贴图，可从原文件夹补读。';
   const remove=button('从素材库删除',async()=>{if(await removeImported(model))close();});
   remove.className='archive-remove';actions.prepend(remove);
   dialog.append(info,picker,actions);document.body.append(dialog);
   dialog.addEventListener('cancel',e=>{e.preventDefault();close();});dialog.showModal();
 }
 const projectInspections=new WeakMap();
 function needsOriginalInspection(model){
   return model.archivedOnly && !model.companion && hasBuiltinProjectReader(model.filename)
     && model.blob.size<=sourcePreviewLimit(model.filename) && model.originalMeshVersion!==originalMeshRevision;
 }
 function inspectOriginal(model){
   const existing=projectInspections.get(model.blob);
   if(existing)return existing;
   const job=(async()=>{
     let catalog,thumbnail,issue;
     try{thumbnail=await inspectMesh(previewFile(model),data=>{catalog=data;});}
     catch(error){issue=String(error.message||error).slice(0,240);}
     if(cacheWrite)await cacheWrite.catch(()=>{});
     cacheWrite=store.cacheOriginalInspection(model.id,model.blob,{catalog,thumbnail,issue});
     try{if(await cacheWrite)render();}finally{cacheWrite=null;}
     return !issue;
   })().finally(()=>projectInspections.delete(model.blob));
   projectInspections.set(model.blob,job);return job;
 }
 let cardRequest=0;
 async function choose(model){
   const request=++cardRequest;
   if(needsOriginalInspection(model)){
     message('正在读取模型网格…');
     try{
       const readable=await inspectOriginal(model);
       const live=store.state.models.find(item=>item.id===model.id);
       if(request!==cardRequest || !live || live.blob!==model.blob)return;
       model=live;
       if(readable){await openPreview(model);return;}
     }catch(error){message(error.message,true);return;}
   }
   if(isArchive(model) && !(model.generatedPreview && model.companion))showArchive(model);
   else await openPreview(model);
 }

 // Prioritize cards on screen, then index the remaining older imports during idle time.
 const triedCovers=new WeakSet();
 let refreshScheduled=false;
 function scheduleCovers(){
   if(refreshScheduled || !ready)return;
   const pending=Array.from(document.querySelectorAll('.imported-model[data-model-id]'),el=>el.dataset.modelId);
   const visible=new Set(pending);
   const needsIndex=model=>{
     const source=model.companion||model;
     const retryMaya=model.archivedOnly && !model.companion && /\.m[ab]$/i.test(model.filename);
     if(needsOriginalInspection(model))return !triedCovers.has(source.blob);
     return (model.thumbnailVersion!==thumbnailVersion || retryMaya) && !triedCovers.has(source.blob)
       && ((modelFormat(source.filename)?.preview && source.blob.size<=sourcePreviewLimit(source.filename)) || hasDocumentCover(source.filename));
   };
   const candidate=store.state.models.find(model=>visible.has(model.id) && needsIndex(model)) || store.state.models.find(needsIndex);
   if(!candidate)return;
   refreshScheduled=true;
   const refresh=async()=>{
     const source=candidate.companion||candidate;
     try{
       if(store.busy)return;
       triedCovers.add(source.blob);
       if(needsOriginalInspection(candidate)){await inspectOriginal(candidate);return;}
       const file=previewFile(candidate), coverOnly=isArchive(candidate) && hasDocumentCover(source.filename);
       let catalog;const thumb=await (coverOnly?readDocumentCover(file):inspectMesh(file,info=>{catalog=info;}));
       if(!validThumbnail(thumb))return;
       if(store.busy){triedCovers.delete(source.blob);return;}
       cacheWrite=store.cacheThumbnail(candidate.id,source.blob,thumb,!coverOnly,catalog);
       if(await cacheWrite){
         const updated=store.state.models.find(item=>item.id===candidate.id);
         if(updated && coverOnly){
           const dialog=document.querySelector('dialog.archive-details[open]');
           if(dialog?.dataset.sourceId===updated.id)insertArchiveCover(dialog,updated);
         }
         if(updated && (isArchive(candidate)!==isArchive(updated) || (coverOnly && !candidate.thumbnail)))render();
         else if(updated){
           const tile=document.querySelector('[data-model-id="'+candidate.id+'"]');
           tile?.querySelector('.stored-preview,.model-preview')?.replaceWith(previewFor(updated));
           if(selectedAlbum)render();else refreshAlbums();
           releaseUnusedPreviews();
         }
       }
     }catch{ /* Keep the existing card when the source cannot be decoded. */ }
     finally{cacheWrite=null;refreshScheduled=false;scheduleCovers();}
   };
   if(window.requestIdleCallback)window.requestIdleCallback(refresh,{timeout:1400});
   else setTimeout(refresh,120);
 }
 function releaseUnusedPreviews(){
   const used=new Set(store.state.models.map(m=>m.thumbnail));
   for(const [blob,url] of previewURLs)if(!used.has(blob)){URL.revokeObjectURL(url);previewURLs.delete(blob);}
 }
 const modelPages=new Map(),managementPages=new Map(),previewURLs=new Map();
 function previewFor(model){
   const fallback=()=>{const shape=icon('model');shape.classList.add('model-preview');return shape;};
   if(!model.thumbnail)return fallback();
   let url=previewURLs.get(model.thumbnail);
   if(!url){url=URL.createObjectURL(model.thumbnail);previewURLs.set(model.thumbnail,url);}
   const image=document.createElement('img');
   image.src=url;image.alt='';image.className='stored-preview';image.loading='lazy';
   image.addEventListener('error',()=>image.replaceWith(fallback()),{once:true});
   return image;
 }
 async function move(model){
   const shelves=[{id:UNCATEGORIZED,name:translate('未分类')},...store.state.collections];
   const dest=await editDialog('移动模型',[{key:'collectionId',label:'目标栏目',value:model.collectionId,options:shelves}]);
   if(dest&&dest.collectionId!==model.collectionId)await run(()=>store.moveModel(model.id,dest.collectionId),'模型已移动，可撤销。');
 }
 let cardMenu=null;
 function canSend(model){
   return typeof sendFile==='function' && !!globalThis.wupaiDesktop?.sendToBlender && (!isArchive(model)||!!model.companion);
 }
 async function sendCard(model){
   try{await sendFile(previewFile(model),model.name,model.renamed);}
   catch(error){message(error.message,true);}
 }
 function nudge(model,delta){
   const ordered=orderedShelfModels(store.state.models,model.collectionId);
   const neighbor=ordered[ordered.findIndex(m=>m.id===model.id)+delta];
   if(!neighbor)return;
   return run(()=>store.placeModel({id:model.id,collectionId:model.collectionId,targetCollectionId:model.collectionId,targetId:neighbor.id,
     placement:delta<0?'before':'after'}),'顺序已保存。').then(()=>document.querySelector('[data-model-id="'+model.id+'"]')?.focus({preventScroll:true}));
 }
 function openCardMenu(id,origin){
   const model=store.state.models.find(m=>m.id===id);
   const trigger=origin?.closest('.imported-model')||document.querySelector('[data-model-id="'+id+'"]');
   if(!model || !trigger)return;
   popovers.close('card-menu');
   const popup=document.createElement('div');popup.id='card-context-menu';popup.className='model-context-menu';
   popup.setAttribute('role','menu');popup.setAttribute('aria-label',translate('模型操作')+' · '+model.name);
   const ordered=orderedShelfModels(store.state.models,model.collectionId),at=ordered.indexOf(model);
   function item(label,shortLabel,action,disabled=false){
     const option=button(translate(label),()=>{popovers.close('card-menu',{restoreFocus:true});action();},{disabled});
     const compact=document.createElement('span');
     compact.className='compact-action-name';compact.textContent=translate(shortLabel);
     option.append(compact);
     option.setAttribute('role','menuitem');
     option.setAttribute('aria-label',translate(label));
     popup.append(option);return option;
   }
   if(ordered.length>1){
     item('前移一位','前移',()=>nudge(model,-1),at===0);
     item('后移一位','后移',()=>nudge(model,1),at===ordered.length-1);
   }
   if(canSend(model)){
     const send=item('发送到 Blender','Blender',()=>sendCard(model));
     send.dataset.sendBlender='';styleBlenderSend(send);
   }
   if(store.state.collections.length)item('移到其他派…','移动',()=>move(model));
   const remove=item('从素材库删除','删除',()=>removeImported(model));
   remove.className='context-remove';
   popup.onkeydown=event=>{
     if(event.shiftKey && event.key.toLowerCase()==='b' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.repeat && !event.isComposing){
       const send=popup.querySelector('[data-send-blender]');
       if(send){event.preventDefault();send.click();}
       return;
     }
     const options=Array.from(popup.querySelectorAll('button:not(:disabled)')),i=options.indexOf(document.activeElement);
     let next;
     if(event.key==='ArrowDown')next=(i+1)%options.length;
     if(event.key==='ArrowUp')next=(i-1+options.length)%options.length;
     if(event.key==='Home')next=0;if(event.key==='End')next=options.length-1;
     if(next!==undefined){event.preventDefault();options[next].focus();}
     if(event.key==='Tab')popovers.close('card-menu',{restoreFocus:true});
   };
   const tile=trigger.closest('.personal-model');
   const listeners=new AbortController();
   let idleTimer;
   function restartIdleTimer(){
     clearTimeout(idleTimer);
     idleTimer=setTimeout(()=>{
       popovers.close('card-menu',{restoreFocus:popup.contains(document.activeElement)});
     },5000);
   }
   tile.querySelector('.model-context-menu.glass-exiting')?.remove();
   trigger.after(popup);
   tile.classList.add('has-card-actions','card-actions-open');
   cardMenu=popup;
   popovers.register('card-menu',{element:popup,trigger,parent:popovers.isOpen('fruit')?'fruit':undefined,hide:()=>{
     clearTimeout(idleTimer);
     listeners.abort();
     tile.classList.remove('card-actions-open');
     popup.removeAttribute('id');
     popup.removeAttribute('role');
     dismissGlass(popup,()=>{
       if(!tile.querySelector('.model-context-menu'))tile.classList.remove('has-card-actions');
     });
     trigger.removeAttribute('aria-controls');
     cardMenu=null;
   }});
   popovers.open('card-menu');
   for(const type of ['pointermove','pointerdown','pointerup','keydown','focusin','wheel','scroll']){
     tile.addEventListener(type,restartIdleTimer,{capture:true,passive:true,signal:listeners.signal});
   }
   popup.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
   restartIdleTimer();
 }
 let lastPointerType='';
 const panel=$('fruit-panel');
 panel.addEventListener('pointerdown',e=>{lastPointerType=e.pointerType;},{capture:true});
 panel.addEventListener('contextmenu',e=>{
   const card=e.target.closest('.imported-model');
   if(!card)return;e.preventDefault();
   if(e.pointerType==='touch'||(!e.pointerType && lastPointerType==='touch'))return;
   openCardMenu(card.dataset.modelId,card);
 });
 panel.addEventListener('keydown',e=>{
   const card=e.target.closest('.imported-model');if(!card)return;
   const model=store.state.models.find(m=>m.id===card.dataset.modelId);if(!model)return;
   if(e.shiftKey && e.key.toLowerCase()==='b' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.repeat && !e.isComposing && canSend(model)){e.preventDefault();void sendCard(model);}
   else if(e.key==='ContextMenu'||(e.shiftKey&&e.key==='F10')){e.preventDefault();openCardMenu(model.id,card);}
   else if(e.key==='Delete'){e.preventDefault();if(!e.repeat)removeImported(model).then(ok=>{if(ok)$('library-search').focus({preventScroll:true});});}
   else if(e.altKey && (e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();nudge(model,e.key==='ArrowLeft'?-1:1);}
 });
 window.addEventListener('resize',()=>popovers.close('card-menu'));
 const search=$('library-search');
 const normalize=s=>s.normalize('NFKC').trim().toLocaleLowerCase();
 let selectedAlbum='',albumSource=null,albums=[],activeAlbum=null,displayedAlbums,displayedSelection;
 const albumBar=$('smart-albums'),albumList=$('smart-album-list'),albumResults=$('smart-results');
 const albumGrid=$('smart-grid'),albumReset=$('clear-smart-album');
 const fileResults=$('file-smart-results');
 const resultCount=$('smart-result-count');
 let filteredAlbumModels=[];
 const shelfName=id=>store.state.collections.find(c=>c.id===id)?.name||translate('未分类');
 const counts=(source,matched,total)=>translate(source).replace('{matched}',matched).replace('{total}',total);
 function matchesModel(model,query){
   return [model.name,model.filename,model.description,...(model.catalog?.names||[])].some(value=>value && normalize(value).includes(query));
 }
 function albumMatches(album,query){
   return query?album.models.filter(model=>matchesModel(model,query)||normalize(shelfName(model.collectionId)).includes(query)):album.models;
 }
 function fileFilteredModels(){
   const records=filteredAlbumModels,album=activeAlbum;
   if(!album || !records.length)return;
   const trigger=dialogFocus(),dialog=document.createElement('dialog');
   dialog.className='library-dialog album-file-dialog';
   dialog.setAttribute('aria-labelledby','album-file-title');
   dialog.innerHTML=`<form>
     <h2 id="album-file-title">整理到派</h2>
     <label><span>目标派</span><select name="target" data-user-content></select></label>
     <label><span>新派名称</span><input name="shelf" maxlength="80" data-user-content></label>
     <p class="micro" role="status"></p>
     <p class="micro">只移动派库中的原件，每件保留一份。可在首选项的派库管理中一次撤销。</p>
     <div class="dialog-actions"><button type="button">取消</button><button type="submit">确认移动</button></div>
   </form>`;
   const form=dialog.querySelector('form'),{target,shelf}=form.elements;
   const summary=form.querySelector('[role=status]'),confirm=form.querySelector('[type=submit]');
   const shelves=store.state.collections;
   for(const c of shelves)target.add(new Option(c.name,c.id));
   if(shelves.length<collectionLimit)target.add(new Option(translate('添加新派'),''));
   target.value=shelves.find(c=>records.some(m=>m.collectionId!==c.id))?.id||'';
   const query=search.value.trim();
   const suggested=album.id==='unsorted'?translate(suggestShelfNames(records,shelves)[0]||''):album.example||translate(album.label);
   const proposed=(query || suggested).slice(0,80);
   shelf.value=shelves.some(c=>normalize(c.name)===normalize(proposed))?'':proposed;
   function update(){
     const create=!target.value;
     shelf.closest('label').hidden=!create;shelf.disabled=!create;shelf.required=create;
     const moving=records.filter(model=>model.collectionId!==target.value).length;
     summary.textContent=counts('当前筛选 {total} 件，将移动其中 {matched} 件。',moving,records.length);
     if(records.length>moving)summary.textContent+=' '+counts('已有 {matched} 件在目标派中。',records.length-moving);
     confirm.disabled=!moving || (create && !shelf.value.trim());
   }
   const close=()=>{dialog.close();dialog.remove();restoreDialogFocus(trigger);};
   target.onchange=update;shelf.oninput=update;
   form.querySelector('[type=button]').onclick=close;
   dialog.oncancel=e=>{e.preventDefault();close();};
   form.onsubmit=async event=>{
     event.preventDefault();
     if(confirm.disabled || !form.reportValidity())return;
     const destination=target.value?{collectionId:target.value}:{name:shelf.value};
     const moved=records.filter(model=>model.collectionId!==target.value).length;
     close();
     const ok=await run(()=>{
       const latest=smartCollections(store.state.models).find(group=>group.id===album.id);
       const matches=latest?albumMatches(latest,normalize(search.value)):[];
       if(matches.length!==records.length || matches.some((m,i)=>m.id!==records[i].id))throw Error('精选结果已更改，请重新确认。');
       return store.fileModels(records,destination);
     },counts('已移动 {matched} 件，可在派库管理中撤销。',moved));
     if(ok && fileResults.hidden)search.focus({preventScroll:true});
   };
   update();document.body.append(dialog);
   window.dispatchEvent(new Event('libraryediting'));dialog.showModal();target.focus();
 }
 fileResults.onclick=fileFilteredModels;
 function setAlbum(id){
   selectedAlbum=selectedAlbum===id?'':id;
   modelPages.clear();render();
   if(selectedAlbum)Array.from(albumList.children).find(el=>el.dataset.album===selectedAlbum)?.focus({preventScroll:true});
   else albumList.querySelector('button')?.focus({preventScroll:true});
 }
 albumReset.onclick=()=>setAlbum(selectedAlbum);
 function refreshAlbums(){
   if(albumSource!==store.state.models){
     albums=smartCollections(store.state.models);
     albumSource=store.state.models;
   }
   activeAlbum=albums.find(a=>a.id===selectedAlbum)||null;
   if(!activeAlbum)selectedAlbum='';
   albumBar.hidden=!albums.length;
   albumReset.hidden=!activeAlbum;
   albumResults.hidden=!activeAlbum;
   if(displayedAlbums===albums && displayedSelection===selectedAlbum)return;
   displayedAlbums=albums;displayedSelection=selectedAlbum;
   const scroll=albumList.scrollLeft;
   albumList.replaceChildren();
   for(const album of albums){
     const card=document.createElement('button');card.type='button';card.className='smart-album';
     card.dataset.album=album.id;card.setAttribute('aria-pressed',String(album===activeAlbum));
     card.title=translate(album.reason);card.onclick=()=>setAlbum(album.id);
     const cover=document.createElement('span');cover.className='album-cover';
     const sample=album.models.find(m=>m.thumbnail)||album.models[0];
     const image=previewFor(sample);image.classList.remove('stored-preview','model-preview');cover.append(image);
     const label=document.createElement('span');label.className='album-name';label.textContent=translate(album.label);
     if(album.example){const example=document.createElement('small');example.textContent=album.example;example.dataset.userContent='';label.append(example);}
     const count=document.createElement('span');count.className='album-count';count.textContent=String(album.models.length);
     card.append(cover,label,count);albumList.append(card);
   }
   albumList.scrollLeft=scroll;
   if(activeAlbum){
     const heading=$('smart-result-title');heading.textContent=translate(activeAlbum.label);
     if(activeAlbum.example){const name=document.createElement('span');name.dataset.userContent='';name.textContent=' · '+activeAlbum.example;heading.append(name);}
     $('smart-result-reason').textContent=translate(activeAlbum.reason);
   }
 }
 function models(host,id,shelfTitle,query,members){
   host.replaceChildren();
   const all=members||orderedShelfModels(store.state.models,id),shelfMatch=normalize(shelfTitle).includes(query);
   if(activeAlbum && !members)return {matches:false,total:all.length};
   const found=members?albumMatches(activeAlbum,query):shelfMatch?all:all.filter(m=>matchesModel(m,query));
   const limit=modelPages.get(id)||24;
   for(const model of found.slice(0,limit)){
     const tile=document.createElement('div');tile.className='personal-model';tile.dataset.collectionId=model.collectionId;
     const select=button(model.name,()=>{const latest=store.state.models.find(item=>item.id===model.id);if(latest)choose(latest);});select.className='collection-item imported-model';
     select.dataset.userContent='';select.dataset.modelId=model.id;select.setAttribute('aria-haspopup','menu');select.setAttribute('aria-describedby','card-help');select.setAttribute('aria-keyshortcuts','Shift+F10 Delete Alt+ArrowLeft Alt+ArrowRight');select.setAttribute('aria-pressed',String(model.id===currentId));select.prepend(previewFor(model));tile.append(select);
     if(members){
       const detail=document.createElement('small');detail.className='album-model-detail';
       const location=document.createElement('span');location.dataset.userContent='';
       location.textContent=translate('所在派')+' · '+shelfName(model.collectionId);detail.append(location);
       const evidence=activeAlbum.evidence?.get(model.id);
       if(evidence){
         const hit=document.createElement('span');hit.dataset.userContent='';
         hit.textContent=translate(evidence.label)+' · '+evidence.value;hit.title=hit.textContent;detail.append(hit);
       }
       tile.append(detail);
     }
     if(isArchive(model)){
       const tag=document.createElement('small');tag.className='file-mode';tag.textContent=model.companion?(model.generatedPreview?'三维预览':'已关联预览'):(hasDocumentCover(model.filename)&&model.thumbnail?'工程封面':modelFormat(model.filename).label+' · 原件');select.append(tag);
     }
     if(canSend(model))select.setAttribute('aria-keyshortcuts',select.getAttribute('aria-keyshortcuts')+' Shift+B');
     if(!model.companion && model.catalog?.unresolved>0 && /\.m[ab]$/i.test(model.filename) && globalThis.wupaiDesktop?.convertMaya){
       const bake=button('补读建模历史',()=>showArchive(model,true));bake.className='move-model';tile.append(bake);
     }
     if(model.generatedPreview && model.companion || (!isArchive(model) && !model.companion && /\.max$/i.test(model.filename) && !model.catalog?.textured && globalThis.wupaiDesktop?.readMaxTexture)){const details=button('工程信息',()=>showArchive(model));details.className='move-model';tile.append(details);}
     host.append(tile);
   }
   if(found.length>limit){const more=button('显示更多',()=>{modelPages.set(id,limit+24);render();});more.className='collection-item more-models';host.append(more);}
   return {matches:shelfMatch||found.length>0,total:all.length,found};
 }
 const enqueue=createModelImporter({
   inspectMesh,readMaxPreview:globalThis.wupaiDesktop?.readMaxTexture?readMaxWithLocalImages:undefined,
   persist:(id,model)=>change(()=>store.addModel(id,model),'已导入模型，可撤销。'),
   progress:(i,total)=>message(translate('正在导入模型')+' '+i+' / '+total)
 });
 async function importFiles(files,target=UNCATEGORIZED){
   if(!ready)try{await ensureReady();}catch(error){message(error.message,true);return {imported:0,failed:[]};}
   const result=await enqueue(files,target);
   if(result.imported||result.failed.length){
     let summary=translate('已导入')+' '+result.imported;
     if(result.failed.length){
       const examples=result.failed.slice(0,3).map(f=>f.filename+' ('+translate(f.reason)+')').join('、');
       summary+=' · '+translate('导入失败')+' '+result.failed.length+' · '+examples;
     }
     message(summary,!!result.failed.length);
   }
   return result;
 }
 function bindPicker(input,id){
   input.multiple=true;input.accept=[modelAccept,...resourceExtensions.map(ext=>'.'+ext)].join(',');
   input.onchange=()=>{const files=Array.from(input.files);input.value='';return importFiles(files,id);};
 }
 function bindDrop(section,id){
   const draggingFiles=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
   section.ondragover=e=>{if(!draggingFiles(e))return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='copy';section.classList.add('file-over');};
   section.ondragleave=e=>{if(!section.contains(e.relatedTarget))section.classList.remove('file-over');};
   section.ondrop=e=>{
     if(!draggingFiles(e))return;
     e.preventDefault();e.stopPropagation();section.classList.remove('file-over');section.open=true;importFiles(e.dataTransfer.files,id);
   };
 }
 function importCard(id){
   const group=document.createElement('div');group.className='shelf-upload';
   const input=document.createElement('input');input.type='file';input.hidden=true;bindPicker(input,id);
   const pick=button('导入模型',()=>input.click(),{symbol:'plus'});pick.className='collection-item import-card';
   group.append(pick,input);return group;
 }
 let menu=null,menuTrigger=null;
 function closeMenu(){popovers.close('collection-menu');}
 function registerMenu(){popovers.register('collection-menu',{element:()=>menu,trigger:()=>menuTrigger,parent:popovers.isOpen('fruit')?'fruit':undefined,hide:()=>{menu?.remove();menu=menuTrigger=null;}});}
 function gear(c){const trigger=button('',event=>{event.preventDefault();event.stopPropagation();if(menuTrigger===trigger){closeMenu();return;}closeMenu();registerMenu();menuTrigger=trigger;menu=collectionActions(c);menu.id='collection-menu';menu.className='collection-menu';menu.setAttribute('role','group');menu.setAttribute('aria-label','栏目设置');document.body.append(menu);popovers.open('collection-menu');const r=trigger.getBoundingClientRect(),box=menu.getBoundingClientRect();menu.style.left=Math.max(12,Math.min(innerWidth-box.width-12,r.right-box.width))+'px';menu.style.top=Math.max(12,Math.min(innerHeight-box.height-12,r.bottom+8))+'px';menu.addEventListener('click',e=>{if(e.target.closest('button:not(:disabled)'))closeMenu();});});trigger.className='collection-gear';trigger.setAttribute('aria-label','栏目设置');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-haspopup','true');const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML='<path d="M10 3H14L14.7 6L17 7.3L20 6.5L22 10L19.8 12L19.8 14.5L22 16.5L20 20L17 19.2L14.7 20.5L14 23H10L9.3 20.5L7 19.2L4 20L2 16.5L4.2 14.5V12L2 10L4 6.5L7 7.3L9.3 6Z" transform="translate(1 -1) scale(.92)"/><circle cx="12" cy="12" r="3.3"/>';trigger.replaceChildren(svg);trigger.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter')e.stopPropagation();});return trigger;}
 window.addEventListener('resize',closeMenu);window.addEventListener('scroll',e=>{if(menu&&!menu.contains(e.target))closeMenu();},true);
 function collectionActions(c){const actions=document.createElement('div');actions.className='collection-actions';const unlocked=store.unlocked.has(c.id);const lock=button(unlocked?'锁定':'解锁',()=>{store.unlock(c.id);render();},{symbol:unlocked?'open':'lock'});lock.setAttribute('aria-pressed',String(unlocked));actions.append(lock,button('重命名',async()=>{const changes=await editDialog('重命名',[{key:'name',label:'栏目名称',value:c.name,required:true}]);if(changes)await run(()=>store.rename(c.id,changes.name));},{symbol:'rename',disabled:!unlocked}),button('删除栏目',async()=>{if(await confirmRemoval(c.name,true))await run(()=>store.removeCollection(c.id));},{symbol:'minus',disabled:!unlocked}));return actions;}
 function modelManagement(id,editable){const list=document.createElement('div');list.className='management-models';const all=orderedShelfModels(store.state.models,id),limit=managementPages.get(id)||24;for(const model of all.slice(0,limit)){const row=document.createElement('div');row.className='management-model';const name=document.createElement('span');name.textContent=model.name;name.dataset.userContent='';const actions=document.createElement('div');actions.className='model-actions';actions.append(button('编辑',async()=>{const changes=await editDialog('编辑',[{key:'name',label:'模型名称',value:model.name,required:true,max:120},{key:'description',label:'模型说明',value:model.description,multiline:true,max:2000}]);if(changes)await run(()=>store.editModel(model.id,changes));},{disabled:!editable}),button('删除模型',async()=>{if(await confirmRemoval(model.name,false))await run(()=>store.removeModel(model.id));},{symbol:'minus',disabled:!editable}));row.append(name,actions);list.append(row);}if(all.length>limit){const more=button('显示更多',()=>{managementPages.set(id,limit+24);render();});more.className='management-more';list.append(more);}return list;}
 const openStates=new Map(),managementOpen=new Map();
 const defaultSection=$('fruit-section');
 defaultSection.dataset.collectionId=UNCATEGORIZED;
 bindDrop(defaultSection,UNCATEGORIZED);
 const defaultBadge=defaultSection.querySelector('.section-badge')||document.createElement('span');
 defaultBadge.className='section-badge';
 defaultSection.querySelector('summary').append(defaultBadge);
 const noResults=document.createElement('p');noResults.className='shelf-no-results';noResults.textContent='没有匹配的栏目或模型';noResults.hidden=true;
 $('custom-collections').after(noResults);
 let wasSearching=false;
 function render(){
   if(cardMenu)popovers.close('card-menu');
   $('card-help').hidden=!store.state.models.length;
   refreshAlbums();
   const query=normalize(search?.value||'');
   const focusCollection=(menu?.contains(document.activeElement)?menuTrigger:document.activeElement)?.closest('.custom-section')?.dataset.collectionId;
   closeMenu();
   if(!wasSearching){
     for(const section of $('custom-collections').querySelectorAll('details'))openStates.set(section.dataset.collectionId,section.open);
     openStates.set(UNCATEGORIZED,defaultSection.open);
   }
   for(const row of $('collection-management').querySelectorAll('details[data-management-id]'))managementOpen.set(row.dataset.managementId,row.open);
   const custom=$('custom-collections'),management=$('collection-management');
   custom.replaceChildren();management.replaceChildren();
   const base=models($('fruit-library'),UNCATEGORIZED,translate('未分类'),query);
   defaultBadge.textContent=String(base.total);defaultSection.hidden=!base.matches;
   defaultSection.open=query?true:openStates.get(UNCATEGORIZED)??true;
   let anyMatch=base.matches;
   if(activeAlbum){
     const result=models(albumGrid,activeAlbum.id,'',query,activeAlbum.models);
     filteredAlbumModels=result.found;
     resultCount.textContent=counts('匹配 {matched} / {total} 件',result.found.length,result.total);
     const canCreate=store.state.collections.length<collectionLimit;
     const canMove=canCreate || store.state.collections.some(c=>result.found.some(m=>m.collectionId!==c.id));
     fileResults.hidden=!result.found.length || !canMove;
     anyMatch=result.matches;
   }else{filteredAlbumModels=[];fileResults.hidden=true;albumGrid.replaceChildren();}

   function managementRow(id,name,actions,editable,userContent){
     const row=document.createElement('details');
     row.className='management-row preference-section';row.dataset.managementId=id;row.open=managementOpen.get(id)??false;
     const heading=document.createElement('summary'),label=document.createElement('span');
     label.textContent=name;if(userContent)label.dataset.userContent='';
     heading.append(label);row.append(heading,actions,modelManagement(id,editable));management.append(row);
   }
   for(const c of store.state.collections){
     const section=document.createElement('details');section.className='library-section custom-section';section.dataset.collectionId=c.id;section.id='section-'+c.id;section.open=query?true:openStates.get(c.id)??true;
     const summary=document.createElement('summary'),name=document.createElement('span'),count=document.createElement('span'),grid=document.createElement('div');
     name.textContent=c.name;name.dataset.userContent='';count.className='section-badge';grid.className='fruit-collection';
     const info=models(grid,c.id,c.name,query);count.textContent=String(info.total);section.hidden=!info.matches;anyMatch||=info.matches;
     summary.append(name,count,gear(c));section.append(summary);
     if(!query)grid.append(importCard(c.id));
     section.append(grid);bindDrop(section,c.id);custom.append(section);
     managementRow(c.id,c.name,collectionActions(c),store.unlocked.has(c.id),true);
   }
   if(base.total){
     const key='imports:'+UNCATEGORIZED,unlocked=store.unlocked.has(key),actions=document.createElement('div');actions.className='collection-actions';
     actions.append(button(unlocked?'锁定':'解锁',()=>{if(unlocked)store.unlocked.delete(key);else store.unlocked.add(key);render();},{symbol:unlocked?'open':'lock'}));
     managementRow(UNCATEGORIZED,'未分类',actions,unlocked,false);
   }
   wasSearching=!!query;noResults.hidden=!query||anyMatch;
   noResults.textContent=translate(activeAlbum?'此精选集没有匹配的模型':'没有匹配的栏目或模型');
   releaseUnusedPreviews();scheduleCovers();
   for(const id of ['library-undo','preferences-undo'])if($(id))$(id).disabled=!store.past.length;
   for(const id of ['library-redo','preferences-redo'])if($(id))$(id).disabled=!store.future.length;
   if(focusCollection)($('section-'+focusCollection)?.querySelector('.collection-gear')||$('add-collection')).focus({preventScroll:true});
   window.dispatchEvent(new Event('collectionrendered'));
 }
 async function addCollection(){
   if(!ready)try{await ensureReady();}catch(error){message(error.message,true);return false;}
   const pending=store.state.models.filter(m=>m.collectionId===UNCATEGORIZED);
   const suggestions=suggestShelfNames(pending.length?pending:store.state.models,store.state.collections,search?.value);
   const changes=await editDialog('添加新派',[{key:'name',label:'栏目名称',value:'',suggestions,required:true}]);
   if(changes){if(search)search.value='';return run(()=>store.addCollection(changes.name));}
   return false;
 }
 for(const id of ['add-collection','preferences-add-collection'])if($(id))$(id).onclick=addCollection;
 $('retry-library').onclick=async()=>{
   const button=$('retry-library');button.disabled=true;
   try{await ensureReady();$('library-search').focus();}
   catch(error){message(error.message,true);}
   finally{button.disabled=false;}
 };
 for(const id of ['library-undo','preferences-undo'])if($(id))$(id).onclick=()=>run(()=>store.undo(),'已撤销。');
 for(const id of ['library-redo','preferences-redo'])if($(id))$(id).onclick=()=>run(()=>store.redo(),'已重做。');
 bindPicker($('fruit-file'),UNCATEGORIZED);
 search?.addEventListener('input',()=>{modelPages.clear();render();});
 window.addEventListener('languagechange',()=>{displayedAlbums=null;render();});
 installCardDrag({host:$('fruit-panel'),
   getShelves:()=>[{id:UNCATEGORIZED,name:translate('未分类')},...store.state.collections],
   canOrder:drop=>ready && !(selectedAlbum==='recent' && drop.targetGridId==='smart-grid' && drop.collectionId===drop.targetCollectionId && drop.targetId),
   onReorder:drop=>run(()=>store.placeModel(drop),drop.collectionId===drop.targetCollectionId?'顺序已保存。':'模型已移动，可撤销。'),
   onRemove:id=>{
     const model=store.state.models.find(item=>item.id===id);
     if(model)return removeImported(model);
   },
   onContext:({id,trigger})=>openCardMenu(id,trigger)
 });
 render();return {store,ensureReady,get readError(){return readError;},run,render,importFiles,addCollection,setCurrentDefault(){currentId=null;},
   async savePart({file,name,part,target,collectionId=UNCATEGORIZED}){
     const data={name,filename:file.name,blob:file,part};
     let id=target?.id;
     await change(async()=>{
       if (target) await store.updatePart(id,target.blob,data);
       else id=await store.addModel(collectionId,data);
     },target?'基础件参数已保存。':'基础件已加入派库。');
     const saved=store.state.models.find(model=>model.id===id);
     await openPreview(saved);
     return saved;
   },
   previewRecord(id,source){
     return store.state.models.find(model=>model.id===id && (model.companion?.blob||model.blob)===source);
   },
   setMeasurementUnit(id,source,settings){
     return run(()=>store.setMeasurementUnit(id,source,settings),'已保存测量单位，可在首选项中撤销。');
   }
 };
}
