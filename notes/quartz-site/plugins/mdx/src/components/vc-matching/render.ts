// Markup for the vertex cover figure. The reader builds a maximal matching by
// choosing edges with neither end in the cover; each choice adds both ends.
// Once no such edge is left the cover is complete, and (where the preset
// allows) cover vertices whose neighbours are all in the cover can be dropped.
// Every finished cover adds a dot to a histogram of cover sizes beside the
// sizes the scan reaches over 1,000 random edge orders. The build renders the
// empty start with every control disabled; the client redraws the same parts
// with these functions.

import { esc } from "../../shared/format";
import { coverOf, distribution, droppable, optimum, preset, uncoveredEdges, type Graph } from "./model";

export interface Props {
  preset?: string;
}

export interface Attempt {
  /** Cover size when the matching became maximal. */
  size: number;
  /** Cover size once no vertex could be dropped, if the reader pruned. */
  pruned?: number;
}

export interface State {
  id: string;
  graph: Graph;
  prune: boolean;
  matching: number[];
  dropped: number[];
  attempts: Attempt[];
  opt: number;
  ref: { plain: Map<number, number>; pruned: Map<number, number> };
  /** True once the script drives the figure: edges and vertices become focusable buttons. */
  live: boolean;
}

export const REF_ORDERS = 1000;

export function initialState(props: Props = {}): State {
  const p = preset(props.preset);
  return { id: p.id, graph: p.graph, prune: p.prune, matching: [], dropped: [], attempts: [], opt: optimum(p.graph).size, ref: distribution(p.graph, REF_ORDERS), live: false };
}

const W = 600;
const PAD_X = 52;
/** Font sizes in SVG units on desktop and on a phone (style.scss). */
export const FONT = { name: [12, 21], hist: [12, 20] };

function height(g: Graph): number {
  return g.names.length > 8 ? 370 : 210;
}

function point(g: Graph, i: number): [number, number] {
  const [x, y] = g.xy[i];
  const narrow = g.names.length <= 8;
  const x0 = narrow ? 170 : PAD_X;
  const x1 = narrow ? W - 170 : W - PAD_X;
  return [x0 + x * (x1 - x0), 30 + y * (height(g) - 48)];
}

const edgeName = (g: Graph, e: number): string => `${g.names[g.edges[e][0]]}–${g.names[g.edges[e][1]]}`;

export const cover = (s: State) => coverOf(s.graph, s.matching, s.dropped);
export const isMaximal = (s: State) => uncoveredEdges(s.graph, cover(s)).length === 0;
/** Vertices the reader may drop now: only after the matching is maximal, and only where the preset prunes. */
export const canDrop = (s: State) => (s.prune && isMaximal(s) ? droppable(s.graph, cover(s)) : []);

export function chart(state: State): string {
  const g = state.graph;
  const c = cover(state);
  const open = new Set(uncoveredEdges(g, c));
  const matched = new Set(state.matching);
  const drops = new Set(canDrop(state));
  const focus = state.live ? 'tabindex="0"' : 'aria-disabled="true"';
  const edges = g.edges.map(([u, v], e) => {
    const [x1, y1] = point(g, u);
    const [x2, y2] = point(g, v);
    const cls = matched.has(e) ? "vm-matched" : open.has(e) ? "vm-open" : "vm-covered";
    const line = `<line class="vm-hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><line class="vm-edge" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    if (!open.has(e)) return `<g class="${cls}">${line}</g>`;
    return `<g class="${cls}" data-edge="${e}" role="button" aria-label="${esc(`Match ${edgeName(g, e)}`)}" ${focus}>${line}</g>`;
  });
  const nodes = g.names.map((name, i) => {
    const [x, y] = point(g, i);
    const cls = ["vm-node", c.has(i) ? "vm-in" : "vm-out", drops.has(i) ? "vm-drop" : ""].filter(Boolean).join(" ");
    const short = name.length > 5 ? name.slice(0, 4) : name;
    const attrs = drops.has(i) ? ` data-vertex="${i}" role="button" aria-label="${esc(`Drop ${name} from the cover`)}" ${focus}` : "";
    return (
      `<g class="${cls}"${attrs}><circle class="vm-ring" cx="${x}" cy="${y}" r="13"/><circle cx="${x}" cy="${y}" r="7"/>` +
      `<text class="vm-name vm-long" x="${x}" y="${y - 12}" text-anchor="middle">${esc(name)}</text>` +
      `<text class="vm-name vm-short" x="${x}" y="${y - 17}" text-anchor="middle">${esc(short)}</text></g>`
    );
  });
  const H = height(g);
  const aria = `${g.names.length} vertices and ${g.edges.length} edges. ${state.matching.length} matched edges, cover of ${c.size} vertices, ${open.size} edges not yet covered.`;
  return `<svg class="vm-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(aria)}">${edges.join("")}${nodes.join("")}</svg>`;
}

const HW = 600;
const HH = 162;
const BASE = 112;
const BAR = 66;

/** Cover sizes on the axis: OPT to 2 OPT, widened to any size seen. */
export function sizes(state: State): number[] {
  const seen = [...state.ref.plain.keys(), ...state.ref.pruned.keys(), ...state.attempts.flatMap((a) => [a.size, a.pruned ?? a.size])];
  const lo = Math.min(state.opt, ...seen);
  const hi = Math.max(2 * state.opt, ...seen);
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}

/** The histogram: the scan's cover sizes over random edge orders as bars, the reader's covers as dots. */
export function histogram(state: State): string {
  const xs = sizes(state);
  const col = (HW - 40) / xs.length;
  const x0 = (k: number) => 20 + k * col;
  const parts: string[] = [];
  const lane = state.prune ? col / 3 : col / 2;
  xs.forEach((size, k) => {
    const left = x0(k);
    const bars: [Map<number, number>, string][] = state.prune ? [[state.ref.plain, "vm-bar"], [state.ref.pruned, "vm-bar vm-bar-pruned"]] : [[state.ref.plain, "vm-bar"]];
    bars.forEach(([m, cls], j) => {
      const n = m.get(size) ?? 0;
      if (!n) return;
      const h = Math.max(1.5, (BAR * n) / REF_ORDERS);
      const bx = left + 4 + j * lane;
      parts.push(`<rect class="${cls}" x="${bx.toFixed(1)}" y="${(BASE - h).toFixed(1)}" width="${(lane - 4).toFixed(1)}" height="${h.toFixed(1)}"/>`);
      parts.push(`<text class="vm-count" x="${(bx + (lane - 4) / 2).toFixed(1)}" y="${(BASE - h - 4).toFixed(1)}" text-anchor="middle">${n}</text>`);
    });
    // the reader's covers, stacked in the column's last lane
    const dots = state.attempts.flatMap((a) => [...(a.size === size ? ["vm-dot"] : []), ...(a.pruned === size ? ["vm-dot vm-dot-pruned"] : [])]);
    const dx = left + (state.prune ? 2 : 1) * lane + lane / 2;
    // dots closer together once a column holds many, so the stack stays below the bound labels
    const gap = Math.min(8, 72 / Math.max(1, dots.length));
    dots.forEach((cls, i) => parts.push(`<circle class="${cls}" cx="${dx.toFixed(1)}" cy="${(BASE - 5 - i * gap).toFixed(1)}" r="${Math.min(3.6, Math.max(1.2, gap / 2)).toFixed(1)}"/>`));
    const mark = size === state.opt ? " vm-mark" : size === 2 * state.opt ? " vm-mark" : "";
    parts.push(`<text class="vm-tick${mark}" x="${(left + col / 2).toFixed(1)}" y="${BASE + 18}" text-anchor="middle">${size}</text>`);
  });
  const at = (size: number) => x0(xs.indexOf(size));
  parts.push(`<line class="vm-axis" x1="20" y1="${BASE}" x2="${HW - 20}" y2="${BASE}"/>`);
  for (const [size, label] of [[state.opt, "OPT"], [2 * state.opt, "2·OPT"]] as [number, string][]) {
    const x = at(size);
    parts.push(`<line class="vm-bound" x1="${x.toFixed(1)}" y1="22" x2="${x.toFixed(1)}" y2="${BASE}"/><text class="vm-tick vm-mark" x="${(x + 3).toFixed(1)}" y="18">${label}</text>`);
  }
  parts.push(`<text class="vm-tick" x="${HW / 2}" y="${BASE + 40}" text-anchor="middle">cover size</text>`);
  const mine = state.attempts.length ? `, and the reader's ${state.attempts.length} covers as dots` : "";
  const aria = `Cover sizes reached over ${REF_ORDERS} random edge orders${state.prune ? ", before and after pruning," : ""} as bars, between OPT = ${state.opt} and 2·OPT = ${2 * state.opt}${mine}.`;
  return `<svg class="vm-hist" viewBox="0 0 ${HW} ${HH}" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

export function tally(state: State): string {
  const m = state.matching.length;
  return `<span><b>${m}</b> matched edge${m === 1 ? "" : "s"}</span><span>cover <b>${cover(state).size}</b> vertices</span><span>optimum <b>${state.opt}</b></span>`;
}

export function status(state: State): string {
  const g = state.graph;
  const c = cover(state);
  const m = state.matching.length;
  const open = uncoveredEdges(g, c).length;
  if (!m) return esc(`Choose any dashed edge. Both of its ends join the cover, and every edge they touch is covered.`);
  if (open) return esc(`${m} matched edge${m === 1 ? "" : "s"}, ${c.size} vertices in the cover, ${open} edge${open === 1 ? "" : "s"} still dashed. Choose another.`);
  const lower = `The ${m} matched edges share no endpoint, so any cover needs at least ${m} vertices, and this one has 2 × ${m} = ${2 * m}.`;
  const ratio = `The optimum is ${state.opt}, a ratio of ${(c.size / state.opt).toFixed(2)}.`;
  if (!state.dropped.length) {
    const drops = canDrop(state).length;
    const next = state.prune ? (drops ? ` ${drops} ringed vertices have every neighbour in the cover; choosing one drops it.` : " No vertex can be dropped.") : "";
    return esc(`The matching is maximal: no edge has both ends outside the cover. ${lower} ${ratio}${next}`);
  }
  const more = canDrop(state).length;
  return esc(`Dropped ${state.dropped.length} vertices: the cover now has ${c.size}. ${more ? `${more} more can be dropped.` : "No vertex can be dropped without uncovering an edge."} ${ratio}`);
}

export function render(props: Props = {}): string {
  const state = initialState(props);
  const pruneKey = state.prune ? `<span><i class="vm-key-ring"></i>can be dropped</span>` : "";
  const pruneBars = state.prune ? ", before (gray) and after (green) the pruning pass that drops vertices in the order they joined" : "";
  return `<figure class="vm" data-preset="${esc(state.id)}">
<div class="vm-chart" data-part="chart">${chart(state)}</div>
<p class="vm-status" data-part="status" aria-live="polite">${status(state)}</p>
<p class="vm-tally"><span data-part="tally">${tally(state)}</span><button type="button" name="again" disabled>New cover</button></p>
<p class="vm-key"><span><i class="vm-key-open"></i>not yet covered</span><span><i class="vm-key-matched"></i>matched edge</span><span><i class="vm-key-in"></i>in the cover</span>${pruneKey}<span><i class="vm-key-dot"></i>your covers</span></p>
<div class="vm-hist-wrap" data-part="hist">${histogram(state)}</div>
<figcaption>Bars: cover sizes the edge scan reaches over ${REF_ORDERS} seeded random edge orders${pruneBars}, computed at build time. The optimum is found by exhaustive search.</figcaption>
</figure>`;
}
