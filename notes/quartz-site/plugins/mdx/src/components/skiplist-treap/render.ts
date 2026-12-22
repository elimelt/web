// The skip list and treap figure, drawn once at build time: both structures
// over the same 16 titles with every title's search cost written beside it
// and one search path traced, and the search cost of every one of the 2,000
// titles in the full structures against its exact expectation.

import { esc, num } from "../../shared/format";
import { mulberry32 } from "../../shared/random";
import titlesJson from "../../../../../../content/algorithms/probabilistic/search-structure-experiments/titles.json";
import { SMALL, harmonicTable, run, skipExpected, treapExpected, treapPath, type Run, type Step } from "./model";

export const DATA = titlesJson as { titles: string[]; order: number[]; eligible: number };

const fmt = (v: number) => Math.round(v).toLocaleString("en-US");
const short = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

/** The drawn skip list, one row per key in sorted order, levels left to right, with the search for key m. */
export function skipChart(v: Run, m: number): string {
  const s = v.smallSkip;
  const W = 340;
  const labelW = 150;
  const costW = 26;
  const top = 18;
  const rowH = 17;
  const H = top + (SMALL + 1) * rowH + 4;
  const col = Math.min(16, (W - labelW - costW - 8) / s.height);
  const cx = (i: number) => labelW + 6 + col * i + col / 2;
  const costX = Math.min(W - 2, labelW + 6 + col * s.height + 28);
  const cy = (row: number) => top + row * rowH + rowH / 2; // row 0 is the head, key k is row k + 1
  const steps: Step[] = [];
  const cost = s.search(m, steps);
  const moved = new Set(steps.filter((st) => st.moved).map((st) => `${st.level}:${st.key}`));
  const stopped = new Set(steps.filter((st) => !st.moved).map((st) => `${st.level}:${st.key}`));
  const parts: string[] = [];
  for (let i = 0; i < s.height; i++) {
    parts.push(`<text class="slt-tick" x="${cx(i).toFixed(1)}" y="11" text-anchor="middle">${i + 1}</text>`);
    // The level-i list: from the head down through every key taller than i.
    let prev = 0;
    for (let k = 0; k < SMALL; k++) {
      if (s.lv[k] > i) {
        parts.push(`<line class="slt-link" x1="${cx(i).toFixed(1)}" x2="${cx(i).toFixed(1)}" y1="${cy(prev).toFixed(1)}" y2="${cy(k + 1).toFixed(1)}"/>`);
        prev = k + 1;
      }
    }
  }
  // The search path: down each level's list, then one level to the left.
  const pts: string[] = [];
  let row = 0;
  for (let i = s.height - 1; i >= 0; i--) {
    pts.push(`${cx(i).toFixed(1)},${cy(row).toFixed(1)}`);
    for (const st of steps) if (st.level === i && st.moved) row = st.key + 1;
    pts.push(`${cx(i).toFixed(1)},${cy(row).toFixed(1)}`);
  }
  pts.push(`${cx(0).toFixed(1)},${cy(m + 1).toFixed(1)}`);
  parts.push(`<polyline class="slt-path" points="${pts.join(" ")}"/>`);
  const box = (x: number, y: number, cls: string) =>
    `<rect class="${cls}" x="${(x - col / 2 + 1.5).toFixed(1)}" y="${(y - rowH / 2 + 2).toFixed(1)}" width="${(col - 3).toFixed(1)}" height="${rowH - 4}" rx="2"/>`;
  for (let i = 0; i < s.height; i++) parts.push(box(cx(i), cy(0), "slt-box slt-head"));
  parts.push(`<text class="slt-tick" x="${costX}" y="11" text-anchor="end">cmp</text>`);
  parts.push(`<text class="slt-label" x="${labelW}" y="${(cy(0) + 4).toFixed(1)}" text-anchor="end">head</text>`);
  for (let k = 0; k < SMALL; k++) {
    const title = DATA.titles[v.smallKeys[k]];
    parts.push(`<text class="slt-label${k === m ? " slt-target" : ""}" x="${labelW}" y="${(cy(k + 1) + 4).toFixed(1)}" text-anchor="end"><tspan class="slt-num">${k + 1} </tspan>${esc(short(title, 21))}<title>${esc(title)}</title></text>`);
    parts.push(`<text class="slt-cost${k === m ? " slt-target" : ""}" x="${costX}" y="${(cy(k + 1) + 4).toFixed(1)}" text-anchor="end">${s.search(k)}</text>`);
    for (let i = 0; i < s.lv[k]; i++) {
      const key = `${i}:${k}`;
      const cls = moved.has(key) ? "slt-box slt-moved" : stopped.has(key) ? "slt-box slt-stop" : k === m && i === 0 ? "slt-box slt-found" : "slt-box";
      parts.push(box(cx(i), cy(k + 1), cls));
    }
  }
  const aria = `Skip list of ${SMALL} article titles with ${s.height} levels; searching for ${DATA.titles[v.smallKeys[m]]} makes ${cost} comparisons.`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

/** The drawn treap, keys left to right in sorted order at their depth, with the path to key m. */
export function treapChart(v: Run, m: number): string {
  const t = v.smallTreap;
  const W = 340;
  const rowH = 26;
  const H = 14 + t.height * rowH;
  const left = 40;
  const x = (k: number) => left + (k * (W - left - 14)) / (SMALL - 1);
  const y = (k: number) => 2 + t.depth[k] * rowH - rowH / 2 + 4;
  const path = treapPath(t, m);
  const onPath = new Set(path);
  const parts: string[] = [];
  // A key's depth is the number of comparisons that find it.
  for (let d = 1; d <= t.height; d++) {
    const yy = 2 + d * rowH - rowH / 2 + 4;
    parts.push(`<line class="slt-grid" x1="${left - 12}" x2="${W}" y1="${yy}" y2="${yy}"/>`);
    parts.push(`<text class="slt-tick" x="${left - 16}" y="${yy + 4}" text-anchor="end">${d}</text>`);
  }
  parts.push(`<text class="slt-tick" x="0" y="9">cmp</text>`);
  for (let k = 0; k < SMALL; k++) {
    for (const c of [t.left[k], t.right[k]]) {
      if (c < 0) continue;
      const cls = onPath.has(k) && onPath.has(c) ? "slt-edge slt-edge-path" : "slt-edge";
      parts.push(`<line class="${cls}" x1="${x(k).toFixed(1)}" y1="${y(k).toFixed(1)}" x2="${x(c).toFixed(1)}" y2="${y(c).toFixed(1)}"/>`);
    }
  }
  for (let k = 0; k < SMALL; k++) {
    const cls = k === m ? "slt-node slt-found" : onPath.has(k) ? "slt-node slt-moved" : "slt-node";
    parts.push(`<g class="${cls}"><circle cx="${x(k).toFixed(1)}" cy="${y(k).toFixed(1)}" r="8.5"/><text x="${x(k).toFixed(1)}" y="${(y(k) + 3.5).toFixed(1)}" text-anchor="middle">${k + 1}</text><title>${esc(DATA.titles[v.smallKeys[k]])}, priority ${num(t.pri[k], 3)}</title></g>`);
  }
  const aria = `Treap of the same ${SMALL} titles, height ${t.height}; the search for ${DATA.titles[v.smallKeys[m]]} makes ${path.length} comparisons.`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

/** Comparisons for every title in sorted order in both full structures, with their expectations. */
export function costChart(v: Run): string {
  const n = v.skipCost.length;
  const W = 640;
  const L = { left: 34, right: 12, top: 10 };
  const ph = 210;
  const H = L.top + ph + 34;
  const pw = W - L.left - L.right;
  let ymax = 0;
  for (let k = 0; k < n; k++) ymax = Math.max(ymax, v.skipCost[k], v.treapDepth[k]);
  ymax = Math.ceil((ymax + 1) / 10) * 10;
  const x = (k: number) => L.left + (k / (n - 1)) * pw;
  const y = (c: number) => L.top + (1 - c / ymax) * ph;
  const parts: string[] = [];
  for (let g = 0; g <= ymax; g += 10) {
    parts.push(`<line class="slt-grid" x1="${L.left}" x2="${W - L.right}" y1="${y(g).toFixed(1)}" y2="${y(g).toFixed(1)}"/>`);
    parts.push(`<text class="slt-tick" x="${L.left - 5}" y="${(y(g) + 4).toFixed(1)}" text-anchor="end">${g}</text>`);
  }
  for (const k of [0, 499, 999, 1499, 1999]) {
    if (k < n) parts.push(`<text class="slt-tick" x="${x(k).toFixed(1)}" y="${L.top + ph + 15}" text-anchor="middle">${fmt(k + 1)}</text>`);
  }
  for (let k = 0; k < n; k++) {
    parts.push(`<circle class="slt-dot-skip" cx="${x(k).toFixed(1)}" cy="${y(v.skipCost[k]).toFixed(1)}" r="1.3"/>`);
    parts.push(`<circle class="slt-dot-treap" cx="${x(k).toFixed(1)}" cy="${y(v.treapDepth[k]).toFixed(1)}" r="1.3"/>`);
  }
  const Hn = harmonicTable(n);
  const curve = (f: (m: number) => number, cls: string) => {
    const pts: string[] = [];
    for (let k = 0; k < n; k += k < 20 || k > n - 21 ? 1 : 10) pts.push(`${x(k).toFixed(1)},${y(f(k + 1)).toFixed(1)}`);
    pts.push(`${x(n - 1).toFixed(1)},${y(f(n)).toFixed(1)}`);
    return `<polyline class="${cls}" points="${pts.join(" ")}"/>`;
  };
  parts.push(curve((mm) => skipExpected(n, v.p, mm), "slt-exp-skip"));
  parts.push(curve((mm) => treapExpected(n, mm, Hn), "slt-exp-treap"));
  parts.push(`<text class="slt-axis" x="${L.left + pw / 2}" y="${H - 3}" text-anchor="middle">position of the title in sorted order</text>`);
  const aria = `Comparisons to find each of ${n} titles in a skip list and a treap, with their expected values.`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

const mean = (a: Int32Array) => a.reduce((s, x) => s + x, 0) / a.length;
const max = (a: Int32Array) => a.reduce((s, x) => Math.max(s, x), 0);

export function readout(v: Run, m: number): string {
  const n = v.skipCost.length;
  const title = DATA.titles[v.smallKeys[m]];
  const sc = v.smallSkip.search(m);
  const tc = treapPath(v.smallTreap, m).length;
  const Hn = harmonicTable(n);
  let es = 0;
  for (let k = 1; k <= n; k++) es += skipExpected(n, v.p, k);
  es /= n;
  const et = 2 * (1 + 1 / n) * Hn[n] - 3;
  return (
    `<p>The traced search, for <strong>${esc(title)}</strong>, makes <strong>${sc}</strong> comparisons in the skip list and <strong>${tc}</strong> in the treap. Over the ${SMALL} drawn titles the means are ${num(mean(Int32Array.from({ length: SMALL }, (_, k) => v.smallSkip.search(k))), 2)} and ${num(mean(Int32Array.from({ length: SMALL }, (_, k) => treapPath(v.smallTreap, k).length)), 2)}.</p>` +
    `<p>Over all ${fmt(n)} titles, the skip list with <i>p</i> = 1/2 has ${v.skipHeight} levels and makes ${num(mean(v.skipCost), 2)} comparisons per search on average (expected ${num(es, 2)}), at most ${max(v.skipCost)}. ` +
    `The treap has height ${v.treapHeight} and mean depth ${num(mean(v.treapDepth), 2)} (expected ${num(et, 2)}).</p>`
  );
}

/** The drawn title whose search is traced: the one the skip list takes most comparisons to find. */
export function tracedKey(v: Run): number {
  let best = 0;
  for (let k = 1; k < SMALL; k++) if (v.smallSkip.search(k) > v.smallSkip.search(best)) best = k;
  return best;
}

export function initialRun(): Run {
  return run(DATA.order, 0.5, 1, mulberry32);
}

export function render(_props: Record<string, unknown>): string {
  const v = initialRun();
  const m = tracedKey(v);
  return [
    `<figure class="slt">`,
    `<div class="slt-pair">`,
    `<div><p class="slt-title">Skip list, <i>p</i> = 1/2 (levels 1, 2, … across)</p><div class="slt-chart">${skipChart(v, m)}</div></div>`,
    `<div><p class="slt-title">Treap (same keys, numbered as in the skip list)</p><div class="slt-chart">${treapChart(v, m)}</div></div>`,
    `</div>`,
    `<div class="slt-legend"><span class="slt-key slt-key-moved">moved to</span><span class="slt-key slt-key-stop">compared, ends a level</span><span class="slt-key slt-key-found">found</span><span class="slt-key slt-key-cmp">cmp: comparisons to find that title</span></div>`,
    `<div class="slt-readout">${readout(v, m)}</div>`,
    `<p class="slt-title">Comparisons to find each of the ${fmt(DATA.order.length)} titles</p>`,
    `<div class="slt-legend"><span class="slt-key slt-key-skip">skip list, <i>p</i> = 1/2</span><span class="slt-key slt-key-treap">treap</span><span class="slt-key slt-key-exp">expected for each position</span></div>`,
    `<div class="slt-chart slt-wide">${costChart(v)}</div>`,
    `<figcaption>The keys are ${fmt(DATA.order.length)} English Wikipedia article titles drawn at random from the ${fmt(DATA.eligible)} articles with titles of at most 32 characters that had 20 or more views in the hour ending 12:00 UTC on 4 March 2026, inserted in random order. The drawn structures hold the first ${SMALL} titles inserted. Levels and priorities come from a seeded generator when the page is built; a skip-list comparison is counted for each move, for each comparison that ends a level, and for the final equality test, and a treap search makes one comparison per node on its path.</figcaption>`,
    `</figure>`,
  ].join("");
}
