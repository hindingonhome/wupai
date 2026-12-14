export function initDisclosures() {
  function refresh() {
    const summaries=document.querySelectorAll('.library-section>summary,.preference-section>summary');
    for (const summary of summaries) {
      if (summary.querySelector(':scope > .disclosure-chevron')) continue;
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.classList.add('disclosure-chevron');
      svg.setAttribute('viewBox','0 0 24 24');
      svg.setAttribute('aria-hidden','true');
      svg.innerHTML='<path d="M8 5L15 12L8 19"/>';
      summary.append(svg);
    }
  }
  // Only the library adds new sections once Preferences has been initialized.
  window.addEventListener('collectionrendered',refresh);
  refresh();
}
