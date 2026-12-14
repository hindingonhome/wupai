export function initCaptionEditor({getRecord,save,status}) {
  const label=document.getElementById('caption-name');
  const input=document.getElementById('caption-editor');
  let editing=null, pending=Promise.resolve(true), saving=false;

  function refresh() {
    const available=!!getRecord();
    label.disabled=!available;
    const heading=label.parentElement;
    if(available)heading.title='双击模型名称可改名，触屏轻点，键盘按 Enter。';
    else heading.removeAttribute('title');
  }
  function cancel() {
    editing=null;
    input.hidden=true;label.hidden=false;
  }
  function begin() {
    const record=getRecord();
    if(!record || editing || saving)return;
    editing=record;
    input.value=record.name;label.hidden=true;input.hidden=false;
    input.focus({preventScroll:true});input.select();
  }
  function finish(focusLabel) {
    const record=editing;
    if(!record)return;
    const value=input.value.trim();
    cancel();
    if(focusLabel)label.focus({preventScroll:true});
    if(!value){status('模型名称不能为空。',true);return;}
    if(getRecord()?.id!==record.id || value===record.name)return;
    saving=true;
    pending=save(record,value).finally(()=>{saving=false;refresh();});
  }
  label.ondblclick=begin;
  label.onclick=event=>{
    if(!event.detail || event.pointerType==='touch' || event.sourceCapabilities?.firesTouchEvents)begin();
  };
  input.onkeydown=event=>{
    if(event.isComposing || event.keyCode===229)return;
    if(event.key==='Escape'){event.preventDefault();cancel();label.focus({preventScroll:true});}
    if(event.key==='Enter'){event.preventDefault();finish(true);}
  };
  input.onblur=()=>finish(false);
  return {cancel,refresh,waitForSave:()=>saving?pending:Promise.resolve(true)};
}
