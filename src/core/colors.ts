export interface Paint {
  hex: string;
  alpha: number;
  lab: [number, number, number];
}

// Linear sRGB -> XYZ (D65) -> CIELAB.
function lab(rgb: number[]): Paint['lab'] {
  const [r = 0, g = 0, b = 0] = rgb.map(byte => {
    const v = byte / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const f = (v: number) => v > 216 / 24389 ? Math.cbrt(v) : 841 / 108 * v + 4 / 29;
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function colorReader() {
  const cache = new Map<string, Paint | null>();
  let canvas: OffscreenCanvasRenderingContext2D | null = null;
  return (value: string): Paint | null => {
    const cached = cache.get(value);
    if (cached !== undefined) return cached;
    const match = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(value);
    let rgba: number[];
    if (match) {
      rgba = [...match.slice(1, 4).map(Number), Math.round(Number(match[4] ?? 1) * 255)];
    } else {
      // Chrome preserves modern color spaces (including oklch and display-p3).
      canvas ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
      if (!canvas) return null;
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = 'transparent';
      canvas.fillStyle = value;
      canvas.fillRect(0, 0, 1, 1);
      rgba = Array.from(canvas.getImageData(0, 0, 1, 1).data);
    }
    const alpha = rgba[3];
    const hex = '#' + rgba.slice(0, alpha === 255 ? 3 : 4)
      .map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
    const paint = alpha ? { hex, alpha, lab: lab(rgba.slice(0, 3)) } : null;
    cache.set(value, paint);
    return paint;
  };
}

export type ColorReader = ReturnType<typeof colorReader>;
export const roles = ['background', 'text', 'accent', 'border'] as const;
export type Role = typeof roles[number];
export type Swatch = { hex: string; percent: number };

type Weight = { area: number; count: number };

export class Palette {
  private readonly samples: Record<Role, Map<Paint, Weight>> = {
    background: new Map(), text: new Map(), accent: new Map(), border: new Map(),
  };

  add(role: Role, paint: Paint | null, area: number) {
    if (!paint) return;
    const map = this.samples[role];
    const score = map.get(paint) ?? { area: 0, count: 0 };
    score.area += area;
    score.count++;
    map.set(paint, score);
  }

  rank(role: Role): Swatch[] {
    const entries = [...this.samples[role]].sort((a, b) => b[1].area - a[1].area);
    const groups: { paint: Paint; weight: Weight }[] = [];
    let total = 0;
    for (const [paint, weight] of entries) {
      total += weight.area;
      const [l, a, b] = paint.lab;
      const near = groups.find(({ paint: p }) => p.alpha === paint.alpha &&
        Math.hypot(l - p.lab[0], a - p.lab[1], b - p.lab[2]) < 2.5);
      if (near) {
        near.weight.area += weight.area;
        near.weight.count += weight.count;
      } else if (groups.length < 96) {
        // Bound comparisons even on charts with thousands of unique colors.
        groups.push({ paint, weight: { ...weight } });
      }
    }
    return groups.sort((a, b) => b.weight.area - a.weight.area || b.weight.count - a.weight.count)
      .filter(({ weight }, i) => i === 0 || weight.area >= total * 0.005 || weight.count >= 3)
      .slice(0, role === 'accent' ? 3 : 2)
      .map(({ paint, weight }) => ({ hex: paint.hex, percent: +(weight.area / total * 100).toFixed(1) }));
  }
}
