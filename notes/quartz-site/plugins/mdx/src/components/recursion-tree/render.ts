// Markup for the recursion-tree figure, a static figure: six recurrences side
// by side, each run at n = 2^LOG at build time. In every panel a row is one
// depth of the tree, with the recurrence's work at that depth (blue) and the
// operations counted at that depth in a run of the real algorithm (orange),
// each bar scaled to its own series' largest level. Panels are ordered by the
// level ratio r = a / 2^k, so the bars go from shrinking to flat to growing.

import { esc } from "../../shared/format";
import { LOG, PRESETS, masterCase, measure, meanRatio, presetFor, treeLevels, type Counts, type Preset } from "./model";

/** Integer with thousands separators; millions as 1.05M. */
export function fmt(v: number): string {
  if (v >= 1e6) return `${(v / 1e6).toPrecision(3)}M`;
  return Math.round(v)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const sup = (k: number) => String(k).replace(/\d/g, (d) => SUP[d]);

/** f(n) as text: 1, n, n². */
const fText = (k: number) => (k === 0 ? "1" : k === 1 ? "n" : `n${sup(k)}`);

export function formula(p: Preset): string {
  const lead = p.a === 1 ? "T(n/2)" : `${p.a}T(n/2)`;
  return `T(n) = ${lead} + ${fText(p.k)}`;
}

/** The panels, in increasing order of r = a / 2^k. */
export const ORDER = ["quadratic", "binary-search", "merge-sort", "karatsuba", "strassen", "four-products"].map(presetFor);

export const ratio = (p: Preset): number => p.a / 2 ** p.k;

export function bigTheta(p: Preset): string {
  const c = masterCase(p.a, p.k);
  if (c === "leaves") return `Θ(n<sup>${Math.log2(p.a).toFixed(3).replace(/\.?0+$/, "")}</sup>)`;
  if (c === "root") return p.k === 1 ? "Θ(n)" : `Θ(n<sup>${p.k}</sup>)`;
  if (p.k === 0) return "Θ(log n)";
  return `Θ(n${p.k === 1 ? "" : `<sup>${p.k}</sup>`} log n)`;
}

const CASE_TEXT = { root: "root dominates", balanced: "levels equal", leaves: "leaves dominate" };

/** One line under each panel: what the run counted, read off its internal levels. */
export function runLine(p: Preset, counts: Counts | null): string {
  if (!counts) return "no algorithm; the recurrence alone";
  const ops = counts.ops;
  if (ops.every((x) => x === ops[0])) return `${fmt(ops[0])} ${esc(p.op.replace(/s$/, ""))} per level`;
  const inner = ops.length - 2; // the leaves do different work, so read the ratio above them
  const r = meanRatio(ops, inner);
  return `${r.toFixed(2)}× per level to level ${inner}, then ${fmt(ops[ops.length - 1])} at the leaves`;
}

const width = (v: number, max: number) => (v > 0 ? Math.max(0.6, (100 * v) / max).toFixed(1) : "0");

export function rows(p: Preset, counts: Counts | null, L = LOG): string {
  const levels = treeLevels(p.a, p.k, L);
  const maxModel = Math.max(...levels.map((l) => l.work));
  const ops = counts?.ops ?? [];
  const maxRun = Math.max(1, ...ops);
  return levels
    .map((l, i) => {
      const x = ops[i];
      const value = counts ? (x === undefined ? "–" : fmt(x)) : fmt(l.work);
      return (
        `<div class="rtree-row"><b>${i}</b><span class="rtree-bars">` +
        `<span class="rtree-bar rtree-model" style="width:${width(l.work, maxModel)}%"></span>` +
        (counts ? `<span class="rtree-bar rtree-meas" style="width:${width(x ?? 0, maxRun)}%"></span>` : "") +
        `</span><span class="${counts ? "rtree-vx" : "rtree-vm"}">${value}</span></div>`
      );
    })
    .join("");
}

export function panel(p: Preset, counts: Counts | null): string {
  const c = masterCase(p.a, p.k);
  return `<div class="rtree-panel" role="group" aria-label="${esc(p.label)}">
<p class="rtree-name"><b>${esc(p.label)}</b> <span>${formula(p)}</span></p>
<p class="rtree-case">r = ${+ratio(p).toFixed(3)}, ${CASE_TEXT[c]}: ${bigTheta(p)}</p>
<div class="rtree-levels">${rows(p, counts)}</div>
<p class="rtree-run">${runLine(p, counts)}</p>
</div>`;
}

export function render(): string {
  const panels = ORDER.map((p) => panel(p, measure(p, LOG))).join("");
  const n = 2 ** LOG;
  return `<figure class="rtree">
<p class="rtree-legend"><span class="rtree-key"><i class="rtree-sw rtree-model"></i>recurrence: a<sup>i</sup>(n/2<sup>i</sup>)<sup>k</sup></span><span class="rtree-key"><i class="rtree-sw rtree-meas"></i>operations counted in the run</span></p>
<div class="rtree-grid">${panels}</div>
<figcaption>Each panel is the recursion tree of one recurrence at n = ${n}, one row per depth, ordered by the level ratio r = a/2<sup>k</sup>. Blue: the recurrence's work at that depth with unit constant. Orange, and the number at the right: operations counted at that depth when the algorithm runs at build time on a seeded random input of size ${n} (${n} sorted elements for binary search, a random permutation for merge sort, two ${n}-digit numbers for the multiplications, two ${n} × ${n} digit matrices for Strassen). The 2T(n/2) + n² panel has no algorithm, so its numbers are the recurrence's. Each series is scaled to its own largest level.</figcaption>
</figure>`;
}
