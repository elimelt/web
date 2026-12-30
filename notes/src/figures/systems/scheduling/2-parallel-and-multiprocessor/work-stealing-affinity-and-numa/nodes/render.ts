// Markup of a run on two nodes: the tree by the node that ran each call, and
// under it which pieces had their memory on the other node.

import { count } from "#lib/format.ts";
import { deepest, shapes } from "../draw.ts";
import { LEAVES, PIECES, TREE, across, home, mean, node, once, type Setting } from "./model.ts";

const W = 344;
const H = 150;
const SEED = 1;
/** So that the four settings are the same run however often they are set. */
const means = new Map<string, { across: number; ticks: number }>();
const meanOf = (s: Setting) => {
  const key = `${s.start} ${s.near}`;
  if (!means.has(key)) means.set(key, mean(s));
  return means.get(key)!;
};
const percent = (x: number): string => `${Math.round(x * 100)}%`;

/** A strip of the pieces from left to right, one shape per stretch of one class. */
function strip(name: (call: number) => string | null): string {
  const parts: { c: string; lo: number; hi: number }[] = [];
  for (const leaf of LEAVES) {
    const c = name(leaf);
    const l = parts.at(-1);
    if (c === null) continue;
    if (l && l.c === c && l.hi === TREE.lo[leaf]) l.hi = TREE.hi[leaf];
    else parts.push({ c, lo: TREE.lo[leaf], hi: TREE.hi[leaf] });
  }
  const x = (at: number) => ((at / PIECES) * W).toFixed(2);
  const body = parts.map((p) => `<rect class="${p.c}" x="${x(p.lo)}" y="0" width="${x(p.hi - p.lo)}" height="10"/>`).join("");
  return `<svg class="nd-strip" viewBox="0 0 ${W} 10" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;
}

export function drawHtml(s: Setting): string {
  const r = once(s, SEED);
  const colour = (c: number) => (r.by[c] < 0 ? null : `nd-n${node(r.by[c])}`);
  const label = `The tree of calls, coloured by the node that ran each. ${percent(across(r))} of the pieces were read from the other node.`;
  return `<svg class="nd-tree" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${label}">${shapes(TREE, W, H / (deepest(TREE) + 1), colour)}</svg>
<div class="nd-rows"><span>memory on</span>${strip((c) => `nd-n${home(c)}`)}<span>read from the other node</span>${strip((c) => (node(r.by[c]) === home(c) ? null : "nd-far"))}</div>`;
}

export function sayHtml(s: Setting): string {
  const r = once(s, SEED);
  const m = meanOf(s);
  return `<b>${percent(across(r))}</b> of the pieces are read from the other node, and the run takes <b>${count(r.ticks)}</b> ticks. <span>Mean of 200 runs: ${percent(m.across)} and ${count(Math.round(m.ticks))} ticks.</span>`;
}

export function render(): string {
  const s = { start: false, near: false };
  return `<p class="nd-key"><i class="nd-k0"></i>node 0 <i class="nd-k1"></i>node 1, four workers each</p>
<div data-part="draw">${drawHtml(s)}</div>
<p class="nd-say" data-part="say" aria-live="polite">${sayHtml(s)}</p>
<div class="nd-set"><label><input type="checkbox" name="near" disabled> try the worker's own node first, three times out of four</label><label><input type="checkbox" name="start" disabled> start each half on the node with its memory</label></div>`;
}
