// A grid of values as SVG: one path per shade, equal neighbours in a row drawn
// as one run, so a 28x28 map is a few kilobytes and follows the text's colour.

const SHADES = 12;

/** Paths for an n x n grid; `top` is the value drawn at full strength. */
export function heat(values: ArrayLike<number>, n: number, top: number): string {
  const runs: string[] = new Array(SHADES + 1).fill("");
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; ) {
      const shade = (at: number) => Math.min(SHADES, Math.max(0, Math.round((values[y * n + at] / (top || 1)) * SHADES)));
      const s = shade(x);
      let end = x + 1;
      while (end < n && shade(end) === s) end++;
      if (s) runs[s] += `M${x} ${y}h${end - x}v1H${x}z`;
      x = end;
    }
  return runs.map((d, s) => (d ? `<path d="${d}" opacity="${(s / SHADES).toFixed(2)}"/>` : "")).join("");
}

/** The grid in a square of its own; `extra` is drawn on top of the shades. */
export const picture = (values: ArrayLike<number>, n: number, top: number, attrs: string, extra = ""): string =>
  `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" ${attrs}>${heat(values, n, top)}${extra}</svg>`;
