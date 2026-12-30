// The drawing, for the build and the browser. Both axes have the same length
// per factor of ten, so that a cut at 45 degrees is |w| times ||x||.

import type { Cut, Layer } from "./model.ts";

export const START = 45;
const UNIT = 122;
const BOX = { left: 58, top: 10, x0: -3.1, x1: 0.35, y0: -1.52, y1: 0.42 };
const W = BOX.left + (BOX.x1 - BOX.x0) * UNIT + 6;
const FLOOR = BOX.top + (BOX.y1 - BOX.y0) * UNIT;
const H = FLOOR + 46;
const px = (lx: number) => BOX.left + (lx - BOX.x0) * UNIT;
const py = (ly: number) => FLOOR - (ly - BOX.y0) * UNIT;
const r1 = (v: number) => Math.round(v * 10) / 10;

export const percent = (v: number) => `${Math.round(v * 100)}%`;

export function dots(l: Layer, kept: Uint8Array, want: 0 | 1): string {
  let d = "";
  // the few weights under 0.001 stand at the left edge
  for (let j = 0; j < l.n; j++) if (kept[j] === want) d += `M${r1(px(Math.max(l.across[j], BOX.x0 + 0.03)))} ${r1(py(l.up[j]))}h0`;
  return d;
}

/** The ends of the cut inside the box, the upper one first. */
export function ends(degrees: number, level: number): [number, number, number, number] {
  const a = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at: [number, number][] = [];
  const inside = (x: number, y: number) => x >= BOX.x0 - 1e-6 && x <= BOX.x1 + 1e-6 && y >= BOX.y0 - 1e-6 && y <= BOX.y1 + 1e-6;
  if (c > 1e-6) for (const y of [BOX.y1, BOX.y0]) at.push([(level - s * y) / c, y]);
  if (s > 1e-6) for (const x of [BOX.x0, BOX.x1]) at.push([x, (level - c * x) / s]);
  const ok = at.filter(([x, y]) => inside(x, y)).sort((p, q) => q[1] - p[1] || p[0] - q[0]);
  const [p, q] = [ok[0], ok[ok.length - 1]];
  return [r1(px(p[0])), r1(py(p[1])), r1(px(q[0])), r1(py(q[1]))];
}

/** The tilt that points the cut's upper end at a place in the drawing. */
export function tiltTo(x: number, y: number): number {
  const [dx, dy] = [px(-0.8) - x, py(-1.15) - y]; // the middle of the cloud
  return Math.max(0, Math.min(90, Math.round((Math.atan2(dx, dy) * 180) / Math.PI)));
}

// The small curve: harm at every tilt, over the slider that sets the tilt.
const CURVE = { w: 200, h: 84, top: 20, most: 0.5 };
const cx = (degrees: number) => r1(8 + (degrees / 90) * (CURVE.w - 16));
const cy = (off: number) => r1(CURVE.h - (off / CURVE.most) * (CURVE.h - CURVE.top));
export const point = (degrees: number, off: number): [number, number] => [cx(degrees), cy(off)];

/** Numbers on the curve: at both ends, and at the cut by weight times input. */
const marked: [number, string, number][] = [[0, "start", -10], [45, "middle", -10], [90, "end", -6]];

export function render(l: Layer, c: Cut): string {
  const ticks = (at: number[]) => at.map((e) => (e < 0 ? `0.${"0".repeat(-e - 1)}1` : String(10 ** e)));
  const xs = [-3, -2, -1, 0];
  const ys = [-1, 0];
  const line = ends(START, c.level);
  const [ox, oy] = point(START, c.off);
  return [
    `<div class="pt-plot"><svg class="pt-svg" viewBox="0 0 ${r1(W)} ${r1(H)}" role="img" aria-label="Each of ${l.n} weights is a dot: its size across, the usual size of its input up. Most lie in one flat cloud at the lower right. A few inputs lie far above it.">`,
    ...xs.map((e, i) => `<line class="pt-grid" x1="${r1(px(e))}" x2="${r1(px(e))}" y1="${BOX.top}" y2="${r1(FLOOR)}"/><text x="${r1(px(e))}" y="${r1(FLOOR + 17)}" text-anchor="middle">${ticks(xs)[i]}</text>`),
    ...ys.map((e, i) => `<line class="pt-grid" x1="${BOX.left}" x2="${r1(W - 6)}" y1="${r1(py(e))}" y2="${r1(py(e))}"/><text x="${BOX.left - 7}" y="${r1(py(e) + 4)}" text-anchor="end">${ticks(ys)[i]}</text>`),
    `<text class="pt-axis" x="${r1((BOX.left + W) / 2)}" y="${r1(H - 6)}" text-anchor="middle">size of the weight</text>`,
    `<text class="pt-axis" transform="translate(13 ${r1((BOX.top + FLOOR) / 2)}) rotate(-90)" text-anchor="middle">usual size of its input</text>`,
    `<text class="pt-note" x="${BOX.left + 8}" y="${BOX.top + 18}">small weights, large inputs</text>`,
    `<path class="pt-gone" data-part="gone" d="${dots(l, c.kept, 0)}"/>`,
    `<path class="pt-kept" data-part="kept" d="${dots(l, c.kept, 1)}"/>`,
    `<g data-part="line"><line class="pt-cut" x1="${line[0]}" y1="${line[1]}" x2="${line[2]}" y2="${line[3]}"/><circle class="pt-reach" cx="${line[0]}" cy="${line[1]}" r="26"/><circle class="pt-knob" cx="${line[0]}" cy="${line[1]}" r="8"/></g>`,
    `</svg><p class="pt-key"><i class="pt-k-gone"></i>removed <i class="pt-k-kept"></i>kept</p></div>`,
    `<div class="pt-side">`,
    `<p class="pt-off">The output is off by <output data-part="off">${percent(c.off)}</output></p>`,
    `<svg class="pt-curve" viewBox="0 0 ${CURVE.w} ${CURVE.h + 1}" aria-hidden="true"><line class="pt-grid" x1="0" x2="${CURVE.w}" y1="${CURVE.h}" y2="${CURVE.h}"/><path d="M${l.off.map((v, a) => point(a, v).join(" ")).join("L")}"/>${marked.map(([a, anchor, dy]) => `<text x="${point(a, l.off[a])[0]}" y="${r1(point(a, l.off[a])[1] + dy)}" text-anchor="${anchor}">${percent(l.off[a])}</text>`).join("")}<circle data-part="here" cx="${ox}" cy="${oy}" r="5"/></svg>`,
    `<label>Tilt of the cut<input type="range" name="tilt" min="0" max="90" step="1" value="${START}" disabled><span><span>by weight only</span><span>by input only</span></span></label>`,
    `</div>`,
  ].join("");
}
