// Markup for four recursion trees drawn as stacks of bars: one row per level,
// one box per piece, all to one scale.

import { levels } from "./model.ts";

const CUTS = 3;
const ROOT = 42;
const ROW = 26;
const GAP = 30;
const TOTALS = ["<i>n</i>", "<i>n</i> log <i>n</i>", "<i>n</i><sup>1.585</sup>", "<i>n</i><sup>2</sup>"];
/** Which level sets the total: the first, all of them, or the last. */
const leads = (a: number, i: number): boolean => a === 2 || (a < 2 ? i === 0 : i === CUTS);

const widths = [1, 2, 3, 4].map((a) => Math.max(...levels(a, CUTS).map((l) => l.work)) * ROOT);

function tree(a: number): string {
  const w = widths[a - 1];
  const rows = levels(a, CUTS)
    .map((l, i) => {
      const box = l.size * ROOT;
      const x = (w - l.work * ROOT) / 2;
      const d = Array.from({ length: l.pieces }, (_, j) => `M${(x + j * box).toFixed(2)} ${i * ROW}h${box.toFixed(2)}v${ROW - 5}h-${box.toFixed(2)}z`).join("");
      return `<path class="${leads(a, i) ? "lw-lead" : ""}" d="${d}"/>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${w} ${(CUTS + 1) * ROW - 5}" role="img" aria-label="${a} pieces: ${a < 2 ? "each level has half the work of the one above" : a === 2 ? "every level has the same work" : `each level has ${a / 2} times the work of the one above`}">${rows}</svg>`;
}

export function render(): string {
  const total = widths.reduce((t, w) => t + w, 0);
  const columns = widths.map((w) => `minmax(0, ${((w / total) * 100).toFixed(2)}fr)`).join(" ");
  const cells = [1, 2, 3, 4].map((a) => `<div>${tree(a)}<p><span><b>${a}</b> <small>${a > 1 ? "pieces" : "piece"}</small></span><span>${TOTALS[a - 1]}</span></p></div>`).join("");
  return `<div class="lw-row" style="grid-template-columns:${columns};--gap:${((GAP / total) * 100).toFixed(1)}%">${cells}</div>
<p class="lw-key">The first four levels. A box is one call, as wide as its work. The solid rows set the total, written below.</p>`;
}
