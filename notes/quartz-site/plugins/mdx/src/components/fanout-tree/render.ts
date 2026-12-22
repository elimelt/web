// Markup for the fan-out tree: the tree as tiers the reader edits (fan-out
// steppers on each tier, a hedge choice on each tier's incoming edges, add or
// remove a tier, the leaf distribution), the root's latency as a
// complementary CDF, and a table of percentiles. The build renders the
// default tree; the client redraws everything from these functions.

import { esc, num } from "../../shared/format";
import { DT, evaluate, LEAF_KEYS, LEAVES, leafCdf, MAX_K, MAX_TIERS, N, quantile, type Cdf, type Tier, type TreeResult } from "./model";

const P = "fanout-tree";

export const K_STEPS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64].filter((k) => k <= MAX_K);
export const HEDGES: [string, number | null][] = [
  ["no hedge", null],
  ["hedge at p90", 0.9],
  ["hedge at p95", 0.95],
  ["hedge at p99", 0.99],
];

export interface State {
  tiers: Tier[];
  leaf: number;
}

export const initialState = (): State => ({ tiers: [{ k: 8, hedge: null }, { k: 8, hedge: null }], leaf: 1 });

const xCache = new Map<number, Cdf>();
export const leafGrid = (key: number): Cdf => {
  if (!xCache.has(key)) xCache.set(key, leafCdf(LEAVES[key]));
  return xCache.get(key)!;
};

export interface Computed {
  tree: TreeResult;
  plain: TreeResult | null;
  flat: TreeResult;
  one: Cdf;
}

export function compute(s: State): Computed {
  const x = leafGrid(s.leaf);
  const tree = evaluate(s.tiers, x);
  const hedged = s.tiers.some((t) => t.hedge !== null);
  const plain = hedged ? evaluate(s.tiers.map((t) => ({ ...t, hedge: null })), x) : null;
  const flat = evaluate([{ k: tree.leaves, hedge: null }], x);
  return { tree, plain, flat, one: x };
}

// ---- The tree.

function dots(k: number, leaf: boolean): string {
  const shown = Math.min(k, 8);
  const r = 5;
  const gap = 15;
  const parts: string[] = [];
  for (let i = 0; i < shown; i++) {
    const x = 8 + i * gap + (i === shown - 1 && k > shown ? 16 : 0);
    parts.push(`<circle class="${P}-node${leaf ? ` ${P}-leaf` : ""}" cx="${x}" cy="9" r="${r}"/>`);
  }
  if (k > shown) parts.push(`<text class="${P}-ell" x="${8 + (shown - 1) * gap + 1}" y="13">…</text>`);
  return `<svg class="${P}-dots" viewBox="0 0 150 18" aria-hidden="true">${parts.join("")}</svg>`;
}

export function treeHtml(s: State, c: Computed, enabled: boolean): string {
  const dis = enabled ? "" : " disabled";
  const rows: string[] = [`<div class="${P}-root"><span class="${P}-rootdot"></span>root (client)</div>`];
  let servers = 1;
  s.tiers.forEach((t, d) => {
    const leaf = d === s.tiers.length - 1;
    servers *= t.k;
    const tr = c.tree.tiers[d];
    const hedgeOpts = HEDGES.map(([label, q]) => `<option value="${q ?? ""}"${q === t.hedge ? " selected" : ""}>${label}</option>`).join("");
    const delay = tr.delay !== null ? `<span class="${P}-delay">after ${Math.round(tr.delay)} µs, ${num(100 * tr.share, 1)}% of calls</span>` : "";
    const ki = K_STEPS.indexOf(t.k);
    rows.push(
      `<div class="${P}-edge"><label><span class="${P}-sr">Calls into tier ${d + 1}:</span><select name="hedge-${d}"${dis}>${hedgeOpts}</select></label>${delay}</div>`,
      `<div class="${P}-tier${leaf ? ` ${P}-leaves` : ""}">` +
        dots(t.k, leaf) +
        `<span class="${P}-k"><button type="button" name="less-${d}" aria-label="Fewer children per parent in tier ${d + 1}"${ki <= 0 ? " disabled" : dis}>−</button>` +
        `<output name="k-${d}">×${t.k}</output>` +
        `<button type="button" name="more-${d}" aria-label="More children per parent in tier ${d + 1}"${ki >= K_STEPS.length - 1 ? " disabled" : dis}>+</button></span>` +
        `<span class="${P}-count">${servers} ${leaf ? (servers === 1 ? "leaf" : "leaves") : servers === 1 ? "server" : "servers"}</span>` +
        `</div>`,
    );
  });
  const leafOpts = LEAF_KEYS.map((k) => `<option value="${k}"${k === s.leaf ? " selected" : ""}>${k === 1 ? "measured alone" : `measured inside fan-out ${k}`}</option>`).join("");
  rows.push(
    `<div class="${P}-actions">` +
      `<button type="button" name="add"${s.tiers.length >= MAX_TIERS ? " disabled" : dis}>Add a tier</button>` +
      `<button type="button" name="remove"${s.tiers.length <= 1 ? " disabled" : dis}>Remove a tier</button>` +
      `</div>`,
    `<label class="${P}-leafsel">Each call's latency <select name="leaf"${dis}>${leafOpts}</select></label>`,
  );
  return rows.join("");
}

// ---- The root's latency, as the share of requests slower than t.

const CW = 340;
const CH = 250;
const M = { l: 44, r: 10, t: 10, b: 36 };
const T_LO = 20;
const T_HI = 20000;
const Y_LO = 1e-4;
const xOf = (t: number) => M.l + (Math.log10(t / T_LO) / Math.log10(T_HI / T_LO)) * (CW - M.l - M.r);
const yOf = (p: number) => M.t + (-Math.log10(Math.max(Y_LO, p)) / -Math.log10(Y_LO)) * (CH - M.t - M.b);

function ccdfAt(c: Cdf, t: number): number {
  const j = t / DT;
  const i = Math.floor(j);
  if (i >= N - 1) return 1 - c[N - 1];
  return 1 - (c[i] + (c[i + 1] - c[i]) * (j - i));
}

function path(c: Cdf): string {
  const pts: string[] = [];
  for (let i = 0; i <= 240; i++) {
    const t = T_LO * (T_HI / T_LO) ** (i / 240);
    const p = ccdfAt(c, t);
    pts.push(`${xOf(t).toFixed(1)},${yOf(p).toFixed(1)}`);
    if (p < Y_LO) break;
  }
  return `M${pts.join("L")}`;
}

export function chart(c: Computed): string {
  const parts: string[] = [];
  for (const t of [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) {
    const major = [100, 1000, 10000].includes(t);
    parts.push(`<line class="${P}-grid${major ? ` ${P}-major` : ""}" x1="${xOf(t)}" x2="${xOf(t)}" y1="${M.t}" y2="${CH - M.b}"/>`);
    if ([20, 100, 1000, 10000].includes(t)) parts.push(`<text class="${P}-tick" x="${xOf(t)}" y="${CH - M.b + 14}" text-anchor="middle">${t >= 1000 ? `${t / 1000} ms` : `${t} µs`}</text>`);
  }
  for (const [p, label] of [[1, "all"], [0.1, "10%"], [0.01, "1%"], [0.001, "0.1%"], [0.0001, "0.01%"]] as [number, string][]) {
    parts.push(`<line class="${P}-grid${p === 0.01 ? ` ${P}-major` : ""}" x1="${M.l}" x2="${CW - M.r}" y1="${yOf(p)}" y2="${yOf(p)}"/>`);
    parts.push(`<text class="${P}-tick" x="${M.l - 4}" y="${yOf(p) + 4}" text-anchor="end">${label}</text>`);
  }
  parts.push(`<text class="${P}-tick" x="${CW - M.r}" y="${CH - 4}" text-anchor="end">root latency t</text>`);
  parts.push(`<text class="${P}-tick" x="${M.l}" y="${CH - 4}">requests slower than t</text>`);
  parts.push(`<path class="${P}-one" d="${path(c.one)}"/>`);
  parts.push(`<path class="${P}-flat" d="${path(c.flat.root)}"/>`);
  if (c.plain) parts.push(`<path class="${P}-plain" d="${path(c.plain.root)}"/>`);
  parts.push(`<path class="${P}-tree" d="${path(c.tree.root)}"/>`);
  return `<svg class="${P}-chart" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Share of root requests slower than each latency, for this tree, the flat fan-out to the same leaves, and one call.">${parts.join("")}</svg>`;
}

// ---- Percentiles.

const us = (v: number) => (!Number.isFinite(v) ? "> 32 ms" : v >= 1000 ? `${num(v / 1000, 2)} ms` : `${Math.round(v)} µs`);

export function tableBody(s: State, c: Computed): string {
  const row = (cls: string, label: string, cdf: Cdf, calls: string) =>
    `<tr class="${P}-row-${cls}"><th scope="row"><span class="${P}-key"></span>${esc(label)}</th>` +
    [0.5, 0.99, 0.999].map((q) => `<td>${us(quantile(cdf, q))}</td>`).join("") +
    `<td>${calls}</td></tr>`;
  const rows = [row("tree", "This tree", c.tree.root, num(c.tree.calls, c.tree.calls === Math.round(c.tree.calls) ? 0 : 1))];
  if (c.plain) rows.push(row("plain", "Without hedges", c.plain.root, String(c.plain.calls)));
  rows.push(row("flat", `Flat, ${c.tree.leaves} ${c.tree.leaves === 1 ? "leaf" : "leaves"}`, c.flat.root, String(c.flat.calls)));
  rows.push(row("one", "One call", c.one, "1"));
  return rows.join("");
}

export function note(s: State, c: Computed): string {
  if (!c.plain) return `Mark an edge hedged to send a second copy of a slow call; deeper trees add a call's latency per tier.`;
  const extra = c.tree.calls / c.tree.baseCalls - 1;
  return `Hedging sends ${num(100 * extra, 1)}% more calls and moves the p99.9 from ${us(quantile(c.plain.root, 0.999))} to ${us(quantile(c.tree.root, 0.999))}.`;
}

export function render(): string {
  const s = initialState();
  const c = compute(s);
  return [
    `<figure class="${P}">`,
    `<form class="${P}-layout">`,
    `<div class="${P}-tree" data-part="tree">${treeHtml(s, c, false)}</div>`,
    `<div class="${P}-plot" data-part="chart">${chart(c)}</div>`,
    `</form>`,
    `<table class="${P}-table"><thead><tr><th scope="col">Root latency</th><th scope="col">p50</th><th scope="col">p99</th><th scope="col">p99.9</th><th scope="col">calls</th></tr></thead>`,
    `<tbody data-part="rows">${tableBody(s, c)}</tbody></table>`,
    `<p class="${P}-note" data-part="note" aria-live="polite">${note(s, c)}</p>`,
    `<figcaption>Computed, not measured: every call to a server costs one independent draw from a redis GET latency recorded on the testbed, a mid-tier server answers after its own draw plus its slowest child, and a hedged call sends a second copy to another replica after that percentile of the child's response time, at no cost to arm. The curves are the share of root requests slower than each latency (log scales): this tree (blue), the same tree without hedges (dashed), a flat fan-out to the same number of leaves (orange) and a single call (grey). The leaf histograms hold 60,000 calls (alone) to 3.84 million (inside fan-out 64), so a call slower than the slowest one recorded has probability zero here.</figcaption>`,
    `</figure>`,
  ].join("");
}
