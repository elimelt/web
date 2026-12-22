// Markup for the breadth-first search figures. Two presets are static: the
// finished queue search drawn by layers with its edge classes and a trace
// table ("layers"), and the 3-cube coloured by layer parity ("bipartite").
// The "bottom-up" preset is the direction chooser: one row per level, where
// the reader picks top-down or bottom-up and the graph shows the checks that
// level makes. The build renders every figure finished; the client redraws
// the chooser's parts with these functions.

import { esc } from "../../shared/format";
import {
  cheapestDirs,
  examined,
  layout,
  LEFT,
  levelRun,
  oddCycle,
  presetKey,
  PRESETS,
  queueRun,
  ROW_H,
  TOP,
  totalChecks,
  traceRows,
  VIEW_W,
  type Dir,
  type Graph,
  type LevelRun,
  type QueueRun,
} from "./model";

export interface Props {
  preset?: unknown;
}

export interface State {
  preset: string;
  view: "trace" | "parity" | "level";
  graph: Graph;
  xy: [number, number][];
  rows: number;
  height: number;
  R: number;
  q: QueueRun;
  lv: LevelRun;
  /** Direction chosen for each level (the chooser only). */
  dirs: Dir[];
  /** The level whose checks the graph shows. */
  focus: number;
  /** 0 for the preset graph, otherwise the seed of the random graph shown. */
  seed: number;
}

/** The level a reader sees first: the one whose top-down step wastes the most checks. */
function firstFocus(lv: LevelRun): number {
  let best = 0;
  lv.levels.forEach((l, i) => {
    if (l.td - l.next.length > lv.levels[best].td - lv.levels[best].next.length) best = i;
  });
  return best;
}

export function stateFor(preset: string, graph: Graph, seed = 0): State {
  const view = PRESETS[preset].view;
  const { xy, rows, height, radius } = layout(graph);
  const q = queueRun(graph);
  const lv = levelRun(graph);
  return { preset, view, graph, xy, rows, height, R: radius, q, lv, dirs: lv.levels.map(() => "td"), focus: firstFocus(lv), seed };
}

export function initialState(preset: unknown): State {
  const key = presetKey(preset);
  return stateFor(key, PRESETS[key].graph);
}

/** Font sizes in viewBox units on desktop and on a phone (style.scss). */
export const FONT = { name: [14, 21], long: [13, 17], small: [11, 15], band: [12, 18] };
const f1 = (x: number) => x.toFixed(1);

/** The class that sets a vertex name's size: long names, small vertices, or neither. */
export function nameClass(state: State): string {
  if (state.graph.names.some((x) => x.length > 1)) return "bfsl-name bfsl-long";
  return state.R < 14 ? "bfsl-name bfsl-small" : "bfsl-name";
}

function obstructed(xy: [number, number][], a: number, b: number, clear: number): boolean {
  const [ax, ay] = xy[a];
  const [bx, by] = xy[b];
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  return xy.some(([ox, oy], i) => {
    if (i === a || i === b) return false;
    const t = ((ox - ax) * dx + (oy - ay) * dy) / l2;
    if (t <= 0 || t >= 1) return false;
    return Math.hypot(ax + t * dx - ox, ay + t * dy - oy) < clear;
  });
}

/** Path of edge e: straight, or bowed when it would pass through another vertex. */
export function edgePath(state: State, e: number): string {
  const R = state.R;
  const [u, v] = state.graph.edges[e];
  const [ax, ay] = state.xy[u];
  const [bx, by] = state.xy[v];
  let bend = 0;
  if (Math.abs(ay - by) < 1) {
    // same row: bow upwards, more for longer spans
    if (obstructed(state.xy, u, v, R + 4)) bend = Math.min(ROW_H * 0.42, 12 + Math.abs(bx - ax) * 0.12);
  } else if (obstructed(state.xy, u, v, R + 6)) {
    bend = 22;
  }
  const len = Math.hypot(bx - ax, by - ay) || 1;
  // control point to the left of a->b when going left to right, i.e. upwards for a row
  const [p, q] = ax <= bx ? [[ax, ay], [bx, by]] : [[bx, by], [ax, ay]];
  const cx = (p[0] + q[0]) / 2 + ((q[1] - p[1]) / len) * bend;
  const cy = (p[1] + q[1]) / 2 - ((q[0] - p[0]) / len) * bend;
  const trim = (x: number, y: number, tx: number, ty: number): [number, number] => {
    const l = Math.hypot(tx - x, ty - y) || 1;
    return [x + ((tx - x) / l) * R, y + ((ty - y) / l) * R];
  };
  const [sx, sy] = trim(ax, ay, cx, cy);
  const [ex, ey] = trim(bx, by, cx, cy);
  return `M${f1(sx)},${f1(sy)} Q${f1(cx)},${f1(cy)} ${f1(ex)},${f1(ey)}`;
}

function bands(state: State, focus = -1): string {
  const out: string[] = [];
  const maxD = Math.max(...state.q.dist);
  for (let i = 0; i < state.rows; i++) {
    const y = TOP + i * ROW_H;
    const cls = ["bfsl-band", i % 2 ? "bfsl-odd" : "", i === focus ? "bfsl-focus" : ""].filter(Boolean).join(" ");
    out.push(`<rect class="${cls}" x="4" y="${y - ROW_H / 2 + 3}" width="${VIEW_W - 8}" height="${ROW_H - 6}" rx="6"/>`);
    out.push(`<text class="bfsl-band-label" x="12" y="${y}">${i > maxD ? "∞" : `L${i}`}</text>`);
  }
  return out.join("");
}

function nodeSvg(state: State, v: number, cls: string): string {
  const [x, y] = state.xy[v];
  return `<g class="bfsl-node ${cls}"><circle cx="${f1(x)}" cy="${y}" r="${state.R}"/><text class="${nameClass(state)}" x="${f1(x)}" y="${y}">${esc(state.graph.names[v])}</text></g>`;
}

function svg(state: State, aria: string, body: string, focus = -1): string {
  return `<svg class="bfsl-graph" viewBox="0 0 ${VIEW_W} ${state.height}" role="img" aria-label="${esc(aria)}">${bands(state, focus)}${body}</svg>`;
}

// ---------------------------------------------------------------- static figures

/** The finished search: edges by class, and for the trace view the odd cycle of the last same-layer edge. */
export function finishedSvg(state: State): string {
  const g = state.graph;
  const r = state.q;
  const lastSame = r.cls.lastIndexOf("same");
  const cyc = state.view === "trace" && lastSame >= 0 ? oddCycle(g, r.parent, r.dist, lastSame) : null;
  const halos = (cyc?.edges ?? []).map((e) => `<path class="bfsl-halo" d="${edgePath(state, e)}"/>`);
  const edges = g.edges.map(([u, v], e) => {
    const c = r.cls[e];
    const what = c === "tree" ? "tree edge" : c === "same" ? "non-tree edge within a layer" : "non-tree edge between adjacent layers";
    return `<g class="bfsl-edge bfsl-${c}"><title>${esc(`${g.names[u]} – ${g.names[v]}: ${what}`)}</title><path d="${edgePath(state, e)}"/></g>`;
  });
  const onCycle = new Set(cyc?.vertices ?? []);
  const nodes = g.names.map((_, v) => {
    const fill = state.view === "parity" ? (r.dist[v] % 2 ? "bfsl-odd-layer" : "bfsl-even-layer") : "bfsl-plain";
    return nodeSvg(state, v, [fill, onCycle.has(v) ? "bfsl-on-cycle" : ""].filter(Boolean).join(" "));
  });
  const aria = `Undirected graph with ${g.names.length} vertices and ${g.edges.length} edges drawn in BFS layers from ${g.names[g.source]}, edges marked as tree edges, edges between adjacent layers and edges within a layer.`;
  return svg(state, aria, halos.join("") + edges.join("") + nodes.join(""));
}

export function counts(state: State): { tree: number; same: number; adjacent: number } {
  const out = { tree: 0, same: 0, adjacent: 0 };
  for (const c of state.q.cls) out[c]++;
  return out;
}

/** One row per dequeued vertex: its list in scan order (discoveries in bold) and the queue after it. */
export function traceTable(state: State): string {
  const N = (v: number) => esc(state.graph.names[v]);
  const rows = traceRows(state.q).map((row) => {
    const scan = row.scan.length ? row.scan.map((x) => (x.found ? `<b>${N(x.v)}</b>` : `<span>${N(x.v)}</span>`)).join(" ") : `<span>none</span>`;
    const queue = row.queue.length ? row.queue.map((v) => `${N(v)}<sub>${state.q.dist[v]}</sub>`).join(" ") : `<span>empty</span>`;
    return `<tr><td>${N(row.u)}<sub>${row.layer}</sub></td><td class="bfsl-scan">${scan}</td><td class="bfsl-q">${queue}</td></tr>`;
  });
  return `<table class="bfsl-table bfsl-trace"><thead><tr><th>Dequeue</th><th>Scans (new in bold)</th><th>Queue after</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

/** dist and parent of every vertex, as wrapping cells. */
export function arraysHtml(state: State): string {
  const g = state.graph;
  const r = state.q;
  const cells = g.names.map((name, v) => {
    const d = r.dist[v] < 0 ? "∞" : String(r.dist[v]);
    const p = r.parent[v] < 0 ? "–" : g.names[r.parent[v]];
    return `<span class="bfsl-cell"><b>${esc(name)}</b><span>${d}</span><span>${esc(p)}</span></span>`;
  });
  return `<span class="bfsl-cell bfsl-head"><b>v</b><span>dist</span><span>parent</span></span>${cells.join("")}`;
}

function staticFigure(state: State): string {
  const g = state.graph;
  const r = state.q;
  const c = counts(state);
  const keys = [
    `<span><i class="bfsl-key bfsl-key-tree"></i>tree edge (${c.tree})</span>`,
    `<span><i class="bfsl-key bfsl-key-adjacent"></i>adjacent layers (${c.adjacent})</span>`,
    c.same ? `<span><i class="bfsl-key bfsl-key-same"></i>same layer (${c.same})</span>` : "",
  ];
  if (state.view === "trace") {
    const lastSame = r.cls.lastIndexOf("same");
    const cyc = lastSame >= 0 ? oddCycle(g, r.parent, r.dist, lastSame) : null;
    if (cyc) keys.push(`<span><i class="bfsl-key bfsl-key-cycle"></i>odd cycle closed by ${esc(g.names[g.edges[lastSame][0]])}–${esc(g.names[g.edges[lastSame][1]])} (${cyc.vertices.length} vertices)</span>`);
    const caption = `Breadth-first search from ${esc(g.names[g.source])}, computed at build time with neighbours scanned in label order. Vertices sit in rows by layer. Each table row is one dequeued vertex (layer as subscript): the entries of its adjacency list in scan order, and the queue once the list is scanned.`;
    return `<figure class="bfsl bfsl-static" data-preset="${state.preset}" aria-label="Breadth-first search drawn by layers, with its trace">
<div class="bfsl-graph-wrap">${finishedSvg(state)}</div>
<p class="bfsl-legend" aria-hidden="true">${keys.join("")}</p>
<div class="bfsl-split">
<div class="bfsl-table-wrap">${traceTable(state)}</div>
<div class="bfsl-arrays">${arraysHtml(state)}</div>
</div>
<figcaption>${caption}</figcaption>
</figure>`;
  }
  const even = g.names.filter((_, v) => r.dist[v] % 2 === 0).map(esc);
  const odd = g.names.filter((_, v) => r.dist[v] % 2 === 1).map(esc);
  keys.push(`<span><i class="bfsl-sw bfsl-sw-even"></i>even layer</span><span><i class="bfsl-sw bfsl-sw-odd"></i>odd layer</span>`);
  const verdict = c.same
    ? `${c.same} edges lie within a layer, so layer parity is not a 2-colouring.`
    : `No edge lies within a layer, so every edge joins an even layer to an odd one, and {${even.join(", ")}} and {${odd.join(", ")}} is a bipartition.`;
  return `<figure class="bfsl bfsl-static" data-preset="${state.preset}" aria-label="Breadth-first search layers coloured by parity">
<div class="bfsl-graph-wrap">${finishedSvg(state)}</div>
<p class="bfsl-legend" aria-hidden="true">${keys.join("")}</p>
<figcaption>Breadth-first search from ${esc(g.names[g.source])}, computed at build time. ${verdict}</figcaption>
</figure>`;
}

// ---------------------------------------------------------------- direction chooser

/** The graph before level `focus` is expanded, with the checks that level makes in its chosen direction. */
export function levelSvg(state: State): string {
  const g = state.graph;
  const k = state.focus;
  const l = state.lv.levels[k];
  const dir = state.dirs[k];
  const dist = state.lv.dist;
  const mark = examined(l, dir);
  const edges = g.edges.map(([u, v], e) => {
    const m = mark.get(e);
    const known = dist[u] >= 0 && dist[v] >= 0 && Math.max(dist[u], dist[v]) <= k;
    const cls = ["bfsl-edge", m ? `bfsl-${m}` : known ? "bfsl-done" : "bfsl-unseen"].join(" ");
    const what = m === "hit" ? `checked at level ${k}, discovers a vertex` : m === "miss" ? `checked at level ${k} without effect` : "";
    return `<g class="${cls}"><title>${esc(`${g.names[u]} – ${g.names[v]}${what ? `: ${what}` : ""}`)}</title><path d="${edgePath(state, e)}"/></g>`;
  });
  const nodes = g.names.map((_, v) => {
    const d = dist[v];
    return nodeSvg(state, v, d < 0 || d > k ? "bfsl-unvisited" : d === k ? "bfsl-frontier" : "bfsl-visited");
  });
  const name = dir === "td" ? "top-down" : "bottom-up";
  const aria = `Graph with ${g.names.length} vertices drawn in BFS layers. Level ${k} expanded ${name}: ${dir === "td" ? l.td : l.bu} edge checks.`;
  return svg(state, aria, edges.join("") + nodes.join(""), k);
}

/** Largest single-level count, the full length of a bar. */
const scale = (state: State) => Math.max(1, ...state.lv.levels.flatMap((l) => [l.td, l.bu]));

function option(state: State, i: number, dir: Dir): string {
  const l = state.lv.levels[i];
  const n = dir === "td" ? l.td : l.bu;
  const w = ((100 * n) / scale(state)).toFixed(1);
  const name = dir === "td" ? "Top-down" : "Bottom-up";
  const rule = l.rule === dir ? `<small class="bfsl-rule" title="the switching rule's choice">rule</small>` : "";
  const label = `Level ${i} ${name.toLowerCase()}: ${n} checks${l.rule === dir ? ", the switching rule's choice" : ""}`;
  return `<button type="button" class="bfsl-opt bfsl-opt-${dir}" data-level="${i}" data-dir="${dir}" aria-pressed="${state.dirs[i] === dir}" aria-label="${label}" disabled><span class="bfsl-dir">${name}${rule}</span><span class="bfsl-track"><span class="bfsl-bar" style="width:${w}%"></span></span><b>${n}</b></button>`;
}

/** One row per level: its frontier, and the two directions as buttons whose bars are their edge checks. */
export function ledgerHtml(state: State): string {
  const N = (v: number) => state.graph.names[v];
  const rows = state.lv.levels.map((l, i) => {
    const front = l.frontier.length <= 4 ? l.frontier.map(N).join(" ") : `${l.frontier.length} vertices`;
    const cls = ["bfsl-row", i === state.focus ? "bfsl-row-focus" : ""].filter(Boolean).join(" ");
    return `<div class="${cls}" role="group" aria-label="Level ${i}" data-row="${i}"><span class="bfsl-lv"><b>L${i}</b><small>${esc(front)}</small></span>${option(state, i, "td")}${option(state, i, "bu")}</div>`;
  });
  return rows.join("");
}

export function totals(state: State): { chosen: number; td: number; bu: number; rule: number; cheapest: number } {
  const lv = state.lv;
  return {
    chosen: totalChecks(lv, state.dirs),
    td: totalChecks(lv, lv.levels.map(() => "td")),
    bu: totalChecks(lv, lv.levels.map(() => "bu")),
    rule: totalChecks(lv, lv.levels.map((l) => l.rule)),
    cheapest: totalChecks(lv, cheapestDirs(lv)),
  };
}

export function totalsHtml(state: State): string {
  const t = totals(state);
  const note = t.chosen === t.cheapest ? " (the fewest possible)" : t.chosen === t.rule ? " (as the switching rule)" : "";
  return `<span class="bfsl-yours">These choices <b>${t.chosen}</b>${note}</span><span>top-down throughout ${t.td}</span><span>bottom-up throughout ${t.bu}</span><span>switching rule ${t.rule}</span><span>cheaper direction per level ${t.cheapest}</span>`;
}

export function focusNote(state: State): string {
  const k = state.focus;
  const l = state.lv.levels[k];
  const N = (v: number) => state.graph.names[v];
  const found = l.next.length ? `${l.next.length} new vertices` : "no new vertex";
  if (state.dirs[k] === "td") {
    const wasted = l.tdChecks.filter((c) => !c.found).length;
    return esc(`Level ${k}, top-down: the ${l.nF} frontier ${l.nF === 1 ? "vertex scans its" : "vertices scan their"} whole lists, ${l.td} checks for ${found}; ${wasted} reach a vertex already visited.`);
  }
  const misses = l.buChecks.filter((c) => !c.hit).length;
  const who = l.buChecks.length === 1 ? `${N(l.buChecks[0].v)} scans its list` : `the ${l.buChecks.length} unvisited vertices scan their lists`;
  return esc(
    l.buChecks.length
      ? `Level ${k}, bottom-up: ${who} until a frontier neighbour turns up, ${l.bu} checks for ${found}; ${misses} ${misses === 1 ? "has" : "have"} no frontier neighbour and ${misses === 1 ? "scans" : "scan"} every entry.`
      : `Level ${k}, bottom-up: no vertex is unvisited, so the step makes no checks.`,
  );
}

function levelFigure(state: State): string {
  return `<figure class="bfsl bfsl-chooser" data-preset="${state.preset}" aria-label="Choose top-down or bottom-up for each level of a breadth-first search">
<div class="bfsl-graph-wrap" data-part="graph">${levelSvg(state)}</div>
<p class="bfsl-legend" aria-hidden="true"><span><i class="bfsl-sw bfsl-sw-visited"></i>visited</span><span><i class="bfsl-sw bfsl-sw-frontier"></i>frontier</span><span><i class="bfsl-sw bfsl-sw-unvisited"></i>unvisited</span><span><i class="bfsl-key bfsl-key-hit"></i>check that discovers</span><span><i class="bfsl-key bfsl-key-miss"></i>check without effect</span></p>
<p class="bfsl-note" data-part="note" aria-live="polite">${focusNote(state)}</p>
<div class="bfsl-ledger" data-part="ledger">${ledgerHtml(state)}</div>
<p class="bfsl-totals" data-part="totals">${totalsHtml(state)}</p>
<p class="bfsl-graphs"><button type="button" name="random" disabled>Random graph</button><button type="button" name="preset" disabled>Original graph</button></p>
<figcaption>Level-synchronous BFS computed in the browser, adjacency lists in label order. Each row is one level; its two buttons are the edge checks that level costs top-down and bottom-up, and pressing one expands the level that way and shows its checks on the graph. Both directions start from the same visited set, so the choices add up independently. <i>rule</i> marks the direction picked by the switching rule of Beamer et al. (α = 14, β = 24). Random graph draws a connected graph on 20 vertices.</figcaption>
</figure>`;
}

export function render(props: Props = {}): string {
  const state = initialState(props.preset);
  return state.view === "level" ? levelFigure(state) : staticFigure(state);
}
