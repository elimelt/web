// Markup for the breadth-first search layer stepper. The build renders the
// finished search, so the page shows the complete result before the script
// loads; the client redraws the same parts with these functions as the reader
// steps.

import { esc } from "../../shared/format";
import {
  layout,
  levelRun,
  LEFT,
  oddCycle,
  presetKey,
  PRESETS,
  qSnapshot,
  queueRun,
  ROW_H,
  TOP,
  totalChecks,
  VIEW_W,
  type Dir,
  type Graph,
  type LevelRun,
  type QueueRun,
} from "./model";

export interface Props {
  preset?: unknown;
}

export type Strategy = "td" | "bu" | "rule";

export interface State {
  preset: string;
  view: "queue" | "level";
  graph: Graph;
  xy: [number, number][];
  rows: number;
  height: number;
  q: QueueRun;
  lv: LevelRun;
  step: number;
  showCycle: boolean;
  strategy: Strategy;
  /** 0 for the preset graph, otherwise the seed of the random graph shown. */
  seed: number;
}

export function stateFor(preset: string, graph: Graph, seed = 0): State {
  const view = PRESETS[preset].view;
  const { xy, rows, height } = layout(graph);
  const q = queueRun(graph);
  const lv = levelRun(graph);
  const step = view === "queue" ? q.events.length : lv.levels.length;
  return { preset, view, graph, xy, rows, height, q, lv, step, showCycle: false, strategy: "rule", seed };
}

export function initialState(preset: unknown): State {
  const key = presetKey(preset);
  return stateFor(key, PRESETS[key].graph);
}

export function total(state: State): number {
  return state.view === "queue" ? state.q.events.length : state.lv.levels.length;
}

/** Radius of a vertex in viewBox units: larger for multi-character names. */
export const radius = (g: Graph) => (g.names.some((x) => x.length > 1) ? 21 : 16);
/** Font sizes in viewBox units on desktop and on a phone (style.scss). */
export const FONT = { name: [14, 21], long: [13, 17], band: [12, 18] };
const f1 = (x: number) => x.toFixed(1);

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
  const R = radius(state.graph);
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

function bands(state: State): string {
  const out: string[] = [];
  for (let i = 0; i < state.rows; i++) {
    const y = TOP + i * ROW_H;
    const unreachable = i > Math.max(...state.q.dist);
    out.push(`<rect class="bfsl-band${i % 2 ? " bfsl-odd" : ""}" x="4" y="${y - ROW_H / 2 + 3}" width="${VIEW_W - 8}" height="${ROW_H - 6}" rx="6"/>`);
    out.push(`<text class="bfsl-band-label" x="12" y="${y}">${unreachable ? "∞" : `L${i}`}</text>`);
  }
  return out.join("");
}

function nodeSvg(state: State, v: number, cls: string): string {
  const [x, y] = state.xy[v];
  const R = radius(state.graph);
  const long = R > 16 ? " bfsl-long" : "";
  return `<g class="bfsl-node ${cls}"><circle cx="${f1(x)}" cy="${y}" r="${R}"/><text class="bfsl-name${long}" x="${f1(x)}" y="${y}">${esc(state.graph.names[v])}</text></g>`;
}

function queueGraph(state: State): string {
  const g = state.graph;
  const s = qSnapshot(state.q, state.step);
  const cyc = state.showCycle && s.lastSame >= 0 ? oddCycle(g, s.parent, s.dist, s.lastSame) : null;
  const cycE = new Set(cyc?.edges ?? []);
  const cycV = new Set(cyc?.vertices ?? []);
  const cur = s.last && s.last.e >= 0 ? s.last.e : -1;
  const halos: string[] = [];
  const edges = g.edges.map((_, e) => {
    const d = edgePath(state, e);
    if (cycE.has(e)) halos.push(`<path class="bfsl-halo" d="${d}"/>`);
    const c = s.cls[e];
    const cls = ["bfsl-edge", c ? `bfsl-${c}` : "bfsl-unseen", e === cur ? "bfsl-current" : ""].filter(Boolean).join(" ");
    const [u, v] = g.edges[e];
    const what = c === "tree" ? "tree edge" : c === "same" ? "non-tree edge within a layer" : c === "adjacent" ? "non-tree edge between adjacent layers" : "not yet examined";
    return `<g class="${cls}"><title>${esc(`${g.names[u]} – ${g.names[v]}: ${what}`)}</title><path d="${d}"/></g>`;
  });
  const nodes = g.names.map((_, v) =>
    nodeSvg(state, v, [`bfsl-${s.color[v]}`, v === s.current ? "bfsl-top" : "", cycV.has(v) ? "bfsl-on-cycle" : ""].filter(Boolean).join(" ")),
  );
  const aria = `Undirected graph with ${g.names.length} vertices and ${g.edges.length} edges drawn in BFS layers from ${g.names[g.source]}, after ${s.step} of ${state.q.events.length} steps.`;
  return `<svg class="bfsl-graph" viewBox="0 0 ${VIEW_W} ${state.height}" role="img" aria-label="${esc(aria)}">${bands(state)}${halos.join("")}${edges.join("")}${nodes.join("")}</svg>`;
}

export function dirsFor(state: State): Dir[] {
  const lv = state.lv.levels;
  return lv.map((l) => (state.strategy === "rule" ? l.rule : state.strategy));
}

function levelGraph(state: State): string {
  const g = state.graph;
  const k = state.step; // levels expanded
  const lv = state.lv.levels;
  const dirs = dirsFor(state);
  const dist = state.lv.dist;
  const last = k > 0 ? lv[k - 1] : null;
  const dir = k > 0 ? dirs[k - 1] : null;
  // which edges the last expanded level examined, and with what result
  const mark = new Map<number, "hit" | "miss">();
  if (last && dir === "td") for (const c of last.tdChecks) mark.set(c.e, c.found || mark.get(c.e) === "hit" ? "hit" : "miss");
  if (last && dir === "bu") for (const c of last.buChecks) c.scanned.forEach(([e], i) => mark.set(e, c.hit && i === c.scanned.length - 1 ? "hit" : mark.get(e) === "hit" ? "hit" : "miss"));
  const edges = g.edges.map(([u, v], e) => {
    const d = edgePath(state, e);
    const known = dist[u] >= 0 && dist[v] >= 0 && Math.max(dist[u], dist[v]) <= k; // both ends visited
    const m = mark.get(e);
    const cls = ["bfsl-edge", m ? `bfsl-${m}` : known ? "bfsl-done" : "bfsl-unseen"].join(" ");
    const what = m === "hit" ? "checked in the last step, found a frontier vertex or discovered a vertex" : m === "miss" ? "checked in the last step without effect" : "";
    return `<g class="${cls}"><title>${esc(`${g.names[u]} – ${g.names[v]}${what ? `: ${what}` : ""}`)}</title><path d="${d}"/></g>`;
  });
  const nodes = g.names.map((_, v) => {
    const d = dist[v];
    const color = d < 0 || d > k ? "white" : d === k ? "grey" : "black";
    return nodeSvg(state, v, `bfsl-${color}`);
  });
  const aria = `Undirected graph with ${g.names.length} vertices drawn in BFS layers, after ${k} of ${lv.length} levels.`;
  return `<svg class="bfsl-graph" viewBox="0 0 ${VIEW_W} ${state.height}" role="img" aria-label="${esc(aria)}">${bands(state)}${edges.join("")}${nodes.join("")}</svg>`;
}

export function graphSvg(state: State): string {
  return state.view === "queue" ? queueGraph(state) : levelGraph(state);
}

export function queueHtml(state: State): string {
  if (state.view === "level") {
    const k = state.step;
    const lv = state.lv.levels;
    const front = k < lv.length ? lv[k].frontier : [];
    const chips = front.length
      ? front.map((v) => `<span class="bfsl-chip">${esc(state.graph.names[v])}</span>`).join("")
      : `<span class="bfsl-empty">empty</span>`;
    return `<span class="bfsl-k">Frontier, layer ${Math.min(k, lv.length)}</span><span class="bfsl-chips">${chips}</span>`;
  }
  const s = qSnapshot(state.q, state.step);
  const chips = s.queue.length
    ? s.queue.map((v) => `<span class="bfsl-chip">${esc(state.graph.names[v])}<small>${s.dist[v]}</small></span>`).join("")
    : `<span class="bfsl-empty">empty</span>`;
  return `<span class="bfsl-k">Queue <span class="bfsl-dim">(front at left, layer as subscript)</span></span><span class="bfsl-chips">${chips}</span>`;
}

/** dist and parent of every vertex, as wrapping cells. */
export function arraysHtml(state: State): string {
  const g = state.graph;
  const s = qSnapshot(state.q, state.step);
  const cells = g.names.map((name, v) => {
    const d = s.dist[v] < 0 ? "∞" : String(s.dist[v]);
    const p = s.parent[v] < 0 ? "–" : g.names[s.parent[v]];
    const fresh = s.last?.cls === "tree" && s.last.v === v ? " bfsl-fresh" : "";
    return `<span class="bfsl-cell${fresh}"><b>${esc(name)}</b><span>${d}</span><span>${esc(p)}</span></span>`;
  });
  return `<span class="bfsl-cell bfsl-head"><b>v</b><span>dist</span><span>parent</span></span>${cells.join("")}`;
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function counts(state: State): { tree: number; same: number; adjacent: number } {
  const s = qSnapshot(state.q, state.step);
  const out = { tree: 0, same: 0, adjacent: 0 };
  for (const c of s.cls) if (c) out[c]++;
  return out;
}

export function tally(state: State): string {
  if (state.view === "level") {
    const dirs = dirsFor(state);
    const done = state.lv.levels.slice(0, state.step);
    const sofar = done.reduce((a, l, i) => a + (dirs[i] === "bu" ? l.bu : l.td), 0);
    const td = done.reduce((a, l) => a + l.td, 0);
    return `<span>edge checks so far <b>${sofar}</b></span><span>top-down throughout <b>${td}</b></span>`;
  }
  const c = counts(state);
  return `<span><i class="bfsl-key bfsl-key-tree"></i>tree <b>${c.tree}</b></span><span><i class="bfsl-key bfsl-key-adjacent"></i>adjacent layers <b>${c.adjacent}</b></span><span><i class="bfsl-key bfsl-key-same"></i>same layer <b>${c.same}</b></span>`;
}

export function narration(state: State): string {
  return state.view === "queue" ? queueNarration(state) : levelNarration(state);
}

function queueNarration(state: State): string {
  const r = state.q;
  const g = state.graph;
  const N = (v: number) => g.names[v];
  const s = qSnapshot(r, state.step);
  if (s.step === r.events.length) {
    const c = counts(state);
    const maxD = Math.max(...r.dist);
    let text = `The queue is empty. ${c.tree} tree edges reach all ${g.names.length} vertices in layers 0 to ${maxD}; dist[v] is the length of a shortest path from ${N(g.source)}. ${c.adjacent} non-tree edges join adjacent layers and ${c.same} join vertices of the same layer; none skips a layer.`;
    if (c.same) {
      const cyc = oddCycle(g, r.parent, r.dist, s.lastSame);
      text += ` A same-layer edge closes an odd cycle (Show odd cycle: ${cyc.vertices.length} vertices), so the graph is not bipartite.`;
    } else {
      const even = g.names.filter((_, v) => r.dist[v] % 2 === 0);
      const odd = g.names.filter((_, v) => r.dist[v] % 2 === 1);
      text += ` With no same-layer edge, every edge joins an even layer to an odd one, so {${even.join(", ")}} and {${odd.join(", ")}} is a bipartition.`;
    }
    return esc(text);
  }
  const ev = s.last;
  if (!ev) return esc(`Only ${N(g.source)} is discovered: dist[${N(g.source)}] = 0, and it is the whole queue.`);
  const head = ev.dequeue ? `Dequeue ${N(ev.u)} (layer ${s.dist[ev.u]}) and scan its list. ` : "";
  if (ev.e < 0) return esc(`${head}It has no neighbours.`);
  const du = s.dist[ev.u];
  const dv = s.dist[ev.v];
  const edge = `${N(ev.u)} – ${N(ev.v)}`;
  let text: string;
  if (ev.cls === "tree") text = `${edge}: ${N(ev.v)} is undiscovered, so it is discovered at dist ${dv} with parent ${N(ev.u)} and appended to the queue.`;
  else if (ev.cls === "same") text = `${edge}: ${N(ev.v)} is already discovered in the same layer ${dv}. This non-tree edge closes an odd cycle through the lowest common ancestor of ${N(ev.u)} and ${N(ev.v)}.`;
  else if (ev.cls === "adjacent") text = `${edge}: ${N(ev.v)} is already discovered in layer ${dv}, adjacent to layer ${du}. A non-tree edge.`;
  else text = `${edge}: ${N(ev.v)} is already discovered (layer ${dv}); the edge was classified from ${N(ev.v)}'s side.`;
  return esc(head + text);
}

function levelNarration(state: State): string {
  const lv = state.lv.levels;
  const k = state.step;
  const g = state.graph;
  const N = (v: number) => g.names[v];
  const dirs = dirsFor(state);
  if (k === 0) return esc(`Layer 0 is {${N(g.source)}}. Each step expands one whole layer, top-down or bottom-up; the table gives the edge checks of both directions for every level.`);
  const l = lv[k - 1];
  const dir = dirs[k - 1];
  const found = l.next.map(N);
  const newText = found.length ? `discovers ${list(found)} (layer ${k})` : "discovers nothing, so the search ends";
  if (!found.length && dir === "bu" && !l.buChecks.length) return esc(`Bottom-up step from layer ${k - 1}: no vertex is unvisited, so the step makes no checks and the search ends. A top-down step would make ${l.td} checks to find the same.`);
  if (!found.length && dir === "td") return esc(`Top-down step from layer ${k - 1}: all ${l.td} checks reach discovered vertices, so the search ends.`);
  if (dir === "td") {
    const wasted = l.tdChecks.filter((c) => !c.found).length;
    const waste = wasted ? `${wasted} of which reach an already discovered vertex` : "none of which reach a discovered vertex";
    return esc(`Top-down step from layer ${k - 1}: every frontier vertex scans its whole list, ${l.td} checks, ${waste}. It ${newText}.`);
  }
  const misses = l.buChecks.filter((c) => !c.hit).length;
  const miss = misses ? `; ${misses} of them have no frontier neighbour and scan their whole list` : "";
  return esc(`Bottom-up step from layer ${k - 1}: each of the ${l.buChecks.length} unvisited vertices scans its list until it meets a frontier neighbour, ${l.bu} checks in all${miss}. It ${newText}.`);
}

export function levelTable(state: State): string {
  if (state.view !== "level") return "";
  const lv = state.lv.levels;
  const dirs = dirsFor(state);
  const rows = lv.map((l, i) => {
    const done = i < state.step ? " bfsl-done-row" : "";
    const td = `<td class="${dirs[i] === "td" ? "bfsl-pick" : ""}">${l.td}</td>`;
    const bu = `<td class="${dirs[i] === "bu" ? "bfsl-pick" : ""}">${l.bu}</td>`;
    return `<tr class="${done.trim()}"><td>${i}${l.rule === "bu" ? "<sup>bu</sup>" : ""}</td><td>${l.nF}</td>${td}${bu}</tr>`;
  });
  const sum = (d: Dir[]) => totalChecks(state.lv, d);
  const tot = `<tr class="bfsl-total"><td>total</td><td>${state.graph.names.length}</td><td>${sum(lv.map(() => "td"))}</td><td>${sum(lv.map(() => "bu"))}</td></tr>`;
  return `<table class="bfsl-table"><thead><tr><th>Level</th><th>Frontier</th><th>Top-down</th><th>Bottom-up</th></tr></thead><tbody>${rows.join("")}${tot}</tbody></table>`;
}

export function stepLabel(state: State): string {
  return `${state.step} / ${total(state)}`;
}

export function render(props: Props = {}): string {
  const state = initialState(props.preset);
  const level = state.view === "level";
  const views = level
    ? `<span class="bfsl-views" role="group" aria-label="Direction of each step">
<button type="button" name="td" aria-pressed="false" disabled>Top-down</button>
<button type="button" name="bu" aria-pressed="false" disabled>Bottom-up</button>
<button type="button" name="rule" aria-pressed="true" disabled>Beamer rule</button>
</span>`
    : `<span class="bfsl-views">
<button type="button" name="cycle" aria-pressed="false" disabled>Show odd cycle</button>
<button type="button" name="random" disabled>Random graph</button>
<button type="button" name="preset" disabled>Original</button>
</span>`;
  const legend = level
    ? `<span><i class="bfsl-sw bfsl-sw-white"></i>unvisited</span><span><i class="bfsl-sw bfsl-sw-grey"></i>frontier</span><span><i class="bfsl-sw bfsl-sw-black"></i>visited</span><span><i class="bfsl-key bfsl-key-hit"></i>check that discovers</span><span><i class="bfsl-key bfsl-key-miss"></i>check without effect</span>`
    : `<span><i class="bfsl-sw bfsl-sw-white"></i>undiscovered</span><span><i class="bfsl-sw bfsl-sw-grey"></i>in the queue</span><span><i class="bfsl-sw bfsl-sw-black"></i>explored</span><span><i class="bfsl-key bfsl-key-unseen"></i>not yet examined</span>`;
  const caption = level
    ? `Level-synchronous BFS computed in the browser, adjacency lists in label order. Each step expands one layer in the chosen direction and highlights the edge checks it makes. The table counts checks per level for both directions; the highlighted cell is the direction used, and <sup>bu</sup> marks the levels where the rule of Beamer et al. (α = 14, β = 24) chooses bottom-up.`
    : `Breadth-first search computed in the browser from ${esc(state.graph.names[state.graph.source])}, neighbours scanned in label order. Vertices sit in rows by their final layer; each step examines one adjacency-list entry. Show odd cycle highlights the cycle closed by the most recent same-layer edge. Random graph draws a new connected graph on ${state.graph.names.length} vertices.`;
  return `<figure class="bfsl" data-preset="${state.preset}" aria-label="${level ? "Top-down and bottom-up breadth-first search by levels" : "Breadth-first search stepper with layers, queue and dist and parent arrays"}">
<div class="bfsl-graph-wrap" data-part="graph">${graphSvg(state)}</div>
<div class="bfsl-queue" data-part="queue">${queueHtml(state)}</div>
<div class="bfsl-steps">
<button type="button" name="first" aria-label="Back to the start" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous step" disabled>◀</button>
<button type="button" name="next" aria-label="Next step" disabled>▶</button>
<button type="button" name="last" aria-label="Finish the search" disabled>⏭</button>
<output name="step">${stepLabel(state)}</output>
${views}
</div>
<p class="bfsl-narration" data-part="narration" aria-live="polite">${narration(state)}</p>
<p class="bfsl-tally" data-part="tally">${tally(state)}</p>
${level ? `<div class="bfsl-table-wrap" data-part="table">${levelTable(state)}</div>` : `<div class="bfsl-arrays" data-part="arrays">${arraysHtml(state)}</div>`}
<p class="bfsl-legend" aria-hidden="true">${legend}</p>
<figcaption>${caption}</figcaption>
</figure>`;
}
