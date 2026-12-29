// 100 readers as a square: one column per group, as wide as the group and as
// high as its hit rate. Area is readers, from data.json (measure.py).

import data from "./data.json" with { type: "json" };

const W = 560;
const H = 300;
const L = 38;
const T = 10;
const B = 26;
const w = W - L - 6;
const h = H - T - B;
const f = (x: number): string => x.toFixed(1);
const y = (p: number): number => T + h * (1 - p);
const pc = (x: number): string => `${(100 * x).toFixed(x < 0.1 ? 1 : 0)}%`;

export function render(): string {
  const { near, other } = data;
  const cut = L + w * near.share;
  const column = (x0: number, x1: number, g: { flat: number; fade: number }) =>
    `<rect class="ns-room" x="${f(x0)}" y="${T}" width="${f(x1 - x0)}" height="${h}"/><rect class="ns-gain" x="${f(x0)}" y="${f(y(g.fade))}" width="${f(x1 - x0)}" height="${f(h * (g.fade - g.flat))}"/><rect class="ns-flat" x="${f(x0)}" y="${f(y(g.flat))}" width="${f(x1 - x0)}" height="${f(h * g.flat)}"/>`;
  const say = (x: number, at: number, g: { flat: number; fade: number }, lines: string[]) =>
    lines.map((t, i) => `<text class="${i ? "ns-more" : "ns-name"}" x="${f(x)}" y="${f(at + 17 * i)}">${t}</text>`).join("") +
    `<text class="ns-more" x="${f(x)}" y="${f(at + 17 * lines.length + 5)}"><tspan>${pc(g.flat)}</tspan> with every book alike, <tspan class="ns-blue">${pc(g.fade)}</tspan> with the fade</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Of 100 readers, ${Math.round(100 * near.share)} go on to a book by the author or from the series they have just read. For them the fade lifts the hit rate from ${pc(near.flat)} to ${pc(near.fade)}, for the others from ${pc(other.flat)} to ${pc(other.fade)}.">
${column(L, cut, near)}${column(cut + 2, L + w, other)}
<text class="ns-tick" x="${L - 6}" y="${T + 10}" text-anchor="end">100%</text><text class="ns-tick" x="${L - 6}" y="${T + h}" text-anchor="end">0</text>
${say(cut + 16, 62, near, ["The same author or series again", `${Math.round(100 * near.share)} readers of 100`])}
${say(cut + 16, y(other.fade) - 66, other, ["Something else", `the other ${Math.round(100 * other.share)}`])}
<path class="ns-lead" d="M${f(cut + 12)} 57H${f(cut - 8)}"/>
<text class="ns-tick" x="${L}" y="${H - 8}">Width is readers, height is the share whose next book is in the top ten, so area is hits.</text>
</svg>`;
}
