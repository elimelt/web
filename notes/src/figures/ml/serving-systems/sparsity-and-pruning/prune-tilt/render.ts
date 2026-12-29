// The drawing, for the build and the browser. Both axes have the same length
// per factor of ten, so that a cut at 45 degrees is |w| times ||x||.

import type { Cut, Layer } from "./model.ts";

export const START = { degrees: 0, share: 0.5 };
const UNIT = 96;
const BOX = { left: 58, top: 12, x0: -4.4, x1: 0.45, y0: -0.8, y1: 3.45 };
const W = BOX.left + (BOX.x1 - BOX.x0) * UNIT + 8;
const FLOOR = BOX.top + (BOX.y1 - BOX.y0) * UNIT;
const H = FLOOR + 46;
const px = (lx: number) => BOX.left + (lx - BOX.x0) * UNIT;
const py = (ly: number) => FLOOR - (ly - BOX.y0) * UNIT;
const r1 = (v: number) => Math.round(v * 10) / 10;

export const percent = (v: number) => `${Math.round(v * 100)}%`;

export function dots(l: Layer, kept: Uint8Array, want: 0 | 1): string {
  let d = "";
  for (let j = 0; j < l.n; j++) if (kept[j] === want && j !== l.loud) d += `M${Math.round(px(l.across[j]))} ${Math.round(py(l.up[j]))}h0`;
  return d;
}

/** The ends of the cut inside the box, the upper one first. */
export function ends(degrees: number, level: number | null): [number, number, number, number] | null {
  if (level === null) return null;
  const a = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at: [number, number][] = [];
  const inside = (x: number, y: number) => x >= BOX.x0 - 1e-6 && x <= BOX.x1 + 1e-6 && y >= BOX.y0 - 1e-6 && y <= BOX.y1 + 1e-6;
  if (c > 1e-6) for (const y of [BOX.y1, BOX.y0]) at.push([(level - s * y) / c, y]);
  if (s > 1e-6) for (const x of [BOX.x0, BOX.x1]) at.push([x, (level - c * x) / s]);
  const ok = at.filter(([x, y]) => inside(x, y)).sort((p, q) => q[1] - p[1] || p[0] - q[0]);
  if (ok.length < 2) return null;
  const [p, q] = [ok[0], ok[ok.length - 1]];
  return [r1(px(p[0])), r1(py(p[1])), r1(px(q[0])), r1(py(q[1]))];
}

/** The tilt that points the cut's upper end at a place in the drawing. */
export function tiltTo(x: number, y: number): number {
  const [dx, dy] = [px(-0.55) - x, py(-0.1) - y];
  return Math.max(0, Math.min(90, Math.round((Math.atan2(dx, dy) * 180) / Math.PI)));
}

export function verdict(l: Layer, c: Cut): string {
  return `${c.removed.toLocaleString("en-US")} of ${l.n.toLocaleString("en-US")} weights removed, the comma’s ${c.kept[l.loud] ? "kept" : "too"}.`;
}

export function render(l: Layer, c: Cut): string {
  const ticks = (at: number[]) => at.map((e) => (e < 0 ? `0.${"0".repeat(-e - 1)}1` : (10 ** e).toLocaleString("en-US")));
  const xs = [-4, -3, -2, -1, 0];
  const ys = [0, 1, 2, 3];
  const line = ends(START.degrees, c.level)!;
  const [lx, ly] = [r1(px(l.across[l.loud])), r1(py(l.up[l.loud]))];
  return [
    `<div class="pt-plot"><svg viewBox="0 0 ${r1(W)} ${r1(H)}" role="img" aria-label="Each of 2,048 weights is a dot: its size across, the usual size of its input up. Nearly all lie in one cloud at the lower right. One, the comma's, lies far up and to the left.">`,
    ...xs.map((e, i) => `<line class="pt-grid" x1="${r1(px(e))}" x2="${r1(px(e))}" y1="${BOX.top}" y2="${r1(FLOOR)}"/><text x="${r1(px(e))}" y="${r1(FLOOR + 17)}" text-anchor="middle">${ticks(xs)[i]}</text>`),
    ...ys.map((e, i) => `<line class="pt-grid" x1="${BOX.left}" x2="${r1(W - 8)}" y1="${r1(py(e))}" y2="${r1(py(e))}"/><text x="${BOX.left - 7}" y="${r1(py(e) + 4)}" text-anchor="end">${ticks(ys)[i]}</text>`),
    `<text class="pt-axis" x="${r1((BOX.left + W) / 2)}" y="${r1(H - 6)}" text-anchor="middle">size of the weight</text>`,
    `<text class="pt-axis" transform="translate(13 ${r1((BOX.top + FLOOR) / 2)}) rotate(-90)" text-anchor="middle">usual size of its input</text>`,
    `<path class="pt-gone" data-part="gone" d="${dots(l, c.kept, 0)}"/>`,
    `<path class="pt-kept" data-part="kept" d="${dots(l, c.kept, 1)}"/>`,
    `<g data-part="loud" class="${c.kept[l.loud] ? "pt-in" : "pt-out"}"><circle cx="${lx}" cy="${ly}" r="5"/><text x="${lx + 11}" y="${ly + 5}">the comma’s weight</text></g>`,
    `<g data-part="line"><line class="pt-cut" x1="${line[0]}" y1="${line[1]}" x2="${line[2]}" y2="${line[3]}"/><circle class="pt-reach" cx="${line[0]}" cy="${line[1]}" r="26"/><circle class="pt-knob" cx="${line[0]}" cy="${line[1]}" r="8"/></g>`,
    `</svg></div>`,
    `<div class="pt-side">`,
    `<p class="pt-off">The output is off by <output data-part="off">${percent(c.off)}</output></p>`,
    `<div class="pt-track"><i data-part="bar" style="width:${r1(Math.min(1, c.off) * 100)}%"></i></div>`,
    `<p class="pt-verdict" data-part="verdict">${verdict(l, c)}</p>`,
    `<label>Tilt of the cut<input type="range" name="tilt" min="0" max="90" step="1" value="${START.degrees}" disabled><span><span>weight only</span><span>input only</span></span></label>`,
    `<label>Removed <output data-part="share">${percent(START.share)}</output><input type="range" name="removed" min="5" max="95" step="5" value="${START.share * 100}" disabled></label>`,
    `<p class="pt-key"><i class="pt-k-gone"></i>removed <i class="pt-k-kept"></i>kept</p>`,
    `</div>`,
  ].join("");
}
