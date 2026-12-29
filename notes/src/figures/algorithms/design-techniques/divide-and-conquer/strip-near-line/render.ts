// Markup for the points, the line, the strip and one box.

import { DELTA, HEIGHT, LINE, P, PAIR, POINTS, WIDTH, inStrip } from "./model.ts";

const f = (v: number): string => v.toFixed(1);

export function render(): string {
  const dots = POINTS.map((q) => `<circle class="${inStrip(q) ? (q[0] < LINE ? "sl-in" : "sl-across") : "sl-out"}" cx="${q[0]}" cy="${q[1]}" r="5"/>`).join("");
  const [[ax, ay], [bx, by]] = PAIR;
  const [l, r] = [LINE - DELTA, LINE + DELTA];
  return `<svg viewBox="0 0 ${WIDTH} ${HEIGHT + 24}" role="img" aria-label="Thirty points, half of them on each side of a vertical line. Eight lie within delta of the line, and two of those are in the box above p.">
<rect class="sl-strip" x="${f(l)}" y="0" width="${f(2 * DELTA)}" height="${HEIGHT}"/>
<path class="sl-line" d="M${f(LINE)} 0V${HEIGHT}"/>
<rect class="sl-box" x="${f(l)}" y="${f(P[1] - DELTA)}" width="${f(2 * DELTA)}" height="${f(DELTA)}"/>
<path class="sl-pair" d="M${ax} ${ay}L${bx} ${by}"/>${dots}
<text x="${(ax + bx) / 2 - 7}" y="${(ay + by) / 2 - 5}" text-anchor="end">δ</text>
<text x="${f(LINE - DELTA / 2)}" y="${HEIGHT + 19}" text-anchor="middle">δ</text><text x="${f(LINE + DELTA / 2)}" y="${HEIGHT + 19}" text-anchor="middle">δ</text>
<text class="sl-p" x="${P[0] - 17}" y="${P[1] - 7}">p</text></svg>
<p class="sl-key">Thirty points, with 225 pairs across the line. Eight points lie in the strip, and two of those in the box above <i>p</i>.</p>`;
}
