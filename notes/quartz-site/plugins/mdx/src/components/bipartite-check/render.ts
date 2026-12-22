// Markup for the bipartite-check figure. Two presets share the model:
//
//   preset="colour"    the BFS two-colouring of an editable graph, drawn in
//                      BFS layer columns: the reader adds or removes edges by
//                      selecting two vertices, and the figure shows either
//                      the two sides or the same-layer edge that stops the
//                      run and the odd cycle it certifies;
//   preset="matching"  a static figure: one panel per phase of Hopcroft-Karp
//                      on a fixed graph, with each phase's BFS distances and
//                      augmenting paths, and a last panel with the Kőnig
//                      cover read off the final search.
//
// The build renders the colour preset on the note's graph with no vertex
// focusable; the client redraws it with the same functions.

import { esc } from "../../shared/format";
import { CHORD, COLOUR_GRAPH, colour, colourSnapshot, columns, hopcroftKarp, MATCH_GRAPH, matchSnapshot, presetKey, type ColourRun, type Graph, type MatchRun } from "./model";

export interface Props {
  preset?: unknown;
}

export function withoutChord(g: Graph): Graph {
  return { names: g.names, edges: g.edges.filter((_, e) => e !== CHORD) };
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

// ------------------------------------------------------------------ colour

export interface Layout {
  xy: [number, number][];
  col: number[];
  /** Column x positions, in column order. */
  colX: number[];
  /** Each column's BFS layer within its component (components sit side by side). */
  colLayer: number[];
}

/** Columns hold at most this many vertices in one line; more are split into two staggered lines. */
const COL_MAX = 5;

/** Vertices in BFS layer columns; within a column, ordered by their parent's row. */
export function layout(g: Graph): Layout {
  const { col, parent } = columns(g);
  const n = g.names.length;
  const ncol = Math.max(...col) + 1;
  const left = 44;
  const right = VIEW_W - 64;
  const colX = Array.from({ length: ncol }, (_, c) => (ncol === 1 ? VIEW_W / 2 : left + (c * (right - left)) / (ncol - 1)));
  const depth = (v: number): number => (parent[v] < 0 ? 0 : depth(parent[v]) + 1);
  const colLayer = colX.map((_, c) => depth(col.indexOf(c)));
  const row = new Array<number>(n).fill(0);
  const xy: [number, number][] = new Array(n);
  const top = 62;
  const bottom = VIEW_H - 28;
  for (let c = 0; c < ncol; c++) {
    const members = g.names.map((_, v) => v).filter((v) => col[v] === c);
    members.sort((a, b) => (parent[a] < 0 ? 0 : row[parent[a]]) - (parent[b] < 0 ? 0 : row[parent[b]]) || a - b);
    const k = members.length;
    const split = k > COL_MAX;
    const gapX = Math.min(22, ncol > 1 ? (right - left) / (ncol - 1) / 2 - R : 22);
    const gap = k > 1 ? Math.min(78, (bottom - top) / (k - 1)) : 0;
    const y0 = (top + bottom) / 2 - (gap * (k - 1)) / 2;
    members.forEach((v, i) => {
      row[v] = i;
      xy[v] = [colX[c] + (split ? (i % 2 ? gapX : -gapX) : 0), y0 + i * gap];
    });
  }
  return { xy, col, colX, colLayer };
}

/** Path of edge e: straight between columns, an arc to the right within a column. */
function edgeD(g: Graph, lay: Layout, e: number): string {
  const [u, v] = g.edges[e];
  const [ax, ay] = lay.xy[u];
  const [bx, by] = lay.xy[v];
  if (lay.col[u] !== lay.col[v]) {
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    return `M${f1(ax + ux * R)},${f1(ay + uy * R)} L${f1(bx - ux * R)},${f1(by - uy * R)}`;
  }
  const bulge = 30 + Math.abs(by - ay) * 0.25;
  const side = Math.max(ax, bx) + bulge + R > VIEW_W - 4 ? -1 : 1;
  const cx = (ax + bx) / 2 + side * bulge * 2;
  const cy = (ay + by) / 2;
  const start = (x: number, y: number, other: number) => [x + side * R * 0.75, y + Math.sign(other - y) * R * 0.66];
  const [sx, sy] = start(ax, ay, by);
  const [ex, ey] = start(bx, by, ay);
  return `M${f1(sx)},${f1(sy)} Q${f1(cx)},${f1(cy)} ${f1(ex)},${f1(ey)}`;
}

export interface ColourState {
  graph: Graph;
  /** The vertex chosen as the first end of an edge, or -1. */
  selected: number;
}

export const initialColour = (): ColourState => ({ graph: COLOUR_GRAPH, selected: -1 });

/** Adds the edge u-v, or removes it if present; edges are kept with the smaller end first. */
export function toggleEdge(g: Graph, u: number, v: number): { graph: Graph; added: boolean } {
  const [a, b] = u < v ? [u, v] : [v, u];
  const i = g.edges.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (i >= 0) return { graph: { names: g.names, edges: g.edges.filter((_, e) => e !== i) }, added: false };
  return { graph: { names: g.names, edges: [...g.edges, [a, b]] }, added: true };
}

export const isOriginal = (g: Graph): boolean =>
  g.edges.length === COLOUR_GRAPH.edges.length && COLOUR_GRAPH.edges.every(([a, b]) => g.edges.some(([x, y]) => x === a && y === b));

/** The graph drawn in BFS layer columns, coloured as the run left it. With live set, vertices take the keyboard. */
export function colourSvg(state: ColourState, live = false): string {
  const g = state.graph;
  const r = colour(g);
  const lay = layout(g);
  const s = colourSnapshot(r, r.events.length);
  const conflict = s.last?.kind === "conflict" ? s.last : null;
  const cycEdges = new Set(conflict?.cycleEdges ?? []);
  const cycVerts = new Set(conflict?.cycle ?? []);
  const tree = new Set(s.parentEdge.filter((e) => e >= 0));
  const out: string[] = [];
  lay.colX.forEach((x, c) => {
    out.push(`<text class="bpc-colhead" text-anchor="middle" x="${f1(x)}" y="24">L${lay.colLayer[c]}</text>`);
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
    const sel = state.selected === v;
    const cls = ["bpc-node", side, cycVerts.has(v) ? "bpc-on-cycle" : "", sel ? "bpc-selected" : "", live ? "bpc-pick" : ""].filter(Boolean).join(" ");
    const where = s.layer[v] < 0 ? "not reached" : `layer L${s.layer[v]}`;
    const attrs = live ? ` tabindex="0" role="button" aria-pressed="${sel}" aria-label="${esc(`Vertex ${name}, ${where}`)}"` : "";
    out.push(`<g class="${cls}" data-v="${v}"${attrs}><circle cx="${f1(x)}" cy="${f1(y)}" r="${R}"/><text class="bpc-name" text-anchor="middle" x="${f1(x)}" y="${f1(y)}">${esc(name)}</text></g>`);
  });
  const aria = `Graph with ${g.names.length} vertices and ${g.edges.length} edges drawn in breadth-first layers L0 to L${Math.max(...lay.colLayer)}; ${r.bipartite ? "it is bipartite" : `it is not bipartite, with an odd cycle of length ${r.cycle.length}`}.`;
  return `<svg class="bpc-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="${live ? "group" : "img"}" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

/** What the two-colouring of the current graph found. */
export function colourVerdict(run: ColourRun): string {
  const g = run.graph;
  const N = (v: number) => g.names[v];
  const last = run.events[run.events.length - 1];
  if (last.kind !== "conflict") {
    const side = (p: number) => g.names.filter((_, v) => run.layer[v] % 2 === p);
    return `No edge joins two vertices of one layer, so the graph is bipartite. Even layers give one side, {${side(0).join(", ")}}, and odd layers the other, {${side(1).join(", ")}}.`;
  }
  const [a, b] = g.edges[last.e];
  const v = a === last.u ? b : a;
  const z = last.cycle[Math.floor(last.cycle.length / 2)];
  const path = [...last.cycle, last.cycle[0]].map(N).join(" – ");
  return `Scanning ${N(last.u)} finds its neighbor ${N(v)} in the same layer, L${run.layer[last.u]}, so no 2-coloring exists and the run stops. Climbing the tree from ${N(last.u)} and ${N(v)} in lockstep meets at ${N(z)}, which gives the odd cycle ${path} of length ${last.cycle.length}.`;
}

// ---------------------------------------------------------------- matching

const PW = 300;
const PH = 196;
const PR = 12;
const ROW_X = 58;
const ROW_Y = 156;
const MX0 = 40;
const MX1 = PW - 16;

/** Font sizes of the matching panels in viewBox units (style.scss); the panels stay near their natural size on a phone. */
export const PANEL_SIZES = { "bpc-pname": 12, "bpc-pdist": 11, "bpc-title": 13, "bpc-prow": 13 };

function mx(i: number, n: number): number {
  return n === 1 ? (MX0 + MX1) / 2 : MX0 + (i * (MX1 - MX0)) / (n - 1);
}

export interface Phase {
  phase: number;
  /** Index of the phase's first event. */
  at: number;
  kind: "augment" | "cover";
}

/** The phases of a run, each starting at its layers (or final cover) event. */
export function phases(r: MatchRun): Phase[] {
  const out: Phase[] = [];
  r.events.forEach((ev, i) => {
    if (ev.kind === "layers") out.push({ phase: ev.phase, at: i, kind: "augment" });
    else if (ev.kind === "cover") out.push({ phase: ev.phase, at: i, kind: "cover" });
  });
  return out;
}

/**
 * One phase: the matching it starts from, the distances of its breadth-first
 * search, the layered edges, and the augmenting paths it finds (haloed); or,
 * for the last phase, the set Z and the Kőnig cover.
 */
export function phaseSvg(r: MatchRun, ph: Phase): string {
  const g = r.graph;
  const before = matchSnapshot(r, ph.at);
  const ev = r.events[ph.at];
  const layers = ev.kind === "layers" ? ev : null;
  const cover = ev.kind === "cover" ? ev : null;
  const paths: number[][] = [];
  for (let i = ph.at + 1; i < r.events.length; i++) {
    const e = r.events[i];
    if (e.kind !== "augment") break;
    paths.push(e.path);
  }
  const nL = g.left.length;
  const nR = g.right.length;
  const X = (x: number): [number, number] => [mx(x, nL), ROW_X];
  const Y = (y: number): [number, number] => [mx(y, nR), ROW_Y];
  const seg = (a: [number, number], b: [number, number]) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    return `M${f1(a[0] + ux * PR)},${f1(a[1] + uy * PR)} L${f1(b[0] - ux * PR)},${f1(b[1] - uy * PR)}`;
  };
  const out: string[] = [];
  const size = before.mateL.filter((y) => y >= 0).length;
  const title = cover
    ? `Phase ${ph.phase}: no path; cover of ${cover.coverL.length + cover.coverR.length} = |M|`
    : `Phase ${ph.phase}: ${paths.length} path${paths.length === 1 ? "" : "s"} of length ${layers!.len}, |M| ${size} → ${size + paths.length}`;
  out.push(`<text class="bpc-title" x="0" y="14">${esc(title)}</text>`);
  out.push(`<text class="bpc-prow" x="4" y="${ROW_X}">X</text>`);
  out.push(`<text class="bpc-prow" x="4" y="${ROW_Y}">Y</text>`);
  for (const path of paths) {
    for (let i = 0; i + 1 < path.length; i++) {
      const a = i % 2 === 0 ? X(path[i]) : Y(path[i]);
      const b = i % 2 === 0 ? Y(path[i + 1]) : X(path[i + 1]);
      out.push(`<path class="bpc-halo bpc-halo-aug" d="${seg(a, b)}"/>`);
    }
  }
  for (const [x, y] of g.edges) {
    const matched = before.mateL[x] === y;
    let cls = matched ? "bpc-matched" : "bpc-free";
    if (layers) {
      const layered = matched ? layers.distR[y] >= 0 && layers.distL[x] === layers.distR[y] + 1 : layers.distL[x] >= 0 && layers.distR[y] === layers.distL[x] + 1;
      if (layered) cls += " bpc-layered";
    }
    out.push(`<path class="bpc-edge ${cls}" d="${seg(X(x), Y(y))}"><title>${esc(`${g.left[x]} – ${g.right[y]}${matched ? " (matched)" : ""}`)}</title></path>`);
  }
  const node = (name: string, [x, y]: [number, number], matched: boolean, inZ: boolean, inCover: boolean, dist: number, below: boolean) => {
    const cls = ["bpc-node", matched ? "bpc-m" : "bpc-unm", inZ ? "bpc-z" : "", inCover ? "bpc-cover" : ""].filter(Boolean).join(" ");
    const lab = dist >= 0 ? `<text class="bpc-pdist" text-anchor="middle" x="${f1(x)}" y="${f1(below ? y + PR + 13 : y - PR - 5)}">${dist}</text>` : "";
    return `<g class="${cls}"><circle cx="${f1(x)}" cy="${f1(y)}" r="${PR}"/><text class="bpc-pname" text-anchor="middle" x="${f1(x)}" y="${f1(y)}">${esc(name)}</text>${lab}</g>`;
  };
  g.left.forEach((name, x) => out.push(node(name, X(x), before.mateL[x] >= 0, !!cover?.zL[x], !!cover?.coverL.includes(x), layers ? layers.distL[x] : -1, false)));
  g.right.forEach((name, y) => out.push(node(name, Y(y), before.mateR[y] >= 0, !!cover?.zR[y], !!cover?.coverR.includes(y), layers ? layers.distR[y] : -1, true)));
  const aria = cover
    ? `Phase ${ph.phase}: the search from the free vertices of X reaches no free vertex of Y, so the matching of size ${size} is maximum; the vertices it reached form Z, and (X \\ Z) ∪ (Y ∩ Z) = {${[...cover.coverL.map((x) => g.left[x]), ...cover.coverR.map((y) => g.right[y])].join(", ")}} is a vertex cover of the same size.`
    : `Phase ${ph.phase}: starting from a matching of size ${size}, the breadth-first search finds the nearest free vertex of Y at distance ${layers!.len}, and the phase augments along ${list(paths.map((p) => p.map((v, k) => (k % 2 === 0 ? g.left[v] : g.right[v])).join("–")))}.`;
  return `<svg class="bpc-panel" viewBox="0 0 ${PW} ${PH}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

function renderMatching(): string {
  const run = hopcroftKarp(MATCH_GRAPH);
  const legend = `<span><i class="bpc-key bpc-key-matched"></i>matched at the start of the phase</span><span><i class="bpc-key bpc-key-layered"></i>edge of the layered graph</span><span><i class="bpc-key bpc-key-path"></i>augmenting path found in the phase</span><span><i class="bpc-sw bpc-sw-z"></i>reached by the last search (Z)</span><span><i class="bpc-sw bpc-sw-cover"></i>Kőnig cover</span>`;
  return `<figure class="bpc bpc-static" data-mdx-static data-preset="matching" aria-label="Hopcroft-Karp, one panel per phase">
<p class="bpc-legend" aria-hidden="true">${legend}</p>
<div class="bpc-panels">${phases(run).map((ph) => phaseSvg(run, ph)).join("")}</div>
<figcaption>Hopcroft-Karp on a bipartite graph with seven vertices on each side, one panel per phase. Each panel shows the matching the phase starts from; numbers give each vertex's distance from the free vertices of X in the phase's breadth-first search, and the phase augments along every haloed path at once, all of the shortest length. The last search reaches no free vertex of Y; the set Z it reached gives the Kőnig cover (X \\ Z) ∪ (Y ∩ Z).</figcaption>
</figure>`;
}

function renderColour(): string {
  const state = initialColour();
  const legend = `<span><i class="bpc-sw bpc-side0"></i>even layer</span><span><i class="bpc-sw bpc-side1"></i>odd layer</span><span><i class="bpc-sw bpc-none"></i>not reached when the run stopped</span><span><i class="bpc-key bpc-key-tree"></i>BFS tree edge</span><span><i class="bpc-key bpc-key-clash"></i>same-layer edge</span><span><i class="bpc-key bpc-key-unseen"></i>not examined before the run stopped</span>`;
  return `<figure class="bpc" data-preset="colour" aria-label="Breadth-first two-coloring of an editable graph">
<div class="bpc-graph-wrap" data-part="graph">${colourSvg(state)}</div>
<div class="bpc-edit"><span class="bpc-hint" data-part="hint" aria-live="polite">Select two vertices to add or remove the edge between them.</span><button type="button" name="reset" disabled>Original graph</button></div>
<p class="bpc-narration" data-part="verdict" aria-live="polite">${esc(colourVerdict(colour(state.graph)))}</p>
<p class="bpc-legend" aria-hidden="true">${legend}</p>
<figcaption>Breadth-first two-coloring computed in the browser, rerun after every edit. Columns are the BFS layers from a; an edge inside one column stops the run, and the cycle that the climb to the lowest common ancestor closes is haloed. On the original graph, removing h – i leaves it bipartite.</figcaption>
</figure>`;
}

export function render(props: Props = {}): string {
  return presetKey(props.preset) === "matching" ? renderMatching() : renderColour();
}
