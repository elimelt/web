// What the three plots share: scales, axes and number formats. Each plot is
// drawn twice, for a wide column and for a phone, so its text keeps its size.

export interface Layout { name: "wide" | "phone"; w: number; h: number; left: number; right: number; top: number; bottom: number }
export type Scale = (v: number) => number;

export const f = (v: number): string => String(Math.round(v * 10) / 10);
export const log = (a: number, b: number, from: number, to: number): Scale => (v) => from + (Math.log(v / a) / Math.log(b / a)) * (to - from);
export const linear = (a: number, b: number, from: number, to: number): Scale => (v) => from + ((v - a) / (b - a)) * (to - from);

export const text = (x: number, y: number, words: string, cls = "", anchor = "start"): string =>
  `<text x="${f(x)}" y="${f(y)}" class="${cls}" text-anchor="${anchor}">${words}</text>`;
/** Text on a margin of the page's own colour, for a label that a line may cross. */
export const label = (x: number, y: number, words: string, cls = "", anchor = "start"): string => text(x, y, words, "halo", anchor) + text(x, y, words, cls, anchor);
export const line = (points: [number, number][], cls: string): string => `<polyline class="${cls}" points="${points.map(([x, y]) => `${f(x)},${f(y)}`).join(" ")}"/>`;

export function axes(l: Layout, x: Scale, y: Scale, xs: [number, string][], ys: [number, string][], across: string): string {
  const base = l.h - l.bottom;
  return `<g class="axis">${ys.map(([v, s]) => `<path d="M${l.left} ${f(y(v))}H${l.w - l.right}"/>${text(l.left - 6, y(v) + 4, s, "", "end")}`).join("")}
${xs.map(([v, s]) => `<path class="tick" d="M${f(x(v))} ${base}v4"/>${text(x(v), base + 20, s, "", "middle")}`).join("")}
${text((l.left + l.w - l.right) / 2, base + 38, across, "", "middle")}</g>`;
}

export const svg = (l: Layout, label: string, inside: string): string =>
  `<svg class="${l.name}" viewBox="0 0 ${l.w} ${l.h}" role="img" aria-label="${label}">${inside}</svg>`;

export const both = (wide: Layout, phone: Layout, draw: (l: Layout) => string): string => draw(wide) + draw(phone);

export const num = (v: number): string => v.toLocaleString("en-US", { maximumFractionDigits: v < 100 ? 1 : 0 });
export const whole = (v: number): string => Math.round(v).toLocaleString("en-US");
