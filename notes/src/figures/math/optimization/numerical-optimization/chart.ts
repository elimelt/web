// A small line chart drawn twice, once for the column and once for a phone, so
// that its text keeps its size on both. The page shows the one that fits.

export interface Box { w: number; h: number; left: number; right: number; top: number; bottom: number }
export type Scale = (v: number) => number;

export const linear = (from: number, to: number, a: number, b: number): Scale => (v) => a + ((v - from) / (to - from)) * (b - a);
export const log = (from: number, to: number, a: number, b: number): Scale => (v) => a + (Math.log(v / from) / Math.log(to / from)) * (b - a);

export const line = (points: [number, number][], x: Scale, y: Scale): string => points.map(([a, b], i) => `${i ? "L" : "M"}${x(a).toFixed(1)} ${y(b).toFixed(1)}`).join("");
export const text = (x: number, y: number, words: string, cls = "", anchor = "start"): string => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}"${cls ? ` class="${cls}"` : ""}>${words}</text>`;

export function twice(draw: (w: number, narrow: boolean) => { h: number; body: string }, label: string): string {
  return [[656, false], [345, true]]
    .map(([w, narrow]) => {
      const { h, body } = draw(w as number, narrow as boolean);
      return `<svg class="${narrow ? "oc-narrow" : "oc-wide"}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${body}</svg>`;
    })
    .join("");
}
