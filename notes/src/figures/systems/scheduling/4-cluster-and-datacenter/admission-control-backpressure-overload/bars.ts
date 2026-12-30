// Bars by the second, drawn in an SVG that stretches to its box; labels and
// dots are HTML laid over it, so that nothing is squeezed on a phone.

/** Bars from `from` (per bar) up to `from + v`, in a box `seconds` wide and 100 high. */
export function bars(values: number[], max: number, from?: number[]): string {
  let d = "";
  values.forEach((v, i) => {
    const base = from?.[i] ?? 0;
    const y0 = 100 - (100 * Math.min(base, max)) / max;
    const y1 = 100 - (100 * Math.min(base + v, max)) / max;
    if (y0 - y1 > 0.05) d += `M${i + 0.08} ${y0.toFixed(1)}V${y1.toFixed(1)}h.84V${y0.toFixed(1)}z`;
  });
  return d;
}

export const box = (seconds: number, inner: string): string => `<svg viewBox="0 0 ${seconds} 100" preserveAspectRatio="none" aria-hidden="true">${inner}</svg>`;

export const path = (cls: string, d: string): string => `<path class="${cls}" d="${d}"/>`;

/** The recorded run, one dot a second. */
export const dots = (values: number[], max: number, seconds: number): string =>
  values.map((v, i) => `<i style="left:${(((i + 0.5) / seconds) * 100).toFixed(2)}%;bottom:${((100 * Math.min(v, max)) / max).toFixed(1)}%"></i>`).join("");
