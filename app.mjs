import {initCaptionEditor} from './caption-editor.mjs';
import {initPartEditor} from './part-editor.mjs';
import {initMeasurements} from './measurement-ui.mjs';
import {GalleryViewer} from './viewer.mjs';
import {initCollectionUI} from './collection-ui.mjs';
import {makeLibraryPreview} from './library-preview.mjs';
import {modelPreviewFile} from './model-formats.mjs';
import {popovers} from './popovers.mjs';
import {initHelp} from './help.mjs';
import {initAppearance} from './appearance.mjs';
import {initLightingControls} from './lighting.mjs';
import {initPreferences} from './preferences.mjs';
import {initDisclosures} from './disclosure.mjs';
import {initModelExports} from './export-menu.mjs';
import {initExportLocation,saveToBrowserDirectory} from './export-location.mjs';
import {initWorksUI} from './works-ui.mjs';
import {legacyDescriptor,recoverLegacyModel,requestLegacyFile} from './legacy-work.mjs';

initHelp(()=>popovers.open('view'));
const $=id=>document.getElementById(id);
function status(text,error=false) {
 $('status').textContent=text;
 $('status').classList.toggle('error',error);
}
async function download(url,name) {
 if(globalThis.wupaiDesktop)return wupaiDesktop.download(url,name);
 if(globalThis.QIWU_NATIVE_DOWNLOAD)return QIWU_NATIVE_DOWNLOAD(url,name);
 const saved=await saveToBrowserDirectory(url,name);
 if(saved)return saved;
 const link=document.createElement('a');link.href=url;link.download=name;link.click();
}

let viewer,partEditor;
try{viewer=new GalleryViewer($('viewport'),status);}
catch(error){globalThis.MUSEUM_BOOT?.fail(error);throw error;}
viewer.measurementOverlay=initMeasurements(viewer,()=>library);
initLightingControls(viewer);
const appearance=initAppearance(viewer);
const drawers={part:['part-panel','new-part-toggle'],fruit:['fruit-panel','fruit-toggle'],view:['view-panel','view-toggle']};
for(const [id] of Object.values(drawers))$('site-header').append($(id));
function fitDrawers(){
 const home=document.body.classList.contains('library-home');
 const navigation=$('view-navigation').getBoundingClientRect(),rail=document.querySelector('.gallery-console'),actions=rail.getBoundingClientRect();
 if(!home){
  const toolbar=$('viewer-toolbar'),left=toolbar.getBoundingClientRect().left;
  toolbar.style.setProperty('--viewer-popup-room',Math.max(0,navigation.top-actions.top-12)+'px');
  toolbar.style.setProperty('--viewer-popup-width',Math.max(0,actions.left-left-8)+'px');
 }
 const occupied=[home?actions:navigation].filter(box=>box.height);
 for(const [id]of Object.values(drawers)){
  const el=$(id);
  if(el.hidden||el.parentElement!==$('site-header'))continue;
  const box=el.getBoundingClientRect();
  const bottom=Math.min(innerHeight-12,...occupied.filter(r=>r.right>box.left && r.left<box.right).map(r=>r.top-12));
  el.style.maxHeight=Math.max(100,bottom-box.top)+'px';
 }
}
function syncDrawers(){
 const open=Object.keys(drawers).some(key=>popovers.isOpen(key));
 $('drawer-shade').hidden=!open;document.body.classList.toggle('drawer-open',open);fitDrawers();
}
for(const [key,[id,button]]of Object.entries(drawers)){
 const element=$(id),trigger=$(button);
 popovers.register(key,{element,trigger,hover:true,enabled:()=>key!=='fruit'||!document.body.classList.contains('library-home'),
  show(){element.hidden=false;if(key==='part')partEditor?.openNew();syncDrawers();},hide(){element.hidden=true;syncDrawers();}});
 trigger.onclick=()=>{
  if(key==='fruit'&&document.body.classList.contains('library-home')){
   popovers.closeAll();$('library-search').focus();
  }else popovers.toggle(key);
 };
}
for(const [id,key]of [['close-part','part'],['close-view','view'],['close-fruit','fruit']]){
 $(id).onclick=()=>popovers.close(key,{restoreFocus:true});
}
$('drawer-shade').onclick=()=>popovers.closeAll();

window.addEventListener('resize',()=>requestAnimationFrame(fitDrawers));
const toolbarObserver=new ResizeObserver(fitDrawers);
toolbarObserver.observe($('viewer-toolbar'));toolbarObserver.observe($('view-navigation'));toolbarObserver.observe(document.querySelector('.gallery-console'));

function setLibraryMode(home){
 viewer.measurementOverlay.reset();
 const shelf=$('fruit-panel');
 popovers.closeAll();
 if(home){$('home-content').append(shelf);shelf.hidden=false;shelf.style.maxHeight='';}
 else if(shelf.parentElement!==$('site-header')){$('site-header').append(shelf);shelf.hidden=true;}
 document.body.classList.toggle('library-home',home);
 $('library-home').hidden=!home;$('back-to-library').hidden=home;
 $('fruit-toggle').setAttribute('aria-current',home?'page':'false');
 viewer.resize();
}

let library,selectionRequest=0;
function selectedRecord(){
 if(viewer.switching || !viewer.currentKind?.startsWith('custom:'))return;
 return library?.previewRecord(viewer.currentKind.slice(7),viewer.root?.sourceIdentity);
}
const captionEditor=initCaptionEditor({getRecord:selectedRecord,status,
 save:(model,name)=>library.run(()=>library.store.editModel(model.id,{name},model))
});
function showLibrary(){
 captionEditor.cancel();
 ++selectionRequest;viewer.clearSelection();library?.setCurrentDefault();
 captionEditor.refresh();
 setLibraryMode(true);modelExports.refresh();partEditor?.setSelection(null);
 $('caption-name').removeAttribute('data-user-content');$('caption-name').textContent='个人素材库';
 $('loading').hidden=true;status('');
}
async function loadSelection(load,{name,description='',personal=false}){
 const request=++selectionRequest;
 captionEditor.cancel();viewer.switching=true;modelExports.refresh();captionEditor.refresh();$('loading').hidden=false;
 try{
  const info=await load();
  if(!info||request!==selectionRequest)return false;
  setLibraryMode(false);
  for(const [id,text]of [['caption-name',name],['object-title',name],['object-description',description]]){
   $(id).toggleAttribute('data-user-content',personal);$(id).textContent=text;
  }
  $('artifact-info').hidden=!description.trim();
  const meta=viewer.root?.sourceModel?.userData,notes=[];
  if(meta?.unresolvedMeshCount)notes.push('另有 '+meta.unresolvedMeshCount+' 个可见网格依赖尚未支持的 Maya 节点。');
  if(meta?.missingResources?.length)notes.push('部分材质或贴图缺失。将模型和配套材质、贴图按原目录放入同一 ZIP，再导入即可。');
  status(notes.join(' '));return true;
 }catch(error){
  if(request===selectionRequest)status('模型打开失败：'+error.message,true);
  return false;
 }finally{
  if(request===selectionRequest){viewer.switching=false;viewer.dirty=true;$('loading').hidden=true;captionEditor.refresh();modelExports.refresh();}
 }
}
async function selectLegacy(item){
 const loaded=await loadSelection(()=>viewer.select(item.id,item),item);
 if(loaded){library?.setCurrentDefault();partEditor?.setSelection(null);}
 return loaded;
}
async function loadModel(file,category,metadata){
 if(!file)return false;
 const name=metadata?.name||file.name;
 const identity=metadata?.companion?.blob||metadata?.blob||file;
 const loaded=await loadSelection(()=>viewer.importModel(file,metadata?.id,identity),{name,description:metadata?.description||'',personal:true});
 if(loaded){
  const record=selectedRecord();
  if(record)for(const id of ['caption-name','object-title'])$(id).textContent=record.name;
  partEditor?.setSelection(record||metadata);
 }
 return loaded;
}

function syncPlayback(){
 const playing=!!viewer.autoSpin;
 $('rotate').setAttribute('aria-pressed',String(playing));
}
function togglePlayback(){viewer.autoSpin=!viewer.autoSpin;viewer.dirty=true;syncPlayback();}
$('rotate').onclick=togglePlayback;
window.addEventListener('spinchange',syncPlayback);
$('reset').onclick=()=>viewer.reset();
const modelExports=initModelExports({viewer,getLibraryState:()=>library?.store.state,
 getName:()=>$('caption-name').textContent,getRecord:selectedRecord,waitForRename:captionEditor.waitForSave,download,status});
$('back-to-library').onclick=showLibrary;
$('library-import').onclick=$('empty-import').onclick=()=>$('fruit-file').click();
$('empty-new-part').onclick=()=>popovers.open('part');
const emptyDrop=$('home-drop');
emptyDrop.ondragover=event=>{event.preventDefault();emptyDrop.classList.add('dragover');};
emptyDrop.ondragleave=()=>emptyDrop.classList.remove('dragover');
emptyDrop.ondrop=event=>{event.preventDefault();event.stopPropagation();emptyDrop.classList.remove('dragover');library?.importFiles(event.dataTransfer.files);};
$('artifact-info').open=innerWidth>1000;
library=await initCollectionUI({loadModel,download,sendFile:modelExports.sendFile,status,
 selectDefault(){const managing=popovers.isOpen('view');showLibrary();if(managing)popovers.open('view');},
 inspectMesh:(file,onCatalog)=>makeLibraryPreview(file,viewer,onCatalog)
});
partEditor=initPartEditor({library,status,async preview(file,metadata){
 const loaded=await loadModel(file,null,metadata);
 if(loaded)library.setCurrentDefault();
 return loaded;
}});
function updateLibraryHome(){
 const {models,collections}=library.store.state,empty=!models.length&&!collections.length;
 const unread=!!library.readError;
 $('library-read-error').hidden=!unread;
 $('library-read-reason').textContent=library.readError;
 $('library-totals').textContent=unread?'':models.length+' 个模型 · '+collections.length+' 个自建栏目';
 $('library-empty').hidden=unread||!empty;
 $('fruit-panel').classList.toggle('empty-library',empty);
 appearance.refreshTooltips();
}
window.addEventListener('collectionrendered',updateLibraryHome);
window.addEventListener('librarychange',()=>{
 const active=selectedRecord();
 if(active)partEditor?.setSelection(active);
 const entries=new Map(library.store.state.models.map(m=>['custom:'+m.id,m]));
 for(const [key,entry]of viewer.modelCache){
  if(!key.startsWith('custom:'))continue;
  const model=entries.get(key),identity=model?.companion?.blob||model?.blob;
  if(identity===entry.root.sourceIdentity)continue;
  viewer.modelCache.delete(key);
  if(entry.root!==viewer.root){viewer.disposeRoot(entry.root);continue;}
  // Invalidation also handles undoing an attachment while that model is open.
  if(model&&(!model.archivedOnly||model.companion)){
   const file=modelPreviewFile(model);
   void loadModel(file,model.collectionId,model);
  }else showLibrary();
 }
});
updateLibraryHome();showLibrary();

async function openWork(work){
 const id=work.object.id,legacy=legacyDescriptor(id);
 if(legacy){
  const file=work.assets.model||await requestLegacyFile(work);
  if(!file)return false;
  const recovered=await recoverLegacyModel(id,file),url=URL.createObjectURL(recovered);
  try{return await selectLegacy({...legacy,name:work.object.name,description:work.object.description,asset:url});}
  finally{URL.revokeObjectURL(url);}
 }
 if(work.assets.model){
  const file=new File([work.assets.model],work.object.filename);
  // A detached historical revision must never overwrite the library's cached model.
  const loaded=await loadModel(file,null,{name:work.object.name,description:work.object.description});
  if(loaded)library.setCurrentDefault();
  return loaded;
 }
 throw Error('作品中没有可读取的原模型。');
}
initWorksUI({restore:openWork,download,notify:status});
const hint=document.querySelector('.view-hint'),hintsToggle=document.createElement('button');
hintsToggle.id='hints-toggle';
let hintsCollapsed=false;
try{hintsCollapsed=localStorage.getItem('wupai-hints-collapsed')==='true';}catch{}
function syncHints(){
 hint.querySelectorAll('span').forEach(span=>span.hidden=hintsCollapsed);
 hintsToggle.textContent=hintsCollapsed?'操作提示':'收起提示';
}
hintsToggle.onclick=()=>{hintsCollapsed=!hintsCollapsed;syncHints();try{localStorage.setItem('wupai-hints-collapsed',String(hintsCollapsed));}catch{}};
hint.append(hintsToggle);syncHints();
initExportLocation({status});initPreferences({library,viewer,appearance,download,status});initDisclosures();
const undo=$('preferences-undo'),redo=$('preferences-redo');
const historyModifier=/Mac|iPhone|iPad/.test(navigator.platform)?'Meta':'Control';
for(const [button,label,shortcuts] of [[undo,'撤销',historyModifier+'+Z'],[redo,'重做',historyModifier+'+Shift+Z '+historyModifier+'+Y']]){
 button.dataset.tooltip=label;
 button.setAttribute('aria-keyshortcuts',shortcuts);
}

document.addEventListener('keydown',event=>{
 if(!popovers.isOpen('view')||!$('library-settings-section').open||!(event.ctrlKey||event.metaKey)||event.altKey||
    document.querySelector('dialog[open]')||event.target.closest?.('textarea,select,[contenteditable=true],input:not([type=range])'))return;
 const key=event.key.toLowerCase(),button=key==='z'?(event.shiftKey?redo:undo):key==='y'?redo:null;
 if(button&&!button.disabled){event.preventDefault();button.click();}
});
document.addEventListener('keydown',event=>{
 const key=event.key.toLowerCase();
 if((key!=='/' && key!=='m') || event.defaultPrevented || event.repeat || event.isComposing ||
    event.altKey || event.ctrlKey || event.metaKey || (event.shiftKey && key!=='/') || document.querySelector('dialog[open]') ||
    event.target.isContentEditable || event.target.closest?.('input,textarea,select,[role=textbox]'))return;
 if(key==='/' && (popovers.isOpen('fruit') || (!popovers.hasOpen() && document.body.classList.contains('library-home')))){
  event.preventDefault();
  $('library-search').focus();
 }else if(key==='m' && viewer.root && !viewer.switching && !popovers.hasOpen() && !document.body.classList.contains('library-home')){
  event.preventDefault();
  $('measure-toggle').click();
 }
});
appearance.refreshTooltips();
globalThis.MUSEUM_BOOT?.ready();
export {viewer};
