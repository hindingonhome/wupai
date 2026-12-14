import {popovers} from './popovers.mjs';
import {WorkStore,encodeWork,decodeWork,validateWork} from './work-project.mjs';
export function initWorksUI({restore,download,notify}){
 const store=new WorkStore();let busy=false,limit=10,items=[];
 const panel=document.createElement('section');panel.className='recent-works';panel.id='recent-works';panel.hidden=true;panel.setAttribute('role','group');panel.setAttribute('aria-label','最近作品');panel.innerHTML='<div class="editor-heading"><strong>最近作品</strong><button id="close-recent-works" aria-label="收起最近作品"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M18 6L6 18"/></svg></button></div><p class="micro">选择旧作品查看原模型，或另存完整作品文件。</p><div id="recent-work-list"></div>';document.querySelector('#transfer-section .transfer-legacy').append(panel);
 const input=document.createElement('input');input.id='open-work-file';input.type='file';input.accept='.wupai-work';input.hidden=true;document.body.append(input);
 const preferencesRecent=document.getElementById('preferences-recent');
 const close=()=>popovers.close('recent-works');
 function setBusy(value){busy=value;for(const id of ['preferences-open-work','preferences-recent'])document.getElementById(id).disabled=value;panel.querySelectorAll('button').forEach(button=>button.disabled=value);}
 async function exportFile(work){let url;try{url=URL.createObjectURL(encodeWork(work));const name=work.name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,70)+'.wupai-work',result=await download(url,name);notify(result?.cancelled?'已取消作品文件导出。':'旧作品文件已导出。');return !result?.cancelled;}finally{if(url)setTimeout(()=>URL.revokeObjectURL(url),60000);}}
 async function open(work){if(busy)return;setBusy(true);try{work=validateWork(work);if(await restore(work)===false)return;close();notify('已打开旧作品的原模型。');}catch(error){notify('作品打开失败：'+error.message,true);}finally{setBusy(false);}}
 function render(){const list=document.getElementById('recent-work-list');list.replaceChildren();if(!items.length){const empty=document.createElement('p');empty.className='micro';empty.textContent='没有已保存的旧作品。';list.append(empty);}for(const work of items.slice(0,limit)){const row=document.createElement('div');row.className='recent-work-row';const select=document.createElement('button');select.className='recent-work-open';const title=document.createElement('strong'),time=document.createElement('small');title.textContent=work.name;title.dataset.userContent='';time.textContent=new Date(work.updatedAt).toLocaleString(document.documentElement.lang);select.append(title,time);select.onclick=()=>open(work);const save=document.createElement('button');save.className='recent-work-export';save.textContent='导出';save.onclick=async()=>{if(busy)return;setBusy(true);try{await exportFile(work);}catch(error){notify('作品导出失败：'+error.message,true);}finally{setBusy(false);}};row.append(select,save);list.append(row);}if(items.length>limit){const more=document.createElement('button');more.className='works-more';more.textContent='显示更多';more.onclick=()=>{limit+=10;render();};list.append(more);}}
 function pickWork(){if(!busy)input.click();}
 document.getElementById('preferences-open-work').onclick=pickWork;
 async function showRecent(){
   if(busy)return;
   if(popovers.isOpen('recent-works')){popovers.close('recent-works',{restoreFocus:true});return;}
   popovers.open('recent-works');setBusy(true);try{items=(await store.list()).map(validateWork);render();}catch(error){document.getElementById('recent-work-list').textContent='作品列表不可用，请从本地文件打开。';notify(error.message,true);}finally{
   setBusy(false);
   if(!panel.hidden && (document.activeElement===document.body || document.activeElement===preferencesRecent)){
     (panel.querySelector('.recent-work-open')||document.getElementById('close-recent-works')).focus({preventScroll:true});
   }
 }}
 popovers.register('recent-works',{element:panel,trigger:preferencesRecent,parent:'view'});
 preferencesRecent.onclick=showRecent;
 document.getElementById('transfer-section').addEventListener('toggle',event=>{if(!event.target.open && event.target.contains(panel))close();});
 input.onchange=async()=>{const file=input.files[0];input.value='';if(!file||busy)return;try{await open(await decodeWork(file));}catch(error){notify('作品打开失败：'+error.message,true);}};
 document.getElementById('close-recent-works').onclick=()=>popovers.close('recent-works',{restoreFocus:true});window.addEventListener('languagechange',()=>{if(!panel.hidden)render();});
 return {store};
}
