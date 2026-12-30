// 100 readers as two bands, each as tall as its group is large and filled as
// far as its hit rate. Area is hits, from data.json (figures.py).

import data from "./data.json" with { type: "json" };

const W = 360;
const L = 2;
const w = W - 2 * L;
/** Height of all 100 readers. */
const ALL = 190;
const NEAR = 24;
const GAP = 34;
const f = (x: number): string => x.toFixed(1);
const pc = (x: number): string => `${(100 * x).toFixed(x < 0.1 ? 1 : 0)}%`;

interface Group {
  share: number;
  flat: number;
  fade: number;
}

export function render(): string {
  const { near, other } = data;
  const nearH = ALL * near.share;
  const otherY = NEAR + nearH + GAP;
  const otherH = ALL * other.share;
  const H = otherY + otherH + 20;
  const band = (y: number, h: number, g: Group, name: string) =>
    `<text class="ns-name" x="${L}" y="${f(y - 8)}">${name}<tspan class="ns-more" dx="6">${Math.round(100 * g.share)} readers in 100</tspan></text>
<rect class="ns-room" x="${L}" y="${f(y)}" width="${w}" height="${f(h)}"/><rect class="ns-flat" x="${L}" y="${f(y)}" width="${f(w * g.flat)}" height="${f(h)}"/><rect class="ns-gain" x="${f(L + w * g.flat)}" y="${f(y)}" width="${f(w * (g.fade - g.flat))}" height="${f(h)}"/>`;
  const value = (x: number, y: number, g: Group) =>
    `<text class="ns-value" x="${f(x)}" y="${f(y)}">${pc(g.flat)} <tspan class="ns-more">to</tspan> <tspan class="ns-blue">${pc(g.fade)}</tspan></text>`;
  return `<p class="ns-title">Readers whose next book is in the top ten</p>
<p class="ns-key"><span><i class="ns-grey"></i> every book alike</span><span><i></i> added by the fade</span><span>height: how many readers</span></p>
<svg viewBox="0 0 ${W} ${f(H)}" role="img" aria-label="Of 100 readers, ${Math.round(100 * near.share)} go on with the same author or series. For them the fade lifts the hit rate from ${pc(near.flat)} to ${pc(near.fade)}, for the others from ${pc(other.flat)} to ${pc(other.fade)}.">
${band(NEAR, nearH, near, "Same author or series")}
${band(otherY, otherH, other, "Something else")}
<text class="ns-in" x="${f(L + w * near.flat + 10)}" y="${f(NEAR + nearH / 2 + 5)}">${pc(near.flat)} to ${pc(near.fade)}</text>
${value(L + w * other.fade + 10, otherY + otherH / 2 + 5, other)}
<text class="ns-tick" x="${L}" y="${f(H - 4)}">0</text><text class="ns-tick" x="${W - L}" y="${f(H - 4)}" text-anchor="end">all of them</text>
</svg>`;
}
