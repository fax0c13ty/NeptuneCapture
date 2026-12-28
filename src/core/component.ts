import { colorReader, type ColorReader } from './colors';
import { stateRules } from './cssom';

const skip = new Set(['script', 'style', 'link', 'base', 'meta', 'template', 'noscript',
  'iframe', 'object', 'embed', 'source', 'track', 'foreignobject', 'animate', 'set']);
const empty = new Set(['img', 'input', 'br', 'hr', 'wbr', 'col', 'area']);
const common = ['class', 'id', 'role', 'aria-label', 'aria-hidden', 'alt', 'type', 'placeholder'];
const svgAttributes = ['viewBox', 'width', 'height', 'fill', 'stroke', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'fill-rule', 'clip-rule', 'transform', 'd', 'cx', 'cy', 'r', 'rx', 'ry',
  'x', 'y', 'x1', 'y1', 'x2', 'y2', 'points', 'opacity'];
const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function skeleton(element: Element, host: HTMLElement) {
  let remaining = 3600, nodes = 80, preview = '';
  function write(node: Node, depth: number): string {
    nodes--;
    if (node instanceof Text) {
      const text = node.data.slice(0, 320).replace(/\s+/g, ' ').replace(/\bdata:\S+/gi, '');
      if (preview.length < 90 && text.trim()) preview += ` ${text.trim()}`;
      const escaped = escape(text).slice(0, remaining);
      remaining -= escaped.length;
      return escaped;
    }
    if (!(node instanceof Element) || node === host || node.hasAttribute('hidden')) return '';
    const tag = node.localName;
    if (skip.has(tag.toLowerCase()) || !/^[\w:-]+$/.test(tag) || node.matches('input[type=hidden]')) return '';
    const names = node instanceof SVGElement ? [...common, ...svgAttributes] : common;
    let html = `<${tag}`;
    if (tag === 'use') {
      const ref = node.getAttribute('href') || node.getAttribute('xlink:href');
      if (ref && /^#[\w.-]+$/.test(ref)) html += ` href="${ref}"`;
    }
    for (const name of names) {
      const value = node.getAttribute(name);
      if (!value || value.length > (name === 'd' ? 1200 : 240) || /url\(|data:|javascript:/i.test(value)) continue;
      const attr = ` ${name}="${escape(value)}"`;
      if (attr.length + html.length < remaining) html += attr;
    }
    for (const flag of ['disabled', 'muted', 'loop', 'autoplay', 'playsinline']) {
      if (node.hasAttribute(flag)) html += ` ${flag}`;
    }
    html += '>';
    remaining -= html.length;
    if (empty.has(tag)) return html;
    if (depth < 8 && tag !== 'textarea' && !(node instanceof HTMLElement && node.isContentEditable)) {
      for (const child of node.childNodes) {
        if (remaining < 20 || nodes <= 0) break;
        html += write(child, depth + 1);
      }
    }
    return `${html}</${tag}>`;
  }
  const html = write(element, 0);
  const hint = element.getAttribute('aria-label') || element.getAttribute('alt') ||
    (element.classList.length ? `.${element.classList[0]}` : element.localName);
  return { html, preview: (preview.trim() || hint).slice(0, 90) };
}

const keys = [
  'display', 'position', 'box-sizing', 'padding', 'margin', 'gap', 'background-color', 'color',
  'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-transform',
  'text-align', 'border', 'border-radius', 'box-shadow', 'backdrop-filter', 'transition',
  'transform', 'translate', 'scale', 'opacity', 'max-width', 'overflow',
];
const defaults: Record<string, string> = {
  position: 'static', gap: 'normal', 'letter-spacing': 'normal', transition: 'all',
  opacity: '1', overflow: 'visible', 'text-align': 'start', 'background-color': 'transparent',
};

function declarations(s: CSSStyleDeclaration, read: ColorReader, pseudo = false) {
  const names = [...keys];
  if (s.display.includes('flex')) names.push('flex-direction', 'flex-wrap');
  if (s.display.includes('grid')) names.push('grid-template-columns', 'grid-template-rows', 'grid-auto-flow');
  if (/flex|grid/.test(s.display)) names.push('align-items', 'justify-content');
  if (!s.border) names.push('border-top', 'border-right', 'border-bottom', 'border-left');
  if (s.backgroundImage.includes('gradient(')) names.push('background-image', 'background-size');
  if (s.position !== 'static') names.push('inset', 'z-index');
  if (pseudo) names.push('content', 'width', 'height', 'clip-path');
  const result: string[] = [];
  for (const name of names) {
    let value = s.getPropertyValue(name);
    if (!value || value.length > 700 || /url\(|data:/i.test(value)) continue;
    if (value === 'none' || value === defaults[name] || /^0px none /.test(value)) continue;
    if (value === '0px' && /^(margin|padding|border-radius)$/.test(name)) continue;
    if (name !== 'content') value = value.replace(/(?:rgba?|oklch|oklab|color|lch|lab)\([^()]*\)/gi,
      token => read(token)?.hex ?? 'transparent');
    if (value !== defaults[name]) result.push(`${name}:${value}`);
  }
  return result.join(';');
}

export function dimensions(rect: DOMRect) {
  return `${Math.round(rect.width)}×${Math.round(rect.height)}`;
}

export function captureComponent(element: Element, host: HTMLElement) {
  const read = colorReader();
  const pseudo: string[] = [];
  for (const name of ['::before', '::after']) {
    const s = getComputedStyle(element, name);
    const graphic = s.backgroundImage !== 'none' || read(s.backgroundColor) ||
      [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth].some(w => parseFloat(w) > 0);
    if (s.display !== 'none' && (graphic || !['none', 'normal'].includes(s.content))) {
      pseudo.push(`${name}{${declarations(s, read, true)}}`);
    }
  }
  return {
    ...skeleton(element, host),
    tag: element.localName,
    size: dimensions(element.getBoundingClientRect()),
    sampled: [':hover', ':focus', ':active'].filter(state => element.matches(state)).join(''),
    css: declarations(getComputedStyle(element), read),
    pseudo,
    states: stateRules(element),
  };
}

export type Captured = ReturnType<typeof captureComponent>;
