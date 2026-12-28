// Split only at top level: :is(), gradients and quoted values contain commas.
export function splitList(value: string): string[] {
  const result: string[] = [];
  let depth = 0, start = 0, quote = '';
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '\\') i++;
    else if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (!depth && char === ',') {
      result.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  result.push(value.slice(start).trim());
  return result;
}

export function walkStyles(scope: Document | ShadowRoot, visit: (selector: string, style: CSSStyleDeclaration) => void) {
  const seen = new Set<CSSStyleSheet>();
  const active = (media: MediaList) => !media.mediaText || matchMedia(media.mediaText).matches;
  let inaccessible = 0;

  function walk(rules: CSSRuleList, parent = '') {
    for (const rule of rules) {
      if (rule instanceof CSSImportRule) {
        if (rule.styleSheet && active(rule.media)) sheet(rule.styleSheet);
        continue;
      }
      if (rule instanceof CSSMediaRule && !active(rule.media)) continue;
      if (rule instanceof CSSSupportsRule && !CSS.supports(rule.conditionText)) continue;
      if (rule instanceof CSSStyleRule) {
        let selector = rule.selectorText;
        if (parent) {
          selector = splitList(selector).map(s => s.includes('&')
            ? s.replaceAll('&', () => parent) : `${parent} ${s}`).join(', ');
        }
        visit(selector, rule.style);
        if (rule.cssRules?.length) walk(rule.cssRules, `:is(${selector})`);
      } else if (rule instanceof CSSGroupingRule) {
        walk(rule.cssRules, parent);
      }
    }
  }

  function sheet(source: CSSStyleSheet) {
    if (seen.has(source) || source.disabled || !active(source.media)) return;
    seen.add(source);
    let rules: CSSRuleList;
    try {
      rules = source.cssRules;
    } catch {
      // Cross-origin sheets affect computed styles, but CSSOM may deny access.
      inaccessible++;
      return;
    }
    walk(rules);
  }

  for (const source of [...scope.styleSheets, ...scope.adoptedStyleSheets]) sheet(source);
  return inaccessible;
}

export function rootVariables() {
  const root = document.documentElement;
  const names = new Set<string>();
  function collect(style: CSSStyleDeclaration) {
    for (const name of style) if (name.startsWith('--')) names.add(name);
  }
  collect(root.style);
  const inaccessible = walkStyles(document, (selector, style) => {
    if (!selector.includes(':root') && !selector.includes('html')) return;
    try {
      if (root.matches(selector)) collect(style);
    } catch {
      // Some CSS selectors have no equivalent in Element.matches.
    }
  });
  const computed = getComputedStyle(root);
  const design = /color|primary|secondary|accent|brand|background|surface|muted|foreground|text|font|line-height|spacing|space|gap|size|radius|border|shadow|width|grid|duration|ease|gradient|theme|(?:^|-)(?:bg|fg|ink|ring|cta|card)(?:-|$)/i;
  const variables: Record<string, string> = {};
  let count = 0;
  for (const name of [...names].sort((a, b) => Number(design.test(b)) - Number(design.test(a)))) {
    if (/token|password|secret|api-key|session|auth|analytics|^--tw-/i.test(name)) continue;
    const value = computed.getPropertyValue(name).trim();
    if (!value || value.length > 180 || /url\(|data:|https?:|[;{}<>`]/i.test(value)) continue;
    if (!design.test(name) && !/^(#|rgba?\(|hsla?\(|oklch\(|[-.\d]+(px|r?em|%|ms|s)$)/i.test(value)) continue;
    variables[name] = value;
    if (++count === 40) break;
  }
  return { variables, inaccessible };
}

export function stateRules(element: Element) {
  const scope = element.getRootNode();
  const rules = new Set<string>();
  if (!(scope instanceof Document || scope instanceof ShadowRoot)) return [];
  const pattern = /(?<!\\):(?:hover|focus-visible|focus|active)(?![\w-])/g;
  walkStyles(scope, (selectors, style) => {
    if (rules.size >= 12 || !style.length || !selectors.match(pattern)) return;
    for (const selector of splitList(selectors)) {
      if (!selector.match(pattern)) continue;
      const base = selector.replace(pattern, ':is(*)').replace(/::(?:before|after)$/, '');
      try {
        if (!element.matches(base)) continue;
      } catch {
        continue;
      }
      const declarations = style.cssText.replace(/url\((?:"[^"]*"|'[^']*'|[^)])*\)/gi, 'none');
      if (selector.length <= 240 && declarations.length <= 800) rules.add(`${selector}{${declarations}}`);
    }
  });
  return [...rules];
}
