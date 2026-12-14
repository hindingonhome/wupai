// Retired surfaces stop receiving input as soon as they begin fading.
export function dismissGlass(element, after) {
  element.inert = true;
  element.setAttribute('aria-hidden', 'true');
  element.classList.add('glass-exiting');
  const remove = () => {
    element.remove();
    after?.();
  };
  if (!element.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches || !element.animate) {
    remove();
    return;
  }
  const opacity = getComputedStyle(element).opacity;
  const fade = element.animate([{opacity}, {opacity: 0}], {
    duration: 145,
    easing: 'ease-in-out',
    fill: 'forwards'
  });
  fade.finished.then(remove, remove);
}
