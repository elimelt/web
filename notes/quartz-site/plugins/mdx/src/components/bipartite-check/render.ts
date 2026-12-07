// Markup for the bipartite-check figure. Two presets share the frame and the
// step controls: "colour" replays the BFS two-coloring with its odd-cycle
// certificate, "matching" replays Hopcroft-Karp phase by phase and ends on the
// Kőnig cover. The build renders step 0 of the run; the client redraws the
// same parts with these functions as the reader steps.

import { esc } from "../../shared/format";
import {
  CHORD,
  COLOUR_GRAPH,
  colour,
  colourSnapshot,
  columns,
  hopcroftKarp,
  MATCH_GRAPH,
  matchSnapshot,
  presetKey,
  type BGraph,
  type ColourRun,
  type Graph,
  type MatchRun,
  type PresetKey,
} from "./model";

export interface Props {
  preset?: unknown;
}

export interface State {
  preset: PresetKey;
  /** The graph shown by the color preset, and whether its preset chord is present. */
  graph: Graph;
  chord: boolean;
  bgraph: BGraph;
  colourRun: ColourRun;
  matchRun: MatchRun;
  step: number;
  /** 0 for the preset graph, otherwise the seed of the random graph shown. */
  seed: number;
}

export function withoutChord(g: Graph): Graph {
  return { names: g.names, edges: g.edges.filter((_, e) => e !== CHORD) };
}

export function total(state: State): number {
  return state.preset === "colour" ? state.colourRun.events.length : state.matchRun.events.length;
}

export function initialState(preset: unknown): State {
  const key = presetKey(preset);
  const s: State = {
    preset: key,
    graph: COLOUR_GRAPH,
    chord: true,
    bgraph: MATCH_GRAPH,
    colourRun: colour(COLOUR_GRAPH),
    matchRun: hopcroftKarp(MATCH_GRAPH),
    step: 0,
    seed: 0,
  };
  return s;
}

export const VIEW_W = 560;
export const VIEW_H = 280;
const R = 17;
const f1 = (x: number) => x.toFixed(1);

/** Font sizes in viewBox units on desktop and on a phone (style.scss). */
export const SIZES = { desktop: { name: 15, label: 13 }, phone: { name: 22, label: 20 } };

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

// ------------------------------------------------------------------ color

export interface Layout {
  xy: [number, number][];
  col: number[];
  /** Column x positions, in column order. */
  colX: number[];
}

/** Vertices in BFS layer columns; within a column, ordered by their parent's row. */
export function layout(g: Graph): Layout {
  const { col, parent } = columns(g);
  const n = g.names.length;
  const ncol = Math.max(...col) + 1;
  const left = 44;
  const right = VIEW_W - 64;
  const colX = Array.from({ length: ncol }, (_, c) => (ncol === 1 ? VIEW_W / 2 : left + (c * (right - left)) / (ncol - 1)));
  const row = new Array<number>(n).fill(0);
  const xy: [number, number][] = new Array(n);
  const top = 62;
  const bottom = VIEW_H - 28;
  for (let c = 0; c < ncol; c++) {
    const members = g.names.map((_, v) => v).filter((v) => col[v] === c);
    members.sort((a, b) => (parent[a] < 0 ? 0 : row[parent[a]]) - (parent[b] < 0 ? 0 : row[parent[b]]) || a - b);
    const k = members.length;
    const gap = k > 1 ? Math.min(78, (bottom - top) / (k - 1)) : 0;
    const y0 = (top + bottom) / 2 - (gap * (k - 1)) / 2;
    members.forEach((v, i) => {
      row[v] = i;
      xy[v] = [colX[c], y0 + i * gap];
    });
  }
  return { xy, col, colX };
}

/** Path of edge e: straight between columns, an arc to the right within a column. */
function edgeD(g: Graph, lay: Layout, e: number): string {
  const [u, v] = g.edges[e];
  const [ax, ay] = lay.xy[u];
  const [bx, by] = lay.xy[v];
  if (u === v) return `M${ax - 8},${ay - R + 2} C${ax - 30},${ay - R - 34} ${ax + 30},${ay - R - 34} ${ax + 8},${ay - R + 2}`;
  if (lay.col[u] !== lay.col[v]) {
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    return `M${f1(ax + ux * R)},${f1(ay + uy * R)} L${f1(bx - ux * R)},${f1(by - uy * R)}`;
  }
  const bulge = 30 + Math.abs(by - ay) * 0.25;
  const side = ax + bulge + R > VIEW_W - 4 ? -1 : 1;
  const cx = ax + side * bulge * 2;
  const cy = (ay + by) / 2;
  const start = (y: number, other: number) => [ax + side * R * 0.75, y + Math.sign(other - y) * R * 0.66];
  const [sx, sy] = start(ay, by);
  const [ex, ey] = start(by, ay);
  return `M${f1(sx)},${f1(sy)} Q${f1(cx)},${f1(cy)} ${f1(ex)},${f1(ey)}`;
}

export function colourSvg(state: State): string {
  const r = state.colourRun;
  const g = r.graph;
  const lay = layout(state.seed === 0 ? COLOUR_GRAPH : g);
  const s = colourSnapshot(r, state.step);
  const conflict = s.last?.kind === "conflict" ? s.last : null;
  const cycEdges = new Set(conflict?.cycleEdges ?? []);
  const cycVerts = new Set(conflict?.cycle ?? []);
  const tree = new Set(s.parentEdge.filter((e) => e >= 0));
  const out: string[] = [];
  lay.colX.forEach((x, c) => {
    out.push(`<text class="bpc-colhead" text-anchor="middle" x="${f1(x)}" y="24">L${c}</text>`);
  });
  for (const e of cycEdges) out.push(`<path class="bpc-halo" d="${edgeD(g, lay, e)}"/>`);
  g.edges.forEach((_, e) => {
    const cls = conflict && e === conflict.e ? "bpc-clash" : tree.has(e) ? "bpc-tree" : s.examined.has(e) ? "bpc-seen" : "bpc-unseen";
    const [u, v] = g.edges[e];
    out.push(`<path class="bpc-edge ${cls}" d="${edgeD(g, lay, e)}"><title>${esc(`${g.names[u]} – ${g.names[v]}`)}</title></path>`);
  });
  g.names.forEach((name, v) => {
    const [x, y] = lay.xy[v];
    const side = s.layer[v] < 0 ? "bpc-none" : s.layer[v] % 2 === 0 ? "bpc-side0" : "bpc-side1";
    const cls = ["bpc-node", side, s.current === v ? "bpc-current" : "", cycVerts.has(v) ? "bpc-on-cycle" : ""].filter(Boolean).join(" ");
    out.push(`<g class="${cls}"><circle cx="${f1(x)}" cy="${f1(y)}" r="${R}"/><text class="bpc-name" text-anchor="middle" x="${f1(x)}" y="${f1(y)}">${esc(name)}</text></g>`);
  });
  const aria = `Graph with ${g.names.length} vertices drawn in breadth-first layers L0 to L${lay.colX.length - 1}, after ${s.step} of ${r.events.length} steps.`;
  return `<svg class="bpc-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

export function queueHtml(state: State): string {
  const r = state.colourRun;
  const s = colourSnapshot(r, state.step);
  const chips = s.queue.length
    ? s.queue.map((v) => `<span class="bpc-chip ${s.layer[v] % 2 === 0 ? "bpc-side0" : "bpc-side1"}">${esc(r.graph.names[v])}</span>`).join("")
    : `<span class="bpc-dim">empty</span>`;
  return `<span class="bpc-k">Queue</span><span class="bpc-chips">${chips}</span>`;
}

export function colourNarration(state: State): string {
  const r = state.colourRun;
  const g = r.graph;
  const N = (v: number) => g.names[v];
  const s = colourSnapshot(r, state.step);
  const ev = s.last;
  const other = (e: number, u: number) => (g.edges[e][0] === u ? g.edges[e][1] : g.edges[e][0]);
  if (!ev) return esc(`No vertex is colored. The search will start at ${N(0)} in layer L0.`);
  if (ev.kind === "root") {
    return esc(ev.s === 0 ? `${N(ev.s)} starts the search in layer L0 and is colored blue.` : `Every vertex reachable so far is colored. ${N(ev.s)} starts a new component in layer L0.`);
  }
  if (ev.kind === "done") {
    const side = (p: number) => g.names.filter((_, v) => r.layer[v] % 2 === p);
    return esc(`No edge joins two vertices of one layer, so the graph is bipartite. Even layers give one side, {${side(0).join(", ")}}, and odd layers the other, {${side(1).join(", ")}}.`);
  }
  const found = ev.found.map((e) => N(other(e, ev.u)));
  const lead = `Dequeue ${N(ev.u)} (layer L${s.layer[ev.u]}).`;
  const disc = found.length ? ` ${list(found)} ${found.length === 1 ? "joins" : "join"} layer L${s.layer[ev.u] + 1} with the other color.` : "";
  if (ev.kind === "scan") {
    const seen = ev.seen.map((e) => N(other(e, ev.u)));
    const rest = seen.length ? ` ${list(seen)} ${seen.length === 1 ? "is" : "are"} already colored, in an adjacent layer.` : found.length ? "" : " Every neighbor is already colored, in an adjacent layer.";
    return esc(lead + disc + rest);
  }
  const v = other(ev.e, ev.u);
  const loop = ev.cycle.length === 1;
  if (loop) return esc(`${lead} The self-loop at ${N(ev.u)} joins a vertex to itself, an odd cycle of length 1, so the graph is not bipartite.`);
  const z = ev.cycle[Math.floor(ev.cycle.length / 2)];
  const path = [...ev.cycle, ev.cycle[0]].map(N).join(" – ");
  return esc(
    `${lead}${disc} Its neighbor ${N(v)} is also in layer L${s.layer[ev.u]}, so no 2-coloring exists. Climbing the tree from ${N(ev.u)} and ${N(v)} in lockstep meets at ${N(z)}, which gives the odd cycle ${path} of length ${ev.cycle.length}.`,
  );
}

// ---------------------------------------------------------------- matching

const ROW_X = 210;
const ROW_Y = 70;
const MX0 = 92;
const MX1 = VIEW_W - 40;

function mx(i: number, n: number): number {
  return n === 1 ? (MX0 + MX1) / 2 : MX0 + (i * (MX1 - MX0)) / (n - 1);
}

export function matchSvg(state: State): string {
  const r = state.matchRun;
  const g = r.graph;
  const s = matchSnapshot(r, state.step);
  const ev = s.last;
  const nL = g.left.length;
  const nR = g.right.length;
  const X = (x: number): [number, number] => [mx(x, nL), ROW_Y];
  const Y = (y: number): [number, number] => [mx(y, nR), ROW_X];
  const seg = (a: [number, number], b: [number, number]) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    return `M${f1(a[0] + ux * R)},${f1(a[1] + uy * R)} L${f1(b[0] - ux * R)},${f1(b[1] - uy * R)}`;
  };
  const path = ev?.kind === "augment" ? ev.path : null;
  const onPath = new Set<string>();
  if (path) for (let i = 0; i + 1 < path.length; i++) onPath.add(i % 2 === 0 ? `${path[i]},${path[i + 1]}` : `${path[i + 1]},${path[i]}`);
  const layers = s.layers && ev?.kind === "layers" ? s.layers : null;
  const cover = ev?.kind === "cover" ? ev : null;
  const out: string[] = [];
  out.push(`<text class="bpc-rowhead" text-anchor="start" x="6" y="${ROW_Y}">X</text>`);
  out.push(`<text class="bpc-rowhead" text-anchor="start" x="6" y="${ROW_X}">Y</text>`);
  if (path) {
    for (let i = 0; i + 1 < path.length; i++) {
      const a = i % 2 === 0 ? X(path[i]) : Y(path[i]);
      const b = i % 2 === 0 ? Y(path[i + 1]) : X(path[i + 1]);
      out.push(`<path class="bpc-halo bpc-halo-aug" d="${seg(a, b)}"/>`);
    }
  }
  for (const [x, y] of g.edges) {
    const matched = s.mateL[x] === y;
    let cls = matched ? "bpc-matched" : "bpc-free";
    if (layers) {
      const layered = matched ? layers.distR[y] >= 0 && layers.distL[x] === layers.distR[y] + 1 : layers.distL[x] >= 0 && layers.distR[y] === layers.distL[x] + 1;
      if (layered) cls += " bpc-layered";
    }
    if (onPath.has(`${x},${y}`)) cls += " bpc-on-path";
    out.push(`<path class="bpc-edge ${cls}" d="${seg(X(x), Y(y))}"><title>${esc(`${g.left[x]} – ${g.right[y]}${matched ? " (matched)" : ""}`)}</title></path>`);
  }
  const node = (name: string, [x, y]: [number, number], matched: boolean, inZ: boolean, inCover: boolean, dist: number, below: boolean) => {
    const cls = ["bpc-node", matched ? "bpc-m" : "bpc-unm", inZ ? "bpc-z" : "", inCover ? "bpc-cover" : ""].filter(Boolean).join(" ");
    const lab = dist >= 0 ? `<text class="bpc-dist" text-anchor="middle" x="${f1(x)}" y="${f1(below ? y + R + 20 : y - R - 7)}">${dist}</text>` : "";
    return `<g class="${cls}"><circle cx="${f1(x)}" cy="${f1(y)}" r="${R}"/><text class="bpc-name" text-anchor="middle" x="${f1(x)}" y="${f1(y)}">${esc(name)}</text>${lab}</g>`;
  };
  g.left.forEach((name, x) => out.push(node(name, X(x), s.mateL[x] >= 0, !!cover?.zL[x], !!cover?.coverL.includes(x), layers ? layers.distL[x] : -1, false)));
  g.right.forEach((name, y) => out.push(node(name, Y(y), s.mateR[y] >= 0, !!cover?.zR[y], !!cover?.coverR.includes(y), layers ? layers.distR[y] : -1, true)));
  const size = s.mateL.filter((y) => y >= 0).length;
  const aria = `Bipartite graph with ${nL} left and ${nR} right vertices; matching of size ${size} after ${s.step} of ${r.events.length} steps.`;
  return `<svg class="bpc-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

export function matchTally(state: State): string {
  const r = state.matchRun;
  const s = matchSnapshot(r, state.step);
  const size = s.mateL.filter((y) => y >= 0).length;
  const ev = s.last;
  const phase = ev ? ev.phase : 0;
  const parts = [`<span>phase <b>${phase}</b></span>`, `<span>|M| <b>${size}</b></span>`];
  if (s.layers && ev?.kind !== "cover") parts.push(`<span>path length <b>${s.layers.len}</b></span>`);
  if (ev?.kind === "cover") parts.push(`<span>cover <b>${ev.coverL.length + ev.coverR.length}</b></span>`);
  return parts.join("");
}

export function matchNarration(state: State): string {
  const r = state.matchRun;
  const g = r.graph;
  const s = matchSnapshot(r, state.step);
  const ev = s.last;
  const name = (i: number, k: number) => (k % 2 === 0 ? g.left[i] : g.right[i]);
  if (!ev) return esc("The matching is empty. Each phase starts with a breadth-first search from every free vertex of X.");
  if (ev.kind === "layers") {
    const free = g.left.filter((_, x) => s.mateL[x] < 0);
    const first = ev.phase === 1 ? " With M empty, every edge is an augmenting path of length 1." : "";
    return esc(
      `Phase ${ev.phase}: breadth-first search from the free vertices ${list(free)}, along unmatched edges into Y and matched edges back into X. Numbers are distances. The nearest free vertex of Y is at distance ${ev.len}, so every path augmented in this phase has ${ev.len} edge${ev.len === 1 ? "" : "s"}.${first}`,
    );
  }
  if (ev.kind === "augment") {
    const p = ev.path.map((v, k) => name(v, k)).join(" – ");
    const swaps = ev.path.length > 2 ? ` Its ${ev.path.length / 2 - 1} matched edge${ev.path.length > 4 ? "s leave" : " leaves"} M and its ${ev.path.length / 2} unmatched edges enter it.` : "";
    return esc(`Augment along ${p}.${swaps} |M| rises to ${ev.size}.`);
  }
  const cov = [...ev.coverL.map((x) => g.left[x]), ...ev.coverR.map((y) => g.right[y])];
  const size = s.mateL.filter((y) => y >= 0).length;
  return esc(
    `Phase ${ev.phase}: the search reaches no free vertex of Y, so no augmenting path exists and M is maximum (Berge). Let Z be the vertices it reached, filled orange. (X \\ Z) ∪ (Y ∩ Z) = {${cov.join(", ")}} covers every edge and has ${cov.length} vertices, equal to |M| = ${size} (Kőnig).`,
  );
}

// ------------------------------------------------------------------ shared

export function stepLabel(state: State): string {
  return `${state.step} / ${total(state)}`;
}

export function graphSvg(state: State): string {
  return state.preset === "colour" ? colourSvg(state) : matchSvg(state);
}

export function statusHtml(state: State): string {
  return state.preset === "colour" ? queueHtml(state) : matchTally(state);
}

export function narration(state: State): string {
  return state.preset === "colour" ? colourNarration(state) : matchNarration(state);
}

export function render(props: Props = {}): string {
  const state = initialState(props.preset);
  const colourKind = state.preset === "colour";
  const legend = colourKind
    ? `<span><i class="bpc-sw bpc-side0"></i>even layer</span><span><i class="bpc-sw bpc-side1"></i>odd layer</span><span><i class="bpc-sw bpc-none"></i>not yet reached</span><span><i class="bpc-key bpc-key-tree"></i>BFS tree edge</span><span><i class="bpc-key bpc-key-clash"></i>same-layer edge</span>`
    : `<span><i class="bpc-key bpc-key-matched"></i>matched edge</span><span><i class="bpc-key bpc-key-path"></i>augmenting path</span><span><i class="bpc-sw bpc-sw-m"></i>matched vertex</span><span><i class="bpc-sw bpc-sw-z"></i>reached by the last search (Z)</span><span><i class="bpc-sw bpc-sw-cover"></i>Kőnig cover</span>`;
  const chord = colourKind
    ? `<button type="button" name="chord" aria-pressed="true" disabled>Edge h – i</button>`
    : "";
  const caption = colourKind
    ? "Breadth-first two-coloring computed in the browser. Columns are BFS layers; each step dequeues one vertex and colors its new neighbors. An edge inside one column ends the run and the cycle it closes is highlighted. Edge h – i toggles the one edge that makes the preset graph non-bipartite; Random graph draws a connected graph on nine vertices that may or may not be bipartite."
    : "Hopcroft-Karp computed in the browser, one phase and one augmenting path per step. During a breadth-first step, numbers give each vertex's distance from the free vertices of X and the edges of the layered graph are drawn darker. The last step fills the set Z reached by the final search and rings the Kőnig cover read off it. Random graph draws a bipartite graph with seven vertices on each side.";
  return `<figure class="bpc" data-preset="${state.preset}" aria-label="${colourKind ? "Breadth-first two-coloring stepper" : "Hopcroft-Karp matching stepper"}">
<div class="bpc-graph-wrap" data-part="graph">${graphSvg(state)}</div>
<div class="bpc-status" data-part="status">${statusHtml(state)}</div>
<div class="bpc-steps">
<button type="button" name="first" aria-label="Back to the start" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous step" disabled>◀</button>
<button type="button" name="next" aria-label="Next step" disabled>▶</button>
<button type="button" name="last" aria-label="Run to the end" disabled>⏭</button>
<output name="step">${stepLabel(state)}</output>
<span class="bpc-views">${chord}<button type="button" name="random" disabled>Random graph</button><button type="button" name="preset" disabled>Original</button></span>
</div>
<p class="bpc-narration" data-part="narration" aria-live="polite">${narration(state)}</p>
<p class="bpc-legend" aria-hidden="true">${legend}</p>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
