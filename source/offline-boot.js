// Shared by the web entry, native shells and single-file builds.
(function () {
  var finished=false, pending=null;
  var advice=location.protocol==='file:'
    ? '请用支持 JavaScript 和 WebGL 的浏览器打开本地 HTML 文件。若在微信或“文件”的预览中，请选择“在浏览器中打开”。'
    : '请重新打开物派。若仍无法启动，请确认浏览器已开启硬件加速，应用文件完整。';
  function render(){
    if(!pending)return;
    var loading=document.getElementById('loading'),status=document.getElementById('status'),help=document.getElementById('offline-startup-help'),retry=document.getElementById('startup-retry');
    if(loading)loading.hidden=true;
    if(status){status.textContent=pending;status.classList.add('error');}
    if(help){help.hidden=false;help.textContent=pending+' '+advice;}
    if(retry)retry.hidden=false;
  }
  function fail(error){
    if(finished)return;
    clearTimeout(timer);
    pending='启动未完成：'+(error&&error.message?error.message:String(error));
    render();
  }
  var timer=setTimeout(function(){fail(new Error('启动超时，请关闭其他页面后重新打开。'));},30000);
  function ready(){
    finished=true;
    clearTimeout(timer);
    var status=document.getElementById('status');
    if(pending && status && status.textContent===pending){status.textContent='';status.classList.remove('error');}
    pending=null;
    for(var id of ['startup-splash','offline-startup-help','startup-retry']){
      var node=document.getElementById(id);
      if(node)node.hidden=true;
    }
  }
  globalThis.MUSEUM_BOOT={ready:ready,fail:fail};
  window.addEventListener('error',function(event){
    if(event.message)fail(new Error(event.message));
    else if(event.target && event.target.tagName==='SCRIPT')fail(new Error('无法载入应用脚本。'));
  },true);
  window.addEventListener('unhandledrejection',function(event){fail(event.reason||new Error('脚本运行失败'));});
  window.addEventListener('DOMContentLoaded',render);
}());
