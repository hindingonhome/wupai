import {HELP_DOCUMENTS} from './help-content.mjs';

export function initHelp(pinPreferences) {
  const section=document.getElementById('help-section');
  const summary=section.querySelector('summary');
  const tabs=section.querySelector('[role=tablist]');
  const preferences=section.closest('aside');
  const documents=HELP_DOCUMENTS.map(doc=>{
    const tab=document.createElement('button');
    tab.type='button';tab.id='help-tab-'+doc.id;
    tab.setAttribute('role','tab');tab.textContent=doc.title;

    const body=document.createElement('article');
    body.className='help-body';body.id='help-content-'+doc.id;
    body.lang='zh-CN';body.tabIndex=0;body.hidden=true;
    body.setAttribute('role','tabpanel');
    body.setAttribute('aria-labelledby',tab.id);
    tab.setAttribute('aria-controls',body.id);
    section.append(body);tabs.append(tab);
    return {tab,body,doc};
  });

  function select(index,focus=false) {
    documents.forEach(({tab,body,doc},i)=>{
      const active=i===index;
      tab.tabIndex=active?0:-1;
      tab.setAttribute('aria-selected',String(active));
      if(active && !body.hasChildNodes())body.innerHTML=doc.html;
      body.hidden=!active;
      if(active && focus)tab.focus({preventScroll:true});
    });
  }
  documents.forEach(({tab},index)=>{
    tab.onclick=()=>select(index,true);
    tab.onkeydown=event=>{
      const count=documents.length;
      const next={ArrowRight:(index+1)%count,ArrowLeft:(index+count-1)%count,Home:0,End:count-1};
      if(!Object.hasOwn(next,event.key))return;
      event.preventDefault();select(next[event.key],true);
    };
  });
  select(0);

  section.addEventListener('focusin',pinPreferences);
  summary.addEventListener('click',()=>{
    pinPreferences();
    summary.focus({preventScroll:true});
    if(section.open)return;
    requestAnimationFrame(()=>{
      if(!section.open || preferences.hidden)return;
      // Reveal the first lines for a disclosure opened at the foot of a long menu.
      const box=section.getBoundingClientRect(),frame=preferences.getBoundingClientRect();
      const distance=Math.min(box.top-frame.top-8,box.bottom-frame.bottom+8);
      if(distance>0)preferences.scrollTop+=distance;
    });
  });
  // Let a reader close this disclosure before the drawer's document-level Escape handler.
  window.addEventListener('keydown',event=>{
    if(event.key!=='Escape' || !section.open || !section.contains(event.target))return;
    event.preventDefault();event.stopPropagation();
    const disclosure=event.target.closest('details[open]')||section;
    disclosure.open=false;disclosure.querySelector('summary').focus();
  },true);
}
