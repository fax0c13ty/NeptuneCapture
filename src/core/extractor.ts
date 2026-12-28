import { colorReader, Palette, type ColorReader } from './colors';
import { rootVariables, splitList } from './cssom';

class Scale {
  private weights = new Map<string, number>();

  add(value: string, weight: number) {
    if (value && value !== 'none') this.weights.set(value, (this.weights.get(value) ?? 0) + weight);
  }

  top(limit = 5) {
    return [...this.weights].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([value]) => value);
  }
}

const buttons = 'button,[role="button"],input[type="submit"],input[type="button"]';
const fields = 'input,textarea,select,[role="textbox"]';
const cards = 'article,[class*="card" i],[class*="tile" i],[role="listitem"]';
const landmarks = 'header,nav,main,section,aside,footer,[role="banner"],[role="main"],[role="navigation"],[role="contentinfo"]';
const sides = ['top', 'right', 'bottom', 'left'];
const corners = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];

function* walk(root: Element | ShadowRoot, host: Element): Generator<Element> {
  const visibleBranch = (element: Element) => {
    if (element === host) return false;
    const style = getComputedStyle(element);
    return style.display !== 'none' && style.opacity !== '0' && style.contentVisibility !== 'hidden';
  };
  if (root instanceof Element && !visibleBranch(root)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
    acceptNode: element => element instanceof Element && visibleBranch(element)
      ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
  });
  let node: Node | null = root instanceof Element ? root : walker.nextNode();
  while (node instanceof Element) {
    yield node;
    if (node.shadowRoot) yield* walk(node.shadowRoot, host);
    node = walker.nextNode();
  }
}

function directText(el: Element) {
  for (let node = el.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === Node.TEXT_NODE && /\S/.test(node.nodeValue ?? '')) return true;
  }
  return false;
}

function fontRole(el: Element, style: CSSStyleDeclaration) {
  const heading = el.closest('h1,h2,h3,h4');
  if (heading) return heading.localName;
  if (el.matches(buttons)) return 'button';
  if (el.matches(fields)) return 'input';
  if (el.closest('p')) return 'p';
  if (/mono|consolas|courier|menlo/i.test(style.fontFamily)) return 'mono';
  return 'body';
}

function layout(el: Element, style: CSSStyleDeclaration) {
  const label = el.getAttribute('role') || el.localName;
  const parts = [style.display];
  if (style.display.includes('grid') && style.gridTemplateColumns !== 'none') {
    const tracks = style.gridTemplateColumns.replace(/\[.*?\]/g, '').trim().split(/\s+(?![^(]*\))/);
    parts.push(`${tracks.length} cols`);
    if (tracks.length <= 6) parts.push(tracks.join(' '));
  }
  if (style.display.includes('flex')) parts.push(style.flexDirection, style.justifyContent, style.alignItems);
  if (style.gap !== 'normal') parts.push(`gap:${style.gap}`);
  if (style.maxWidth !== 'none') parts.push(`max-width:${style.maxWidth}`);
  if (style.padding !== '0px') parts.push(`padding:${style.padding}`);
  return `${label} [${parts.join('; ')}]`;
}

function effects(value: string, read: ColorReader) {
  return value.replace(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\([^()]*\)/gi,
    color => read(color)?.hex ?? 'transparent');
}

export async function extractDesignSystem(host: HTMLElement, signal: AbortSignal) {
  signal.throwIfAborted();
  const read = colorReader();
  const palette = new Palette();
  const controls = new Palette();
  const fonts = new Map<string, Scale>();
  const radii = { button: new Scale(), input: new Scale(), card: new Scale(), other: new Scale() };
  const borders = new Scale(), spacing = new Scale(), widths = new Scale();
  const shadows = new Scale(), hard = new Scale(), blur = new Scale(), patterns = new Scale();
  const blueprint: string[] = [];
  const depths = new WeakMap<Element, number>();
  const viewport = innerWidth * innerHeight;
  let scanned = 0, visited = 0, start = performance.now();
  const root = rootVariables();

  for (const el of walk(document.documentElement, host)) {
    if (++visited % 64 === 0 && performance.now() - start >= 8) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      signal.throwIfAborted();
      start = performance.now();
    }
    const s = getComputedStyle(el);
    if (s.visibility !== 'visible') continue;
    const rect = el.getBoundingClientRect();
    const area = Math.min(viewport, rect.width * rect.height);
    if (!area) continue;
    scanned++;
    const button = el.matches(buttons), input = el.matches(fields);
    const text = directText(el);
    const bg = read(s.backgroundColor);
    const ink = read(s.color);
    const interactive = button || input || el.matches('a,[role="link"]');
    const inControl = interactive || el.closest('button,a,[role="button"],[role="link"]');
    const paintsForRole = inControl ? controls : palette;
    paintsForRole.add('background', bg, area);
    if (text || input) paintsForRole.add('text', ink, area);
    if (interactive) {
      // Prefer the actual CTA fill, not its usually white foreground.
      const candidates = [bg, text || input ? ink : null, parseFloat(s.borderTopWidth) ? read(s.borderTopColor) : null];
      const accent = candidates.find(c => c && Math.hypot(c.lab[1], c.lab[2]) >= 25);
      if (accent || button) palette.add('accent', accent ?? bg ?? ink, area);
    }

    if (text || button || input || el.matches('h1,h2,h3,h4,p')) {
      const role = fontRole(el, s);
      const scale = fonts.get(role) ?? new Scale();
      scale.add(`${s.fontFamily}; ${s.fontSize}/${s.lineHeight}; ${s.fontWeight}; tracking ${s.letterSpacing}`, area);
      fonts.set(role, scale);
    }

    const spaces = new Set([s.rowGap, s.columnGap]);
    const paints = new Set<string>();
    const edges = new Set<string>();
    for (const side of sides) {
      spaces.add(s.getPropertyValue(`margin-${side}`));
      spaces.add(s.getPropertyValue(`padding-${side}`));
      const key = `border-${side}`;
      const width = s.getPropertyValue(`${key}-width`);
      const kind = s.getPropertyValue(`${key}-style`);
      if (parseFloat(width) <= 0 || kind === 'none' || kind === 'hidden') continue;
      const paint = read(s.getPropertyValue(`${key}-color`));
      if (!paint) continue;
      if (!paints.has(paint.hex)) palette.add('border', paint, area);
      paints.add(paint.hex);
      edges.add(`${width} ${kind} ${paint.hex}`);
    }
    for (const edge of edges) borders.add(edge, area);
    for (const space of spaces) {
      if (space.endsWith('px') && parseFloat(space) > 0 && parseFloat(space) <= 256) spacing.add(space, area);
    }
    const group = button ? 'button' : input ? 'input' : el.matches(cards) ? 'card' : 'other';
    for (const radius of new Set(corners.map(c => s.getPropertyValue(`border-${c}-radius`)))) {
      radii[group].add(radius, area);
    }
    if (s.boxShadow !== 'none' && s.boxShadow.length < 512) {
      const shadow = effects(s.boxShadow, read);
      shadows.add(shadow, area);
      for (const layer of splitList(shadow)) {
        const [x, y, softness = 0, spread = 0] = (layer.match(/-?[\d.]+px/g) ?? []).map(parseFloat);
        if ((x || y) && !softness && !spread) hard.add(layer, area);
      }
    }
    if (s.backdropFilter.includes('blur(')) blur.add(s.backdropFilter, area);
    const image = s.backgroundImage;
    if (image.length < 700 && image.includes('gradient(') && !image.includes('url(')) {
      patterns.add(`${effects(image, read)}; size:${s.backgroundSize}; repeat:${s.backgroundRepeat}`, area);
    }
    if (s.maxWidth !== 'none' && parseFloat(s.maxWidth) >= 320 && s.maxWidth.endsWith('px')) {
      widths.add(s.maxWidth, area);
    }
    if (blueprint.length < 32 && el.matches(landmarks)) {
      const parent = el.parentElement?.closest(landmarks);
      const depth = parent ? (depths.get(parent) ?? 0) + 1 : 0;
      depths.set(el, depth);
      blueprint.push(`${'  '.repeat(depth)}- ${layout(el, s)}`);
    }
  }
  // Only use controls as a fallback on pages without ordinary painted content.
  const background = palette.rank('background');
  const text = palette.rank('text');
  return {
    ...root, scanned, blueprint,
    colors: {
      background: background.length ? background : controls.rank('background'),
      text: text.length ? text : controls.rank('text'),
      accent: palette.rank('accent'), border: palette.rank('border'),
    },
    typography: Object.fromEntries([...fonts].map(([key, scale]) => [key, scale.top(key === 'body' ? 3 : 1)])),
    radii: Object.fromEntries(Object.entries(radii).map(([key, scale]) => [key, scale.top(4)])),
    borders: borders.top(), shadows: shadows.top(), hard: hard.top(),
    blur: blur.top(), patterns: patterns.top(4), widths: widths.top(),
    spacing: spacing.top(14).sort((a, b) => parseFloat(a) - parseFloat(b)),
  };
}

export type DesignDNA = Awaited<ReturnType<typeof extractDesignSystem>>;
