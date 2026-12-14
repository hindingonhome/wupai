import {popovers} from './popovers.mjs';
import {getLanguage,translate} from './i18n.mjs';
import {UNCATEGORIZED} from './collection-store.mjs';
import {exportBasename,isArchive,modelPreviewFile,namedExport,originalExportName} from './model-formats.mjs';

export function initModelExports({viewer,getName,getRecord,getLibraryState,waitForRename,download,status}){
  const byId=id=>document.getElementById(id);
  const section=byId('transfer-section'),picker=byId('transfer-model'),name=byId('transfer-current-name');
  const original=byId('export-model'),glb=byId('export-model-glb'),picture=byId('export-image');
  const home=()=>document.body.classList.contains('library-home');
  const title=()=>getRecord()?.name || getName() || '模型';
  const selected=()=>getLibraryState()?.models.find(model=>model.id===picker.value);
  let saving=false,lastModels,lastCollections,lastLanguage;

  function refreshChoices(){
    const state=getLibraryState();
    if(!state || !section.open || byId('view-panel').hidden)return;
    const {models,collections}=state,language=getLanguage();
    if(models===lastModels && collections===lastCollections && language===lastLanguage)return;
    lastModels=models;lastCollections=collections;lastLanguage=language;
    const previous=picker.value,options=document.createDocumentFragment(),groups=new Map();
    options.append(new Option(translate(models.length?'选择要导出的模型':'尚无可导出的模型'),''));
    for(const shelf of [{id:UNCATEGORIZED,name:translate('未分类')},...collections]){
      const group=document.createElement('optgroup');group.label=shelf.name;groups.set(shelf.id,group);
    }
    for(const model of models){
      const option=new Option(model.name,model.id);option.dataset.userContent='';groups.get(model.collectionId)?.append(option);
    }
    for(const group of groups.values())if(group.children.length)options.append(group);
    picker.replaceChildren(options);picker.value=previous;
    if(picker.selectedIndex<0)picker.selectedIndex=0;
    picker.disabled=!models.length;
  }
  function refresh(){
    const inLibrary=home();
    byId('transfer-library-target').hidden=!inLibrary;
    byId('transfer-preview-target').hidden=inLibrary;
    picture.hidden=inLibrary;
    if(inLibrary)refreshChoices();
    const record=inLibrary?selected():getRecord();
    const available=inLibrary?!!record:!!viewer.root?.sourceFile && !viewer.switching;
    name.textContent=!inLibrary && available?title():'';
    original.disabled=saving||!available;
    glb.disabled=original.disabled||!!(inLibrary && record && isArchive(record) && !record.companion);
    picture.disabled=saving||inLibrary||!available;
  }
  async function selectionReady(){
    const root=viewer.root,token=viewer.token;
    return !!root && !home() && !viewer.switching && await waitForRename() &&
      !home() && token===viewer.token && root===viewer.root && !viewer.switching;
  }
  async function save(format){
    const control={original,glb,picture}[format];
    if(control.disabled || control.hidden || saving)return;
    const inLibrary=home();
    saving=true;refresh();
    let objectURL;
    try{
      if(!inLibrary && !await selectionReady())return;
      const record=inLibrary?selected():getRecord();
      const label=inLibrary?record.name:title();
      const preview=inLibrary?null:viewer.root.sourceFile;
      let url,filename;
      if(format==='picture'){
        filename=record?.renamed?namedExport(label,'.png'):'物派-'+exportBasename(label)+'-'+Date.now()+'.png';
        url=viewer.capture();
      }else if(format==='original'){
        const file=record?.blob||preview;
        filename=record?originalExportName(record):file.name;
        url=objectURL=URL.createObjectURL(file);
      }else{
        const file=inLibrary?modelPreviewFile(record):preview;
        filename=namedExport(label===file.name?label.replace(/\.[^.]+$/,''):label,'.glb');
        status('正在准备通用 GLB…');
        const bytes=await viewer.exportGLB(file,record?.renamed?label:undefined);
        url=objectURL=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));
      }
      const result=await download(url,filename);
      const message={picture:'已导出预览图。',original:'已导出模型原件。',glb:'已导出通用 GLB。'};
      status(result?.cancelled?'已取消保存。':message[format]);
    }catch(error){status('导出失败：'+error.message,true);}
    finally{
      if(objectURL)setTimeout(()=>URL.revokeObjectURL(objectURL),60000);
      saving=false;refresh();
    }
  }
  byId('preferences-import').onclick=()=>byId('fruit-file').click();
  original.onclick=()=>save('original');glb.onclick=()=>save('glb');picture.onclick=()=>save('picture');
  picker.onchange=refresh;section.addEventListener('toggle',refresh);
  window.addEventListener('wupai-popover',event=>{if(event.detail==='view')refresh();});
  window.addEventListener('collectionrendered',refresh);
  window.addEventListener('languagechange',refresh);

  const desktop=globalThis.wupaiDesktop;
  if(desktop?.sendToBlender){
    document.addEventListener('keydown',async event=>{
      if(!event.shiftKey||event.key.toLowerCase()!=='b'||event.altKey||event.ctrlKey||event.metaKey||
         event.defaultPrevented||event.repeat||event.isComposing||event.target.isContentEditable||
         event.target.closest?.('input,textarea,select,[role=textbox]')||document.querySelector('dialog[open]')||popovers.hasOpen())return;
      if(document.body.classList.contains('library-home')||!viewer.root?.sourceFile||viewer.switching||sending)return;
      event.preventDefault();
      if(await selectionReady())await sendFile(viewer.root.sourceFile,title(),getRecord()?.renamed);
    });
  }
  let sending=false;
  async function sendFile(file,label,renamed=false){
    if(sending){status('请等待上一个模型完成发送。');return;}
    if(!file || !desktop?.sendToBlender){status('请从桌面应用选择要发送的模型。',true);return;}
    sending=true;
    try{
      status('正在读取模型…');
      const {format,bytes}=await viewer.blenderPayload(file,renamed?label:undefined);
      status('正在连接 Blender，首次连接将打开新窗口…');
      const target=await desktop.checkBlender();
      if(!target){status('已取消发送。');return;}
      status('等待 Blender 接收模型…');
      const name=label||file.name||'模型';
      const result=await desktop.sendToBlender(format,bytes,name,target);
      status('Blender 已导入「'+name+'」，共 '+result.imported+' 个网格。');
    }catch(error){
      const message=String(error?.message||error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'');
      status(message,true);
    }finally{sending=false;}
  }
  return {refresh,sendFile};
}
