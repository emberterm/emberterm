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

/**
 * Black or white, whichever reads better on `color`. Pure black and white, because one of the two
 * always reaches 4.5 to 1. `behind` is what shows through a color with an alpha channel.
 */
export function readableOn(color: string, behind = "#000000"): string {
  const top = parseHex(color);
  if (!top) return "#ffffff";
  const under = parseHex(behind)?.rgb ?? [0, 0, 0];
  const l = luminance(top.rgb.map((v, i) => v * top.alpha + under[i] * (1 - top.alpha)) as Rgb);
  return (l + 0.05) / 0.05 > 1.05 / (l + 0.05) ? "#000000" : "#ffffff";
}
