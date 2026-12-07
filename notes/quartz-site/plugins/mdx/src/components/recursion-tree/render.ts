// Markup for the recursion-tree figure. Each row is one depth of the tree:
// the recurrence's work at that depth (blue) and the operations counted at
// that depth in a run of the real algorithm (orange), each bar scaled to its
// own series' largest level. The build renders the preset's starting size;
// the client redraws the same parts from these functions.

import { esc } from "../../shared/format";
import { DEFAULT_LOG, PRESETS, masterCase, measure, meanRatio, peak, presetFor, treeLevels, type Counts, type Preset } from "./model";

export interface Props {
  preset?: unknown;
  log?: unknown;
}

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

export function describeRun(p: Preset, n: number): string {
  switch (p.algo) {
    case "binary-search":
      return `binary search for an absent key among ${n} sorted elements`;
    case "merge-sort":
      return `merge sort of a random permutation of ${n} elements`;
    case "karatsuba":
      return `Karatsuba on two random ${n}-digit numbers`;
    case "four-products":
      return `the four-product split on two random ${n}-digit numbers`;
    case "strassen":
      return `Strassen on two random ${n} × ${n} digit matrices`;
    default:
      return "no algorithm; the recurrence alone";
  }
}

export const sizeText = (p: Preset, L: number): string =>
  p.algo === "strassen" ? `${2 ** L} × ${2 ** L} matrices` : `${2 ** L}${p.unit ? ` ${p.unit}` : ""}`;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const exponent = (p: Preset) => Math.log2(p.a);

function bigTheta(p: Preset): string {
  const c = masterCase(p.a, p.k);
  if (c === "leaves") return `Θ(n<sup>${exponent(p).toFixed(3).replace(/\.?0+$/, "")}</sup>)`;
  if (c === "root") return p.k === 1 ? "Θ(n)" : `Θ(n<sup>${p.k}</sup>)`;
  if (p.k === 0) return "Θ(log n)";
  return `Θ(n${p.k === 1 ? "" : `<sup>${p.k}</sup>`} log n)`;
}

/** The master-theorem reading of the recurrence and, if there is a run, of the counts. */
export function verdict(p: Preset, L: number, counts: Counts | null): string {
  const levels = treeLevels(p.a, p.k, L);
  const work = levels.map((l) => l.work);
  const r = p.a / 2 ** p.k;
  const top = peak(work);
  const where = top.depth === 0 ? "the root" : top.depth === L ? "the leaf level" : `level ${top.depth}`;
  const c = masterCase(p.a, p.k);
  const cmp = c === "leaves" ? "&gt;" : c === "root" ? "&lt;" : "=";
  let lines =
    c === "balanced"
      ? `<b>a = ${p.a} = 2<sup>k</sup></b>, so every level costs the same`
      : `<b>a = ${p.a} ${cmp} 2<sup>k</sup> = ${2 ** p.k}</b>, so each level does ${+r.toFixed(3)} times the work of the level above`;
  if (c === "balanced") lines += ` and T(n) = ${bigTheta(p)}.`;
  else lines += `; ${c === "leaves" ? "the leaves dominate" : "the root dominates"} and T(n) = ${bigTheta(p)}. ${where[0].toUpperCase() + where.slice(1)} holds ${pct(top.share)} of the total.`;
  let run = "";
  if (counts) {
    const ops = counts.ops;
    const total = ops.reduce((s, x) => s + x, 0);
    const inner = ops.length - 2; // ratio over the internal levels: leaves do different work
    const ratio = meanRatio(ops, inner);
    const big = peak(ops);
    const flat = ops.every((x) => x === ops[0]);
    const trend = Number.isFinite(ratio) && inner >= 1 ? `, ${ratio.toFixed(2)}× per level from level 0 to ${inner}` : "";
    const largest = flat ? `, ${fmt(ops[0])} at each of ${ops.length} levels` : `; the largest is level ${big.depth}, with ${pct(big.share)}`;
    run = `<span class="rtree-run">In the run: ${fmt(total)} ${esc(p.op)}${flat ? "" : trend}${largest}.</span>`;
  }
  return `${lines}${run ? ` ${run}` : ""}`;
}

export function rows(p: Preset, L: number, counts: Counts | null): string {
  const levels = treeLevels(p.a, p.k, L);
  const maxModel = Math.max(...levels.map((l) => l.work));
  const ops = counts?.ops ?? [];
  const depths = Math.max(levels.length, ops.length);
  const maxRun = Math.max(1, ...ops);
  const out: string[] = [];
  for (let i = 0; i < depths; i++) {
    const l = levels[i];
    const m = l ? l.work : 0;
    const x = ops[i];
    const calls = counts?.calls[i];
    const shape = l ? `${fmt(calls ?? l.nodes)} × ${fmt(l.size)}` : `${fmt(calls ?? 0)} calls`;
    const w = (v: number, max: number) => (v > 0 ? Math.max(0.6, (100 * v) / max).toFixed(1) : "0");
    out.push(
      `<div class="rtree-row"><div class="rtree-lab"><b>${i}</b><span>${shape}</span></div>` +
        `<div class="rtree-bars"><span class="rtree-bar rtree-model" style="width:${w(m, maxModel)}%"></span>` +
        (counts ? `<span class="rtree-bar rtree-meas" style="width:${w(x ?? 0, maxRun)}%"></span>` : "") +
        `</div><div class="rtree-val"><span class="rtree-vm">${fmt(m)}</span>` +
        (counts ? `<span class="rtree-vx">${x === undefined ? "–" : fmt(x)}</span>` : "") +
        `</div></div>`,
    );
  }
  return out.join("");
}

export function legend(p: Preset, counts: Counts | null): string {
  const model = `<span class="rtree-key"><i class="rtree-sw rtree-model"></i><span>recurrence: a<sup>i</sup>(n/2<sup>i</sup>)<sup>k</sup></span></span>`;
  const run = counts
    ? `<span class="rtree-key"><i class="rtree-sw rtree-meas"></i><span>counted in the run: ${esc(p.op)}</span></span>`
    : `<span class="rtree-key">no algorithm to run</span>`;
  return `${model}${run}`;
}

export function clampLog(p: Preset, L: unknown): number {
  const v = Math.round(Number(L));
  return Number.isFinite(v) ? Math.min(p.maxLog, Math.max(1, v)) : Math.min(p.maxLog, DEFAULT_LOG);
}

export function render(props: Props = {}): string {
  const p = presetFor(props.preset);
  const L = clampLog(p, props.log ?? DEFAULT_LOG);
  const counts = measure(p, L);
  const buttons = PRESETS.map(
    (q) =>
      `<button type="button" name="preset" data-key="${q.key}" aria-pressed="${q.key === p.key}" disabled>${esc(q.label)}</button>`,
  ).join("");
  return `<figure class="rtree" data-preset="${p.key}" data-log="${L}">
<div class="rtree-presets" role="group" aria-label="Recurrence">${buttons}</div>
<label class="rtree-slider"><span>Input size n <output name="n">${sizeText(p, L)}</output></span><input type="range" name="log" min="1" max="${p.maxLog}" step="1" value="${L}" disabled aria-label="log2 of the input size"></label>
<div class="rtree-formula" data-part="formula"><b>${formula(p)}</b> <span>${esc(describeRun(p, 2 ** L))}</span></div>
<div class="rtree-legend" data-part="legend">${legend(p, counts)}</div>
<div class="rtree-head"><span>level: calls × size</span><span>work at that level</span></div>
<div class="rtree-levels" data-part="levels">${rows(p, L, counts)}</div>
<p class="rtree-verdict" data-part="verdict" aria-live="polite">${verdict(p, L, counts)}</p>
<figcaption>Each row is one depth of the recursion tree for n = 2<sup>L</sup>. Blue: the recurrence's work at that depth with unit constant. Orange: operations counted at that depth while the algorithm runs in the browser on a seeded random input. Each series is scaled to its own largest level.</figcaption>
</figure>`;
}
