// A still: 481 sons and their fathers, the average height of the sons for each
// height of father, and the three spreads as the sides of a right triangle.

import data from "../../../../../../content/math/probability/variance-and-covariance-experiments/fathers-and-sons.json" with { type: "json" };

const mean = (v: number[]): number => v.reduce((s, x) => s + x, 0) / v.length;
const cov = (a: number[], b: number[]): number => mean(a.map((x, k) => (x - mean(a)) * (b[k] - mean(b))));
const { father, son } = data;

/** Fathers to the nearest inch, 64 or less and 74 or more together. */
export const group = (height: number): number => Math.min(74, Math.max(64, Math.floor(height + 0.5)));
export interface Group { sons: number; father: number; average: number }
export const groups: Group[] = Array.from({ length: 11 }, (_, k) => {
  const here = father.map((_, i) => i).filter((i) => group(father[i]) === 64 + k);
  return { sons: here.length, father: mean(here.map((i) => father[i])), average: mean(here.map((i) => son[i])) };
});
export const line = { x: mean(father), y: mean(son), slope: cov(father, son) / cov(father, father) };

const guess = father.map((f) => groups[group(f) - 64].average);
/** Standard deviations: all sons, the averages of their groups, and sons around those. */
export const spread = {
  all: Math.sqrt(cov(son, son)),
  between: Math.sqrt(cov(guess, guess)),
  within: Math.sqrt(mean(son.map((s, i) => (s - guess[i]) ** 2))),
};

const LOW = 59, HIGH = 80, K = 15, SIZE = (HIGH - LOW) * K;
const fix = (v: number): string => String(Math.round(v * 10) / 10);
const at = (x: number, y: number): string => `${fix((x - LOW) * K)} ${fix((HIGH - y) * K)}`;
// Most heights were noted in half inches, so the dots are moved a little to show how many there are.
const nudge = (i: number, by: number): number => ((i * by) % 1) * 0.4 - 0.2;

export function render(): string {
  const dots = son.map((s, i) => `M${at(father[i] + nudge(i, 0.618034), s + nudge(i, 0.754878))}h0`).join("");
  const through = (slope: number, from: number, to: number) => `M${at(from, line.y + slope * (from - line.x))}L${at(to, line.y + slope * (to - line.x))}`;
  const means = groups.map((g) => { const [x, y] = at(g.father, g.average).split(" "); return `<circle cx="${x}" cy="${y}" r="${fix(2.5 + Math.sqrt(g.sons) * 0.55)}"/>`; }).join("");
  const ticks = [62, 66, 70, 74, 78].map((v) => `<text x="${(v - LOW) * K}" y="${SIZE + 18}" text-anchor="middle">${v}</text><text x="-7" y="${(HIGH - v) * K + 4}" text-anchor="end">${v}</text>`).join("");
  const k = 62, w = spread.between * k, h = spread.within * k;
  return `<div class="hs-cloud"><svg viewBox="-42 -6 ${SIZE + 48} ${SIZE + 48}" role="img" aria-label="A cloud of 481 dots, height of father against height of son. The average height of the sons rises by less than half an inch for each inch of the father's height.">
<path class="hs-edge" d="M0 0V${SIZE}H${SIZE}"/><path class="hs-dots" d="${dots}"/><path class="hs-same" d="${through(1, 60, 79.5)}"/><path class="hs-line" d="${through(line.slope, 60, 79.7)}"/><g class="hs-means">${means}</g>
<g>${ticks}</g><text class="hs-name" x="${SIZE / 2}" y="${SIZE + 37}" text-anchor="middle">father, inches</text><text class="hs-name" transform="translate(-31 ${SIZE / 2}) rotate(-90)" text-anchor="middle">son, inches</text>
<text class="hs-same" transform="translate(${at(76, line.y + 76 - line.x + 0.75).replace(" ", ",")}) rotate(-45)" text-anchor="middle">as tall as his father</text></svg>
<p><i></i>average height of the sons in each group of fathers, and the best straight line through all sons. The 481 sons have 179 fathers.</p></div>
<div class="hs-triangle"><svg viewBox="-12 -14 ${fix(w + 118)} ${fix(h + 44)}" role="img" aria-label="A right triangle. The long side, ${spread.all.toFixed(2)}, is the standard deviation of all sons. The base, ${spread.between.toFixed(2)}, is that of the group averages, and the upright side, ${spread.within.toFixed(2)}, is that of the sons within their groups.">
<path class="hs-edge" d="M${fix(w - 10)} ${fix(h)}v-10h10"/><path class="hs-base" d="M0 ${fix(h)}H${fix(w)}"/><path class="hs-rest" d="M${fix(w)} ${fix(h)}V0"/><path class="hs-all" d="M0 ${fix(h)}L${fix(w)} 0"/>
<text class="hs-all" x="${fix(w / 2 - 8)}" y="${fix(h / 2 - 6)}" text-anchor="end" >${spread.all.toFixed(2)}</text><text class="hs-base" x="${fix(w / 2)}" y="${fix(h + 18)}" text-anchor="middle">${spread.between.toFixed(2)}</text><text class="hs-rest" x="${fix(w + 8)}" y="${fix(h / 2)}">${spread.within.toFixed(2)}</text></svg>
<ul><li class="hs-all">all sons around their average</li><li class="hs-base">group averages around that average</li><li class="hs-rest">sons around the average of their group</li></ul><p>Standard deviations in inches</p></div>`;
}
