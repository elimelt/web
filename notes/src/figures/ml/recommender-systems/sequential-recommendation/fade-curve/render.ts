// Hit rate against how fast old books fade, from data.json (figures.py). The
// left end counts every book alike, the right end little but the last one.

import data from "./data.json" with { type: "json" };

const W = 560;
const H = 270;
const L = 46;
const R = 16;
const T = 14;
const B = 46;
const TOP = 25;

/** Half-lives from slow to fast; null is no fade. */
const xs = data.half as (number | null)[];
const lo = Math.log2(xs.at(-1) as number);
const hi = Math.log2(xs[1] as number);
const FIRST = L + 14;
const GAP = 44;
const X = (h: number | null): number => (h === null ? FIRST : FIRST + GAP + ((hi - Math.log2(h)) / (hi - lo)) * (W - R - FIRST - GAP));
const Y = (p: number): number => T + (1 - p / TOP) * (H - T - B);
const f = (x: number): string => x.toFixed(1);

/** A line with its name written beside point `at`. */
function line(cls: string, ys: number[], name: string, at: number, dx: number, dy: number, anchor = "start"): string {
  const pts = ys.map((y, i) => [X(xs[i]), Y(y)]);
  const path = pts.slice(1).map(([x, y], i) => `${i ? "L" : "M"}${f(x)} ${f(y)}`).join("");
  return `<g class="fc-${cls}"><path class="fc-join" d="M${f(pts[0][0])} ${f(pts[0][1])}L${f(pts[1][0])} ${f(pts[1][1])}"/><path d="${path}"/>${pts.map(([x, y]) => `<circle cx="${f(x)}" cy="${f(y)}" r="3"/>`).join("")}<text x="${f(pts[at][0] + dx)}" y="${f(pts[at][1] + dy)}" text-anchor="${anchor}">${name}</text></g>`;
}

/** A value above or below its point. The first ones start at the axis, clear of its numbers. */
const mark = (cls: string, i: number, y: number, up = true): string => `<text class="fc-value fc-${cls}"${i ? "" : ' style="text-anchor:start"'} x="${f(i ? X(xs[i]) : L + 4)}" y="${f(Y(y) + (up ? -9 : 18))}">${y.toFixed(1)}%</text>`;

export function render(): string {
  const grid = [0, 5, 10, 15, 20].map((p) => `<line class="fc-grid" x1="${L}" x2="${W - R + 4}" y1="${f(Y(p))}" y2="${f(Y(p))}"/><text class="fc-tick" x="${L - 6}" y="${f(Y(p) + 4)}" text-anchor="end">${p}${p === 20 ? "%" : ""}</text>`).join("");
  const ticks = ([[null, "never"], [100, "100"], [20, "20"], [5, "5"], [2, "2"], [1, "1"], [0.25, "¼"]] as [number | null, string][])
    .map(([h, t]) => `<text class="fc-tick" x="${f(X(h))}" y="${H - B + 18}" text-anchor="middle">${t}</text>`)
    .join("");
  const { cosine, ease, shuffled } = data;
  const top = (a: number[]) => a.indexOf(Math.max(...a));
  return `<p class="fc-title">Readers whose next book is in the top ten</p>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="With every book counted alike ${cosine[0]}% of next books are in the top ten. The share rises to ${Math.max(...cosine)}% as old books fade faster, and falls to ${cosine.at(-1)}% when little but the last book counts. In shuffled histories it only falls.">
${grid}${ticks}<text class="fc-axis" x="${f((X(null) + X(0.25)) / 2)}" y="${H - 6}">half-life in books: the shorter, the faster the past fades</text>
${line("ease", ease, "EASE", 3, -6, -10, "end")}${line("shuffled", shuffled, "cosine, histories shuffled", 11, 0, 20, "end")}${line("cosine", cosine, "cosine", 5, 12, 10)}
${mark("cosine", 0, cosine[0])}${mark("ease", 0, ease[0], false)}${mark("cosine", top(cosine), cosine[top(cosine)], false)}${mark("ease", top(ease), ease[top(ease)])}
</svg>`;
}
