import {initControlHints} from './control-hints.mjs';
export function initAppearance(viewer){
 let mode='light';
 const toggle=document.getElementById('theme-toggle');
 const choose=value=>{mode=value;document.documentElement.dataset.theme=value;viewer.setTheme(value);toggle.setAttribute('aria-pressed',String(value==='dark'));toggle.setAttribute('aria-label',value==='dark'?'切换为浅色':'切换为深色');window.dispatchEvent(new Event('appearancechange'));};
 let flipping=false;
 toggle.onclick=async()=>{
  if(flipping)return;const next=mode==='light'?'dark':'light';
  if(matchMedia('(prefers-reduced-motion:reduce)').matches){choose(next);return;}
  flipping=true;toggle.setAttribute('aria-busy','true');
  const icon=toggle.querySelector('span'),direction=mode==='light'?1:-1,animation=icon.animate([{transform:'perspective(160px) rotateY(0deg)'},{transform:`perspective(160px) rotateY(${direction*180}deg)`}],{duration:560,easing:'cubic-bezier(.4,0,.2,1)'});
  const midpoint=setTimeout(()=>choose(next),280);
  try{await animation.finished;}finally{clearTimeout(midpoint);choose(next);flipping=false;toggle.removeAttribute('aria-busy');}
 };choose('light');
 const refreshTooltips=initControlHints();
 return {choose,refreshTooltips};
}
