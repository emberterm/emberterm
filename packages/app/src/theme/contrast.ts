type Rgb = [number, number, number];

/** #rgb, #rgba, #rrggbb or #rrggbbaa; null for anything else. */
function parseHex(color: string): { rgb: Rgb; alpha: number } | null {
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color.trim());
  if (!m) return null;
  const hex = m[1].length <= 4 ? [...m[1]].map((c) => c + c).join("") : m[1];
  const channel = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return { rgb: [channel(0), channel(2), channel(4)], alpha: hex.length === 8 ? channel(6) / 255 : 1 };
}

/** WCAG relative luminance, 0 to 1. */
function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const ratio = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * Black or white, whichever reads better on `color`. Pure black and white, because one of the two
 * always reaches 4.5 to 1. `behind` is what shows through a color with an alpha channel.
 */
export function readableOn(color: string, behind = "#000000"): string {
  const top = parseHex(color);
  if (!top) return "#ffffff";
  const under = parseHex(behind)?.rgb ?? [0, 0, 0];
  const l = luminance(top.rgb.map((v, i) => v * top.alpha + under[i] * (1 - top.alpha)) as Rgb);
  return ratio(l, 0) > ratio(l, 1) ? "#000000" : "#ffffff";
}

/** WCAG contrast ratio, 1 to 21; NaN for a color it cannot read, which fails every check. */
export function contrast(a: string, b: string): number {
  const [x, y] = [a, b].map((c) => luminance(parseHex(c)?.rgb ?? [NaN, NaN, NaN]));
  return ratio(x, y);
}

/**
 * `share` of `color` in `base`, as hex: xterm cannot read CSS color-mix(). Alpha is ignored.
 * Undefined for a color it cannot read.
 */
export function mix(color: string, base: string, share: number): string | undefined {
  const [top, under] = [parseHex(color), parseHex(base)];
  if (!top || !under) return undefined;
  return "#" + top.rgb.map((v, i) => Math.round(v * share + under.rgb[i] * (1 - share)).toString(16).padStart(2, "0")).join("");
}
