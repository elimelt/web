// The join-order figure's markup, shared by the build and the browser: the
// reader's forest of join trees over Q5's six relations, a readout of the
// plan's cost and rank, and the dynamic-programming table of subsets.

import { esc } from "../../shared/format";
import {
  bits, cost, dp, estimate, FULL, hasCross, isLeaf, join, joins, KEYS, leaf, LEAF_NOTE, leftDeep, linked, label,
  planOf, rankOf, ranking, size, TABLES, truth, type DpEntry, type Ranking, type Tree,
} from "./model";

export interface State {
  forest: Tree[];
  selected: number | null;
  status: string;
}

export const W = 400;
export const H = 262;
const LEAF_Y = 222;
const LEVEL = 40;
const BOX_W = 64;
const BOX_H = 30;
const slotX = (k: number) => 35 + k * 66;

/** Q5's FROM clause order, joined left-deep: a plausible plan written by hand. */
export const handOrder = (): Tree => {
  const [R, N, C, S, O, L] = KEYS.map((_, i) => leaf(i));
  return join(join(join(join(join(C, O), L), S), N), R);
};

export const initialState = (): State => ({ forest: [handOrder()], selected: null, status: "" });

/** Whole numbers below 10,000 in full; larger ones to three figures. */
export function fmt(n: number): string {
  const r = Math.round(n);
  if (r < 10000) return r.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const units: [number, string][] = [[1e9, "G"], [1e6, "M"], [1e3, "k"]];
  for (const [u, s] of units) {
    if (r >= u) {
      const v = r / u;
      return `${v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)}${s}`;
    }
  }
  return String(r);
}

let cache: { est: Map<number, DpEntry>; rankTrue: Ranking; dpTree: Tree } | null = null;
export function tables() {
  if (!cache) {
    const est = dp(estimate);
    cache = { est, rankTrue: ranking(truth), dpTree: planOf(est, FULL) };
  }
  return cache;
}

interface Placed {
  t: Tree;
  x: number;
  y: number;
  root: number | null;
}

function place(forest: Tree[]): Placed[] {
  const out: Placed[] = [];
  let slot = 0;
  const walk = (t: Tree, root: number | null): { x: number; h: number } => {
    if (isLeaf(t)) {
      const x = slotX(slot++);
      out.push({ t, x, y: LEAF_Y, root });
      return { x, h: 0 };
    }
    const a = walk(t.left, null);
    const b = walk(t.right, null);
    const h = Math.max(a.h, b.h) + 1;
    const x = (a.x + b.x) / 2;
    out.push({ t, x, y: LEAF_Y - h * LEVEL, root });
    return { x, h };
  };
  forest.forEach((t, i) => {
    const before = out.length;
    walk(t, null);
    out[out.length - 1].root = i;
    void before;
  });
  return out;
}

function nodeSvg(p: Placed, state: State): string {
  const { t, x, y, root } = p;
  const isRoot = root !== null;
  const selected = isRoot && state.selected === root;
  const cls = ["join-order-dp-node", isLeaf(t) ? "is-leaf" : "is-join"];
  if (!isLeaf(t) && !linked(t.left.mask, t.right.mask)) cls.push("is-cross");
  if (isRoot) cls.push("is-root");
  let lines: string;
  let name: string;
  if (isLeaf(t)) {
    const i = t.leaf;
    lines = `<text class="join-order-dp-main" x="${x}" y="${y - 2}">${TABLES[i]}</text><text class="join-order-dp-sub" x="${x}" y="${y + 10}">${fmt(truth(t.mask))}</text>`;
    if (LEAF_NOTE[i] !== TABLES[i]) lines += `<text class="join-order-dp-note" x="${x}" y="${y + BOX_H / 2 + 12}">${esc(LEAF_NOTE[i].replace(`${TABLES[i]} `, ""))}</text>`;
    name = `${TABLES[i]}, ${fmt(truth(t.mask))} rows`;
  } else {
    lines = `<text class="join-order-dp-main" x="${x}" y="${y - 2}">${fmt(truth(t.mask))}</text><text class="join-order-dp-sub" x="${x}" y="${y + 10}">est ${fmt(estimate(t.mask))}</text>`;
    name = `join of ${bits(t.mask).map((i) => TABLES[i]).join(", ")}: ${fmt(truth(t.mask))} rows, estimated ${fmt(estimate(t.mask))}${linked(t.left.mask, t.right.mask) ? "" : ", a Cartesian product"}`;
  }
  const box = `<rect x="${x - BOX_W / 2}" y="${y - BOX_H / 2}" width="${BOX_W}" height="${BOX_H}" rx="4"/>`;
  const attrs = isRoot
    ? ` tabindex="0" role="button" aria-pressed="${selected}" data-root="${root}" aria-label="${esc(name)}"`
    : "";
  let split = "";
  if (isRoot && !isLeaf(t)) {
    const sx = x + BOX_W / 2 - 1;
    const sy = y - BOX_H / 2 + 1;
    split = `<g class="join-order-dp-split" tabindex="0" role="button" data-split="${root}" aria-label="Split this join"><circle cx="${sx}" cy="${sy}" r="7"/><path d="M${sx - 3} ${sy - 3}L${sx + 3} ${sy + 3}M${sx + 3} ${sy - 3}L${sx - 3} ${sy + 3}"/></g>`;
  }
  return `<g class="${cls.join(" ")}${selected ? " is-selected" : ""}"${attrs}>${box}${lines}</g>${split}`;
}

export function svg(state: State): string {
  const placed = place(state.forest);
  const at = new Map<Tree, Placed>(placed.map((p) => [p.t, p]));
  let edges = "";
  for (const p of placed) {
    if (isLeaf(p.t)) continue;
    for (const c of [p.t.left, p.t.right]) {
      const q = at.get(c)!;
      edges += `<line x1="${p.x}" y1="${p.y + BOX_H / 2}" x2="${q.x}" y2="${q.y - BOX_H / 2}"/>`;
    }
  }
  const nodes = placed.map((p) => nodeSvg(p, state)).join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="join-order-dp-tree" role="group" aria-label="Join trees. Pick two tiles to join them.">` +
    `<g class="join-order-dp-edges">${edges}</g>${nodes}</svg>`;
}

/** The reader's plan so far: C_out of every join made, true and estimated. */
export function readout(state: State): string {
  const { rankTrue, dpTree } = tables();
  const made = state.forest.flatMap(joins);
  const trueSum = made.reduce((s, j) => s + truth(j.mask), 0);
  const estSum = made.reduce((s, j) => s + estimate(j.mask), 0);
  const best = rankTrue.costs[0];
  const worst = rankTrue.costs[rankTrue.costs.length - 1];
  if (state.forest.length > 1) {
    const sofar = made.length
      ? `Joins so far produce <b>${fmt(trueSum)}</b> rows in all (estimated ${fmt(estSum)}).`
      : "No joins yet.";
    return `${sofar} Pick a tile, then another, to join them; ${state.forest.length - 1} more join${state.forest.length > 2 ? "s" : ""} to go.`;
  }
  const t = state.forest[0];
  const c = cost(t, truth);
  const r = rankOf(rankTrue.costs, c);
  const ld = leftDeep(t) ? `, ${rankOf(rankTrue.leftDeep, c)} of ${rankTrue.leftDeep.length} left-deep trees` : "";
  const cross = hasCross(t) ? " It contains a Cartesian product." : "";
  const dpTrue = cost(dpTree, truth);
  return `This plan's joins produce <b>${fmt(c)}</b> rows (C<sub>out</sub>; estimated ${fmt(cost(t, estimate))}), rank <b>${r}</b> of ${rankTrue.costs.length} join trees${ld}.${cross} ` +
    `The cheapest tree produces ${fmt(best)} and the most expensive ${fmt(worst)}; the optimizer's choice from estimates, outlined in the table, produces ${fmt(dpTrue)}.`;
}

export function lattice(state: State): string {
  const { est, dpTree } = tables();
  const chosen = new Set(joins(dpTree).map((j) => j.mask));
  const yours = new Set(state.forest.flatMap(joins).map((j) => j.mask));
  let rows = "";
  for (let k = 2; k <= KEYS.length; k++) {
    const entries = [...est.values()].filter((e) => size(e.mask) === k).sort((a, b) => a.mask - b.mask);
    const chips = entries
      .map((e) => {
        const cls = ["join-order-dp-chip"];
        if (chosen.has(e.mask)) cls.push("is-dp");
        if (yours.has(e.mask)) cls.push("is-yours");
        return `<button type="button" class="${cls.join(" ")}" name="chip" value="${e.mask}" disabled aria-label="${esc(`${bits(e.mask).map((i) => TABLES[i]).join(", ")}: best estimated cost ${fmt(e.cost)}. Build this subplan.`)}"><b>${label(e.mask)}</b><span>${fmt(e.cost)}</span></button>`;
      })
      .join("");
    rows += `<div class="join-order-dp-level"><span class="join-order-dp-k">${k}</span><div class="join-order-dp-chips">${chips}</div></div>`;
  }
  return rows;
}

export function render(): string {
  const state = initialState();
  return `<figure class="join-order-dp">
<div class="join-order-dp-canvas" data-part="canvas">${svg(state)}</div>
<div class="join-order-dp-bar"><p class="join-order-dp-readout" data-part="readout" aria-live="polite">${readout(state)}</p><button type="button" name="clear" disabled>Unjoin all</button></div>
<div class="join-order-dp-table"><p class="join-order-dp-head">Dynamic programming table: the lowest estimated C<sub>out</sub> for each connected set of tables (R region, N nation, C customer, S supplier, O orders, L lineitem). Outlined: the optimizer's plan. Shaded: joins in the tree above. Pick a set to build its plan.</p><div data-part="lattice">${lattice(state)}</div></div>
<figcaption>TPC-H Q5 at scale factor 0.01, on tables generated from the specification's column distributions. True sizes were counted with SQLite; estimates multiply per-column selectivities (1 / distinct values) as if the predicates were independent. C<sub>out</sub> is the total number of rows the joins produce; scans cost nothing.</figcaption>
</figure>`;
}

/** Rebuilds the forest so that it holds the DP's plan for a set, other relations left as tiles. */
export function withPlan(forest: Tree[], mask: number): Tree[] {
  const { est } = tables();
  const keep = forest.filter((t) => !(t.mask & mask));
  const freed = forest.filter((t) => t.mask & mask).flatMap((t) => bits(t.mask & ~mask)).map((i) => leaf(i));
  return [...keep, planOf(est, mask), ...freed];
}
