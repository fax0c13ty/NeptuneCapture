import { captureComponent, dimensions, type Captured } from './component';

// Full-tile links can cover every visible child of a product banner.
function visualTarget(el: Element) {
  const parent = el.parentElement;
  if (!parent || !el.matches('a:empty') || parent.childElementCount < 2 ||
      getComputedStyle(el).position !== 'absolute') return el;
  const a = el.getBoundingClientRect(), b = parent.getBoundingClientRect();
  return Math.abs(a.width - b.width) < 3 && Math.abs(a.height - b.height) < 3 ? parent : el;
}

export function startInspector(host: HTMLElement, shadow: ShadowRoot, onCapture: (item: Captured) => void) {
  const events = new AbortController();
  const { signal } = events;
  const box = document.createElement('div');
  const badge = document.createElement('div');
  box.className = 'target-box';
  badge.className = 'target-label';
  box.setAttribute('aria-hidden', 'true');
  badge.setAttribute('aria-hidden', 'true');
  shadow.append(box, badge);
  let point: { x: number; y: number } | null = null;
  let frame = 0;
  function hide() {
    point = null;
    cancelAnimationFrame(frame);
    frame = 0;
    box.hidden = badge.hidden = true;
  }
  function paint() {
    frame = 0;
    if (!point) return;
    const { x, y } = point;
    let el = document.elementFromPoint(x, y);
    while (el?.shadowRoot && el !== host) {
      const child = el.shadowRoot.elementFromPoint(x, y);
      if (!child || child === el) break;
      el = child;
    }
    if (!el || el === host) return hide();
    const target = visualTarget(el);
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return hide();
    box.style.transform = `translate(${rect.left}px,${rect.top}px)`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;
    badge.textContent = `${target.localName} · ${dimensions(rect)}`;
    const left = Math.max(0, Math.min(rect.x, innerWidth - badge.textContent.length * 7 - 22));
    const top = Math.max(0, Math.min(rect.top > 28 ? rect.top - 27 : rect.top + 3, innerHeight - 25));
    badge.style.transform = `translate(${left}px,${top}px)`;
    box.hidden = badge.hidden = false;
  }
  function schedule() {
    if (point && !frame) frame = requestAnimationFrame(paint);
  }
  hide();
  window.addEventListener('pointermove', event => {
    if (event.composedPath().includes(host)) return hide();
    point = { x: event.clientX, y: event.clientY };
    schedule();
  }, { capture: true, passive: true, signal });
  window.addEventListener('scroll', schedule, { capture: true, passive: true, signal });
  window.addEventListener('resize', schedule, { signal });
  window.addEventListener('blur', hide, { signal });
  document.documentElement.addEventListener('pointerleave', hide, { signal });
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const) {
    window.addEventListener(type, event => {
      if (event.button !== 0 || !event.isTrusted) return;
      const path = event.composedPath();
      if (path.includes(host) || !(path[0] instanceof Element)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (type === 'click') onCapture(captureComponent(visualTarget(path[0]), host));
    }, { capture: true, signal });
  }
  return () => {
    events.abort();
    hide();
    badge.remove();
    box.remove();
  };
}

export function enableDrag(panel: HTMLElement, handle: HTMLElement) {
  const controller = new AbortController();
  const { signal } = controller;
  let drag: { id: number; x: number; y: number } | undefined;
  function move(x: number, y: number) {
    const left = Math.max(0, Math.min(x, document.documentElement.clientWidth - panel.offsetWidth - 4));
    const top = Math.max(0, Math.min(y, innerHeight - panel.offsetHeight - 5));
    panel.style.inset = '0 auto auto 0';
    panel.style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`;
  }
  function constrain() {
    if (!panel.style.transform) return;
    const rect = panel.getBoundingClientRect();
    move(rect.x, rect.y);
  }
  handle.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element) || event.target.closest('button')) return;
    event.preventDefault();
    const rect = panel.getBoundingClientRect();
    drag = { id: event.pointerId, x: event.clientX - rect.x, y: event.clientY - rect.y };
    handle.setPointerCapture(event.pointerId);
  }, { signal });
  handle.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) move(event.clientX - drag.x, event.clientY - drag.y);
  }, { signal });
  handle.addEventListener('lostpointercapture', () => { drag = undefined; }, { signal });
  window.addEventListener('resize', constrain, { signal });
  const observer = new ResizeObserver(constrain);
  observer.observe(panel);
  return () => { observer.disconnect(); controller.abort(); };
}
