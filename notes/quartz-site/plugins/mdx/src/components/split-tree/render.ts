// Markup for the split tree. The build renders the halving tree, so the page
// shows a finished figure before the script runs; the client redraws the same
// parts from these functions whenever the reader moves a split.

import { esc } from "../../shared/format";
import { build, halvingTotal, N, peelTotal, uniform, type Node, type Ratios, type Tree } from "./model";

export const W = 640;
/** The tree spans x in [0, TW]; the per-level work column sits to its right. */
export const TW = 492;
const COL = 506;
const COL_W = W - COL - 4;
export const TOP = 22;
export const TH = 300;
export const H = TOP + TH + 4;
export const unit = TW / N;

export const rowHeight = (t: Tree): number => Math.min(42, TH / (t.depth + 1));
export const xOf = (i: number): number => i * unit;

/** Elements in the extrapolation line: 2^20. */
export const BIG = 1 << 20;

const fmt = (v: number): string => Math.round(v).toLocaleString("en-US");

function describe(nd: Node): string {
  const m = nd.hi - nd.lo;
  return `Call on ${m} elements (${nd.lo + 1} to ${nd.hi}) at depth ${nd.depth}, split ${nd.split} and ${m - nd.split}${nd.own ? "" : ", inherited"}`;
}

export function svg(t: Tree, disabled: boolean, active: string | null = null): string {
  const rh = rowHeight(t);
  const gap = rh > 8 ? 2 : rh > 4 ? 1 : 0.5;
  const labels = rh >= 13;
  const parts: string[] = [];
  parts.push(
    `<text class="split-tree-head" x="0" y="14">calls by depth (bar width = call size)</text>`,
    `<text class="split-tree-head" x="${W - 4}" y="14" text-anchor="end">work per level</text>`,
  );
  for (const nd of t.nodes) {
    const m = nd.hi - nd.lo;
    const x = xOf(nd.lo) + gap / 2;
    const w = m * unit - gap;
    const y = TOP + nd.depth * rh;
    const h = rh - gap;
    const leaf = m === 1;
    const cls = `split-tree-bar${leaf ? " split-tree-leaf" : ""}${nd.own ? " split-tree-own" : ""}${active === nd.path ? " split-tree-active" : ""}`;
    parts.push(`<rect class="${cls}" data-path="${nd.path}" x="${x}" y="${y}" width="${w}" height="${h}"/>`);
    if (labels && w >= 20) {
      const tight = rh < 22 || w < 34 ? " split-tree-tight" : "";
      parts.push(`<text class="split-tree-size${tight}" x="${x + w / 2}" y="${y + h / 2}" dominant-baseline="central" text-anchor="middle">${m}</text>`);
    }
  }
  // Dividers last, so they sit above every bar. Preorder, so Tab walks the tree.
  for (const nd of t.nodes) {
    const m = nd.hi - nd.lo;
    if (m < 2) continue;
    const x = xOf(nd.lo + nd.split);
    const y = TOP + nd.depth * rh;
    const h = Math.max(rh - gap, 1);
    parts.push(
      `<g class="split-tree-div${nd.own ? " split-tree-own" : ""}${active === nd.path ? " split-tree-active" : ""}" data-path="${nd.path}" tabindex="${disabled ? -1 : 0}" role="slider" aria-orientation="horizontal" aria-valuemin="1" aria-valuemax="${m - 1}" aria-valuenow="${nd.split}" aria-valuetext="${nd.split} and ${m - nd.split}" aria-label="${esc(describe(nd))}"${disabled ? ` aria-disabled="true"` : ""}>`,
      `<rect class="split-tree-grip" x="${x - 5}" y="${y - 1}" width="10" height="${h + 2}"/>`,
      `<line class="split-tree-line" x1="${x}" x2="${x}" y1="${y}" y2="${y + h}"/>`,
      `</g>`,
    );
  }
  for (let d = 0; d <= t.depth; d++) {
    const y = TOP + d * rh;
    const w = (t.levelWork[d] / t.n) * COL_W;
    parts.push(`<rect class="split-tree-work" x="${COL}" y="${y + gap / 2}" width="${w}" height="${Math.max(rh - gap, 0.5)}"/>`);
    if (labels) parts.push(`<text class="split-tree-wnum${rh < 22 ? " split-tree-tight" : ""}" x="${COL + 3}" y="${y + rh / 2}" dominant-baseline="central">${t.levelWork[d]}</text>`);
  }
  const label = `Recursion tree on ${t.n} elements: depth ${t.depth}, total work ${t.total}.`;
  return `<svg class="split-tree-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${label}">${parts.join("")}</svg>`;
}

function meter(name: string, value: number, max: number, marks: Array<[number, string]>): string {
  const pct = (v: number) => `${Math.min(100, (v / max) * 100).toFixed(2)}%`;
  return [
    `<div class="split-tree-meter" data-meter="${name}">`,
    `<div class="split-tree-fill" style="width:${pct(value)}"></div>`,
    ...marks.map(([v, text], i) => `<span class="split-tree-mark${i === marks.length - 1 ? " split-tree-mark-end" : ""}" style="left:${pct(v)}"><span>${text}</span></span>`),
    `</div>`,
  ].join("");
}

export function readout(t: Tree): string {
  const n = t.n;
  const lg = Math.log2(n);
  const half = halvingTotal(n);
  const peel = peelTotal(n);
  return [
    `<div class="split-tree-row"><span class="split-tree-label">Depth <strong>${t.depth}</strong></span>`,
    meter("depth", t.depth, n - 1, [
      [lg, `log₂n = ${lg}`],
      [n - 1, `n − 1 = ${n - 1}`],
    ]),
    `</div>`,
    `<div class="split-tree-row"><span class="split-tree-label">Work <strong>${fmt(t.total)}</strong></span>`,
    meter("work", t.total, peel, [
      [half, `n(log₂n + 1) = ${fmt(half)}`],
      [(n * n) / 2, `n²/2 = ${fmt((n * n) / 2)}`],
    ]),
    `</div>`,
  ].join("");
}

/** The root's split ratio, used by every call of a 2^20-element input. */
export function extrapolate(t: Tree): string {
  const root = t.nodes[0];
  const ratio = root.split / t.n;
  const big = uniform(ratio, BIG);
  const nlog = BIG * Math.log2(BIG);
  return `The root's ratio, ${root.split} : ${t.n - root.split}, used by every call on 2²⁰ = ${fmt(BIG)} elements gives depth <strong>${fmt(big.depth)}</strong> and work <strong>${(big.total / nlog).toFixed(2)}</strong> × n log₂n. Splitting off one element per call would give depth ${fmt(BIG - 1)}.`;
}

export interface Props {
  [key: string]: unknown;
}

export function render(_props: Props = {}): string {
  const ratios: Ratios = {};
  const t = build(ratios);
  return [
    `<figure class="split-tree">`,
    `<div class="split-tree-plot" data-part="plot">${svg(t, true)}</div>`,
    `<div class="split-tree-readout" data-part="readout" aria-live="polite">${readout(t)}</div>`,
    `<p class="split-tree-extra" data-part="extra">${extrapolate(t)}</p>`,
    `<div class="split-tree-actions"><button type="button" name="reset" disabled>Halve every call</button><span class="split-tree-hint">Drag a divider, click inside a bar, or focus a divider and use the arrow keys. Calls you have not set reuse the ratio of the nearest call above them that you set.</span></div>`,
    `<figcaption>Recursion tree of a split-and-merge algorithm on ${N} elements whose call on m elements does m units of work. Each bar is one call, and its width is the call's size; the column at the right sums each level. Computed in the browser from the splits shown.</figcaption>`,
    `</figure>`,
  ].join("");
}
