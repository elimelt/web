// Markup for the union-find stepper. The build renders the finished run (every
// edge processed) so the page shows the final forest before the script loads;
// the client redraws the same parts with these functions as the reader steps
// through the edge stream or changes the linking and find rules.

import { esc } from "../../shared/format";
import { findKey, GRAPH_H, linkKey, natural, run, stateAt, VIEW_W, wordsGraph, type FindRule, type LinkRule, type Run } from "./model";

export interface Props {
  link?: unknown;
  find?: unknown;
}

export interface State {
  run: Run;
  step: number;
  /** 0 for the sorted order, otherwise the seed of the shuffle shown. */
  seed: number;
}

export function initialState(link: LinkRule, find: FindRule): State {
  const g = wordsGraph();
  const r = run(g, natural(g), link, find);
  return { run: r, step: r.steps.length, seed: 0 };
}

export const R = 17;
const f1 = (x: number) => x.toFixed(1);

/** Font sizes in viewBox units on desktop and on a phone (style.scss). */
export const FONT = { word: { desktop: 13, phone: 17 }, rank: { desktop: 12, phone: 16 } };

const name = (r: Run, v: number) => r.graph.names[v];
const edgeLabel = (r: Run, e: number) => `${name(r, r.graph.edges[e][0])}–${name(r, r.graph.edges[e][1])}`;

/** Edge status at a step: index into the order, or the step that processed it. */
function edgeStatus(r: Run, step: number): { done: Map<number, boolean>; current: number } {
  const done = new Map<number, boolean>();
  for (let i = 0; i < step; i++) done.set(r.steps[i].e, r.steps[i].linked !== null);
  return { done, current: step > 0 ? r.steps[step - 1].e : -1 };
}

function segment(ax: number, ay: number, bx: number, by: number, r0: number, r1: number) {
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / len;
  const uy = (by - ay) / len;
  return { x1: ax + ux * r0, y1: ay + uy * r0, x2: bx - ux * r1, y2: by - uy * r1, ux, uy };
}

export function graphSvg(state: State): string {
  const r = state.run;
  const g = r.graph;
  const { done, current } = edgeStatus(r, state.step);
  const cur = current >= 0 ? g.edges[current] : null;
  const edges = g.edges.map(([u, v], e) => {
    const s = segment(g.xy[u][0], g.xy[u][1], g.xy[v][0], g.xy[v][1], R, R);
    const status = done.has(e) ? (done.get(e) ? "uf-joined" : "uf-redundant") : "uf-pending";
    const label = `${edgeLabel(r, e)}: ${done.has(e) ? (done.get(e) ? "joined two trees" : "already connected") : "not yet processed"}`;
    return `<g class="uf-edge ${status}${e === current ? " uf-current" : ""}"><title>${esc(label)}</title><line x1="${f1(s.x1)}" y1="${f1(s.y1)}" x2="${f1(s.x2)}" y2="${f1(s.y2)}"/></g>`;
  });
  const nodes = g.names.map((w, v) => {
    const [x, y] = g.xy[v];
    const hot = cur && (cur[0] === v || cur[1] === v);
    return `<g class="uf-node${hot ? " uf-end" : ""}"><circle cx="${x}" cy="${y}" r="${R}"/><text class="uf-word" x="${x}" y="${y}">${esc(w)}</text></g>`;
  });
  const aria = `Word-ladder graph of ${g.names.length} words and ${g.edges.length} edges; ${state.step} of ${r.steps.length} edges processed.`;
  return `<svg class="uf-graph" viewBox="0 0 ${VIEW_W} ${GRAPH_H}" role="img" aria-label="${esc(aria)}">${edges.join("")}${nodes.join("")}</svg>`;
}

export function streamHtml(state: State): string {
  const r = state.run;
  const { done, current } = edgeStatus(r, state.step);
  const chips = r.order.map((e) => {
    const cls = e === current ? "uf-chip uf-chip-current" : done.has(e) ? (done.get(e) ? "uf-chip uf-chip-joined" : "uf-chip uf-chip-redundant") : "uf-chip";
    return `<span class="${cls}">${esc(edgeLabel(r, e))}</span>`;
  });
  return `<span class="uf-k">Edge stream</span><span class="uf-chips">${chips.join("")}</span>`;
}

export const PAD = 20;
export const TOP = 46;
export const LEVEL = 56;

export interface Layout {
  x: number[];
  y: number[];
  /** Width of one leaf column in viewBox units. */
  slot: number;
}

/**
 * Positions for the forest: trees ordered by their smallest vertex, children
 * by index, each leaf in its own column, each parent centred over its first
 * and last child, one level per depth.
 */
export function forestLayout(parent: number[], level = LEVEL): Layout {
  const n = parent.length;
  const kids: number[][] = Array.from({ length: n }, () => []);
  const roots: number[] = [];
  for (let v = 0; v < n; v++) (parent[v] === v ? roots : kids[parent[v]]).push(v);
  const minOf = (v: number): number => Math.min(v, ...kids[v].map(minOf));
  roots.sort((a, b) => minOf(a) - minOf(b));
  const col: number[] = new Array(n).fill(0);
  const depth: number[] = new Array(n).fill(0);
  let next = 0;
  const place = (v: number, d: number) => {
    depth[v] = d;
    if (!kids[v].length) {
      col[v] = next++;
      return;
    }
    for (const c of kids[v]) place(c, d + 1);
    col[v] = (col[kids[v][0]] + col[kids[v][kids[v].length - 1]]) / 2;
  };
  for (const root of roots) place(root, 0);
  const slot = Math.min(56, (VIEW_W - 2 * PAD) / Math.max(next, 1));
  const x0 = (VIEW_W - slot * next) / 2 + slot / 2;
  return { x: col.map((c) => x0 + c * slot), y: depth.map((d) => TOP + d * level), slot };
}

/** Smallest level spacing: a node diameter plus room for a short arrow between levels. */
export const LEVEL_MIN = 2 * R + 14;
/** Depth budget at full spacing; taller forests squeeze their levels toward LEVEL_MIN. */
const LEVEL_BUDGET = 3 * LEVEL;

const runHeight = (r: Run) => Math.max(1, ...r.steps.map((s) => s.height));

/** Level spacing for a run: full spacing up to height 3, then squeezed so tall naive forests leave less empty space. */
export function forestLevel(r: Run): number {
  return Math.max(LEVEL_MIN, Math.min(LEVEL, LEVEL_BUDGET / runHeight(r)));
}

/** The forest panel's height: enough for the tallest forest of the run, so it never resizes while stepping. */
export function forestHeight(r: Run): number {
  return TOP + runHeight(r) * forestLevel(r) + R + 10;
}

export function forestSvg(state: State): string {
  const r = state.run;
  const n = r.graph.names.length;
  const s = stateAt(r, state.step);
  const step = state.step > 0 ? r.steps[state.step - 1] : null;
  const lay = forestLayout(s.parent, forestLevel(r));
  const onU = new Set(step?.pathU ?? []);
  const onV = new Set(step?.pathV ?? []);
  const moved = new Set((step?.moved ?? []).map(([v]) => v));
  const out: string[] = [];
  for (let v = 0; v < n; v++) {
    const p = s.parent[v];
    if (p === v) continue;
    const seg = segment(lay.x[v], lay.y[v], lay.x[p], lay.y[p], R, R + 2);
    const hx = seg.x2 - seg.ux * 8;
    const hy = seg.y2 - seg.uy * 8;
    const w = 4.2;
    const cls = step?.linked && step.linked[0] === v ? "uf-ptr uf-link" : moved.has(v) ? "uf-ptr uf-moved" : "uf-ptr";
    const title = `${name(r, v)} → ${name(r, p)}`;
    out.push(
      `<g class="${cls}"><title>${esc(title)}</title><line x1="${f1(seg.x1)}" y1="${f1(seg.y1)}" x2="${f1(hx)}" y2="${f1(hy)}"/><polygon points="${f1(seg.x2)},${f1(seg.y2)} ${f1(hx - seg.uy * w)},${f1(hy + seg.ux * w)} ${f1(hx + seg.uy * w)},${f1(hy - seg.ux * w)}"/></g>`,
    );
  }
  for (let v = 0; v < n; v++) {
    const x = lay.x[v];
    const y = lay.y[v];
    const cls = ["uf-node", onU.has(v) ? "uf-on-u" : onV.has(v) ? "uf-on-v" : ""].filter(Boolean).join(" ");
    out.push(`<g class="${cls}"><circle cx="${f1(x)}" cy="${y}" r="${R}"/><text class="uf-word" x="${f1(x)}" y="${y}">${esc(name(r, v))}</text></g>`);
    if (s.parent[v] === v && r.link !== "naive") {
      out.push(`<text class="uf-rank" x="${f1(x)}" y="${y - R - 5}">${s.rank[v]}</text>`);
    }
  }
  const aria = `Parent-pointer forest with ${s.components} trees and height ${s.height}.`;
  return `<svg class="uf-forest" viewBox="0 0 ${VIEW_W} ${forestHeight(r)}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

const RULE_TEXT: Record<LinkRule, string> = { naive: "naive linking", rank: "union by rank", size: "union by size" };

function walk(r: Run, path: number[]): string {
  const x = name(r, path[0]);
  if (path.length === 1) return `${x} is a root (0 hops)`;
  return `find(${x}) walks ${path.map((v) => name(r, v)).join(" → ")} (${path.length - 1} hop${path.length === 2 ? "" : "s"})`;
}

export function narration(state: State): string {
  const r = state.run;
  const total = r.steps.length;
  const n = r.graph.names.length;
  if (state.step === 0) {
    return esc(`Before the first edge every vertex is its own root: ${n} trees, ${n} components. Each step processes the next edge of the stream with ${RULE_TEXT[r.link]} and ${r.find === "plain" ? "a plain find" : `path ${r.find}`}.`);
  }
  if (state.step === total) {
    const last = r.steps[total - 1];
    return esc(
      `All ${total} edges are processed. ${n - last.components} of them joined two trees and ${total - (n - last.components)} closed a cycle, leaving ${last.components} components. The ${2 * total} finds walked ${last.total} parent pointers in total, and the forest has height ${last.height}.`,
    );
  }
  const s = r.steps[state.step - 1];
  const parts = [`Edge ${state.step} of ${total} is ${edgeLabel(r, s.e)}: ${walk(r, s.pathU)}, and ${walk(r, s.pathV)}.`];
  const rootU = s.pathU[s.pathU.length - 1];
  const rootV = s.pathV[s.pathV.length - 1];
  if (s.linked) {
    const [a, b] = s.linked;
    const prev = stateAt(r, state.step - 1);
    if (r.link === "naive") parts.push(`The roots differ, so naive linking points ${name(r, rootU)} at ${name(r, rootV)}.`);
    else if (r.link === "rank") {
      parts.push(
        prev.rank[a] === prev.rank[b]
          ? `Both roots have rank ${prev.rank[a]}, so ${name(r, a)} goes under ${name(r, b)}, whose rank rises to ${s.rank[b]}.`
          : `${name(r, a)} has rank ${prev.rank[a]} and ${name(r, b)} rank ${prev.rank[b]}, so ${name(r, a)} goes under ${name(r, b)}.`,
      );
    } else {
      const vx = (k: number) => `${k} vert${k === 1 ? "ex" : "ices"}`;
      parts.push(`${name(r, a)} roots ${vx(prev.rank[a])} and ${name(r, b)} ${prev.rank[b]}, so ${name(r, a)} goes under ${name(r, b)}, which now roots ${s.rank[b]}.`);
    }
  } else {
    parts.push(`Both finds reach ${name(r, rootU)}, so ${name(r, s.u)} and ${name(r, s.v)} are already connected and the edge changes no component.`);
  }
  if (s.moved.length) {
    const how = r.find === "compression" ? "Path compression" : "Path halving";
    parts.push(`${how} repoints ${s.moved.map(([v, , p]) => `${name(r, v)} to ${name(r, p)}`).join(", ")}.`);
  }
  parts.push(`${s.components} component${s.components === 1 ? "" : "s"} remain${s.components === 1 ? "s" : ""}.`);
  return esc(parts.join(" "));
}

export function tally(state: State): string {
  const r = state.run;
  const s = stateAt(r, state.step);
  const hops = state.step > 0 ? r.steps[state.step - 1].hops : 0;
  const cells: [string, number][] = [
    ["components", s.components],
    ["path this edge", hops],
    ["total path", s.total],
    ["height", s.height],
  ];
  return cells.map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join("");
}

export function stepLabel(state: State): string {
  return `${state.step} / ${state.run.steps.length}`;
}

const option = (value: string, text: string, chosen: string) => `<option value="${value}"${value === chosen ? " selected" : ""}>${text}</option>`;

export function render(props: Props = {}): string {
  const link = linkKey(props.link);
  const find = findKey(props.find);
  const state = initialState(link, find);
  return `<figure class="uf" data-link="${link}" data-find="${find}" aria-label="Union-find stepper on a word-ladder graph">
<div class="uf-graph-wrap" data-part="graph">${graphSvg(state)}</div>
<p class="uf-stream" data-part="stream">${streamHtml(state)}</p>
<div class="uf-steps">
<button type="button" name="first" aria-label="Back to the start" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous edge" disabled>◀</button>
<button type="button" name="next" aria-label="Next edge" disabled>▶</button>
<button type="button" name="last" aria-label="Process every edge" disabled>⏭</button>
<output name="step">${stepLabel(state)}</output>
<span class="uf-views">
<button type="button" name="shuffle" disabled>Shuffle order</button>
<button type="button" name="sorted" disabled>Sorted order</button>
</span>
</div>
<div class="uf-rules">
<label><span>Link</span><select name="link" disabled>${option("naive", "naive", link)}${option("rank", "by rank", link)}${option("size", "by size", link)}</select></label>
<label><span>Find</span><select name="find" disabled>${option("plain", "plain", find)}${option("compression", "path compression", find)}${option("halving", "path halving", find)}</select></label>
</div>
<div class="uf-forest-wrap" data-part="forest">${forestSvg(state)}</div>
<p class="uf-narration" data-part="narration" aria-live="polite">${narration(state)}</p>
<p class="uf-tally" data-part="tally">${tally(state)}</p>
<p class="uf-legend" aria-hidden="true"><span><i class="uf-sw uf-sw-u"></i>path of find(u)</span><span><i class="uf-sw uf-sw-v"></i>path of find(v)</span><span><i class="uf-key uf-key-link"></i>new link</span><span><i class="uf-key uf-key-moved"></i>repointed by compression or halving</span><span><i class="uf-key uf-key-redundant"></i>edge inside one component</span></p>
<figcaption>Union-find computed in the browser on the word-ladder graph of 13 three-letter words from the dwyl/english-words list, joined when they differ in one letter. The edge stream lists the edges in processing order, sorted by default. Below the controls is the parent-pointer forest after the current edge, each root at the top of its tree; the number above a root is its rank or, under union by size, its size. Shuffle order replays the stream in a random order.</figcaption>
</figure>`;
}
