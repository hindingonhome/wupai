import {translate} from './i18n.mjs';

const controls = 'button, summary, a[href], [role="button"], [data-tooltip]';

function iconControl(node) {
  const control = node?.closest?.(controls);
  if (!control || control.id === 'drawer-shade' || control.closest('[inert], [hidden], .glass-exiting')) return null;
  if (control.matches('[data-tooltip], [title], [aria-keyshortcuts], #theme-toggle, summary')) return control;
  return control.querySelector('svg, img') ? control : null;
}

function hintFor(control, nativeTitle) {
  if (control.matches('.imported-model')) return {label:translate('模型操作'), keys:['Shift+F10']};
  const label = translate(control.dataset.tooltip || '') || control.getAttribute('aria-label') ||
    nativeTitle || control.querySelector(':scope > span')?.textContent.trim() || control.textContent.trim();
  if (control.matches('#artifact-info > summary')) return {label:translate('模型信息'), prefix:translate('聚焦后'), keys:['Enter']};
  if (control.id === 'projection-toggle') return {label, keys:['P', translate('小键盘 5')]};
  const shortcuts = control.getAttribute('aria-keyshortcuts');
  if (shortcuts) return {label, keys:shortcuts.split(/\s+/).filter(Boolean).map(key => key.replace('Control+', 'Ctrl+').replace('Escape','Esc'))};
  if (control.classList.contains('panel-close')) return {label, keys:['Esc']};
  if (control.matches('button:not(:disabled), summary, a[href]')) return {label, prefix:translate('聚焦后'), keys:['Enter']};
  return {label, keys:[]};
}

export function initControlHints() {
  const tip = document.createElement('div');
  tip.id = 'material-tooltip';
  tip.className = 'material-tooltip control-hint';
  tip.setAttribute('role', 'tooltip');
  tip.dataset.userContent = '';
  tip.hidden = true;
  document.body.append(tip);
  let active, timer, nativeTitle, lastCopy;
  const watch = new MutationObserver(refresh);
  function hide() {
    clearTimeout(timer);
    watch.disconnect();
    if (active) {
      const remaining = (active.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== tip.id);
      if (remaining.length) active.setAttribute('aria-describedby', remaining.join(' '));
      else active.removeAttribute('aria-describedby');
      if (nativeTitle && !active.hasAttribute('title')) active.title = nativeTitle;
    }
    active = null;
    nativeTitle = '';
    lastCopy = '';
    tip.hidden = true;
  }
  function position() {
    const rect = active.getBoundingClientRect();
    const box = tip.getBoundingClientRect();
    const left = Math.max(8, Math.min(innerWidth - box.width - 8, rect.left + (rect.width - box.width) / 2));
    const above = rect.top - box.height - 7;
    const top = above >= 8 ? above : Math.max(8, Math.min(innerHeight - box.height - 8, rect.bottom + 7));
    // An open native dialog can itself be a fixed-position containing block.
    tip.style.left = '0px';
    tip.style.top = '0px';
    const origin = tip.getBoundingClientRect();
    tip.style.left = left - origin.left + 'px';
    tip.style.top = top - origin.top + 'px';
  }
  function refresh() {
    if (!active) return;
    if (!active.isConnected || !active.getClientRects().length || active.closest('[inert], .glass-exiting')) {hide(); return;}
    if (tip.hidden) return;
    if (active.hasAttribute('title')) {nativeTitle = active.title; active.removeAttribute('title');}
    const {label, prefix, keys} = hintFor(active, nativeTitle);
    if (!label) {hide(); return;}
    const copy = [label, prefix, ...keys].join('|');
    if (copy !== lastCopy) {
      lastCopy = copy;
      const name = document.createElement('span');
      name.textContent = label;
      tip.replaceChildren(name);
      if (keys.length) {
        const group = document.createElement('span');
        group.className = 'hint-keys';
        if (prefix) group.append(prefix + ' ');
        for (const key of keys) {
          const cap = document.createElement('kbd');
          cap.textContent = key;
          group.append(cap);
        }
        tip.append(group);
      }
    }
    position();
  }
  function schedule(control, delay) {
    if (!control || document.body.classList.contains('card-dragging')) {hide(); return;}
    if (control === active) return;
    hide();
    active = control;
    timer = setTimeout(() => {
      if (!active.isConnected || !active.getClientRects().length) {hide(); return;}
      const parent = active.closest('dialog[open]') || document.body;
      if (tip.parentElement !== parent) parent.append(tip);
      const ids = (active.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
      active.setAttribute('aria-describedby',[...new Set([...ids,tip.id])].join(' '));
      tip.hidden = false;
      watch.observe(active, {attributes:true,attributeFilter:['aria-label','aria-keyshortcuts','data-tooltip','title','disabled','hidden']});
      for (let ancestor=active.parentElement; ancestor && ancestor!==document.body; ancestor=ancestor.parentElement) {
        watch.observe(ancestor,{attributes:true,attributeFilter:['hidden','inert','open'],childList:true});
      }
      refresh();
    },delay);
  }
  document.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch' || event.buttons) return;
    const control = iconControl(event.target);
    if (control && !control.contains(event.relatedTarget)) schedule(control,250);
  });
  document.addEventListener('pointerout', event => {
    if (active?.contains(event.target) && !active.contains(event.relatedTarget)) hide();
  });
  document.addEventListener('focusin', event => {
    if (event.target.matches?.(':focus-visible')) schedule(iconControl(event.target),80);
  });
  document.addEventListener('focusout', event => {if (active?.contains(event.target)) hide();});
  document.addEventListener('pointerdown', hide, true);
  window.addEventListener('keydown', event => {if (event.key === 'Escape') hide();}, true);
  document.addEventListener('close', hide, true);
  for (const event of ['blur','resize','wupai-popover']) window.addEventListener(event, hide);
  window.addEventListener('languagechange', refresh);
  window.addEventListener('scroll', hide, true);
  return refresh;
}
