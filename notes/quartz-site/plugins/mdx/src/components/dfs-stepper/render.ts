// Markup for the depth-first search stepper. The build renders the finished
// search (every vertex black, every edge classified), so the page shows the
// complete result before the script loads; the client redraws the same parts
// with these functions as the reader steps through the events.

import { esc } from "../../shared/format";
import { cycleOf, depths, presetKey, PRESETS, run, snapshot, VIEW_H, VIEW_W, type Cls, type Graph, type Run, type Snapshot } from "./model";

export interface Props {
  preset?: unknown;
}

export interface State {
  run: Run;
  step: number;
  showCycle: boolean;
  /** 0 for the preset graph, otherwise the seed of the random graph shown. */
  seed: number;
}

export function initialState(preset: unknown): State {
  const r = run(PRESETS[presetKey(preset)]);
  return { run: r, step: r.events.length, showCycle: false, seed: 0 };
}

const R = 18;
const f1 = (x: number) => x.toFixed(1);

export function edgeName(g: Graph, e: number, from?: number): string {
  let [u, v] = g.edges[e];
  if (!g.directed && from === v) [u, v] = [v, u];
  return `${g.names[u]} ${g.directed ? "→" : "–"} ${g.names[v]}`;
}

/** Whether segment a-b passes within `clear` of a vertex other than its ends. */
function obstructed(g: Graph, a: number, b: number, clear: number): boolean {
  const [ax, ay] = g.xy[a];
  const [bx, by] = g.xy[b];
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  return g.xy.some(([ox, oy], i) => {
    if (i === a || i === b) return false;
    const t = ((ox - ax) * dx + (oy - ay) * dy) / l2;
    if (t <= 0 || t >= 1) return false;
    return Math.hypot(ax + t * dx - ox, ay + t * dy - oy) < clear;
  });
}

/** How far an edge bends to the left of its direction (0 for a straight edge). */
function bendOf(g: Graph, e: number): number {
  const [u, v] = g.edges[e];
  const opposite = g.directed && g.edges.some(([x, y]) => x === v && y === u);
  if (obstructed(g, u, v, R + 10)) return opposite ? 52 : 40;
  return opposite ? 16 : 0;
}

/** The quadratic control point of edge e (its midpoint when straight). */
function control(g: Graph, e: number): [number, number] {
  const [u, v] = g.edges[e];
  const [ax, ay] = g.xy[u];
  const [bx, by] = g.xy[v];
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const bend = bendOf(g, e);
  return [(ax + bx) / 2 + ((by - ay) / len) * bend, (ay + by) / 2 - ((bx - ax) / len) * bend];
}

/** Font sizes of the d/f labels in viewBox units on desktop and on a phone (style.scss). */
export const TIMES_SIZE = { desktop: 13, phone: 20 };
const glyph = (text: string, size: number) => text.length * 0.6 * size;

export interface Spot {
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  /** Where the label's box lies relative to y: below it, above it, or centred on it. */
  v: "below" | "above" | "centre";
}

/** The label's box at a font size, as [x1, y1, x2, y2]. */
export function spotBox(s: Spot, text: string, size: number): [number, number, number, number] {
  const w = glyph(text, size);
  const x1 = s.anchor === "start" ? s.x : s.anchor === "end" ? s.x - w : s.x - w / 2;
  const y1 = s.v === "below" ? s.y : s.v === "above" ? s.y - size : s.y - size / 2;
  return [x1, y1, x1 + w, y1 + size];
}

const CANDIDATES: [number, (x: number, y: number) => Spot][] = [
  [Math.PI / 2, (x, y) => ({ x, y: y + R + 3, anchor: "middle", v: "below" })],
  [-Math.PI / 2, (x, y) => ({ x, y: y - R - 3, anchor: "middle", v: "above" })],
  [0, (x, y) => ({ x: x + R + 5, y, anchor: "start", v: "centre" })],
  [Math.PI, (x, y) => ({ x: x - R - 5, y, anchor: "end", v: "centre" })],
  [Math.PI / 4, (x, y) => ({ x: x + R * 0.6, y: y + R * 0.7 + 2, anchor: "start", v: "below" })],
  [(3 * Math.PI) / 4, (x, y) => ({ x: x - R * 0.6, y: y + R * 0.7 + 2, anchor: "end", v: "below" })],
  [-Math.PI / 4, (x, y) => ({ x: x + R * 0.6, y: y - R * 0.7 - 2, anchor: "start", v: "above" })],
  [(-3 * Math.PI) / 4, (x, y) => ({ x: x - R * 0.6, y: y - R * 0.7 - 2, anchor: "end", v: "above" })],
];

const angleGap = (a: number, b: number) => {
  const d = Math.abs(a - b) % (2 * Math.PI);
  return d > Math.PI ? 2 * Math.PI - d : d;
};

/**
 * Where each vertex's d/f label goes: of eight spots around the vertex, the one
 * farthest in angle from the vertex's own edges, among those that stay inside
 * the viewBox and clear of other vertices and of labels already placed, at the
 * phone font size (the larger). The widest possible label, "16/16", is used,
 * so a label never moves while the reader steps.
 */
export function labelSpots(g: Graph): Spot[] {
  const size = TIMES_SIZE.phone;
  const n = g.names.length;
  const text = `${2 * n}/${2 * n}`;
  const dirs: number[][] = g.names.map(() => []);
  g.edges.forEach(([u, v], e) => {
    if (u === v) {
      dirs[u].push(-Math.PI / 2);
      return;
    }
    const [cx, cy] = control(g, e);
    for (const w of [u, v]) {
      const [x, y] = g.xy[w];
      const [tx, ty] = bendOf(g, e) ? [cx, cy] : g.xy[w === u ? v : u];
      dirs[w].push(Math.atan2(ty - y, tx - x));
    }
  });
  const placed: [number, number, number, number][] = [];
  const hit = (b: [number, number, number, number], c: [number, number, number, number]) => b[0] < c[2] + 2 && c[0] < b[2] + 2 && b[1] < c[3] + 2 && c[1] < b[3] + 2;
  return g.names.map((_, v) => {
    const [x, y] = g.xy[v];
    let best: Spot | null = null;
    let bestScore = -Infinity;
    CANDIDATES.forEach(([angle, make], rank) => {
      const spot = make(x, y);
      const box = spotBox(spot, text, size);
      if (box[0] < 0 || box[1] < 0 || box[2] > VIEW_W || box[3] > VIEW_H) return;
      if (g.xy.some(([ox, oy], i) => i !== v && hit(box, [ox - R, oy - R, ox + R, oy + R]))) return;
      if (placed.some((p) => hit(box, p))) return;
      const gap = dirs[v].length ? Math.min(...dirs[v].map((d) => angleGap(d, angle))) : Math.PI;
      const score = Math.min(gap, Math.PI / 2) - rank * 0.02;
      if (score > bestScore) {
        bestScore = score;
        best = spot;
      }
    });
    const spot = best ?? CANDIDATES[0][1](x, y);
    placed.push(spotBox(spot, text, size));
    return spot;
  });
}

function edgePath(g: Graph, e: number): { d: string; head: string } {
  const [u, v] = g.edges[e];
  const [ax, ay] = g.xy[u];
  const [bx, by] = g.xy[v];
  if (u === v) {
    // a self loop: a small circle above the vertex
    const d = `M${ax - 8},${ay - R + 2} C${ax - 30},${ay - R - 34} ${ax + 30},${ay - R - 34} ${ax + 8},${ay - R + 2}`;
    return { d, head: `${ax + 8},${ay - R + 2} ${ax + 13},${ay - R - 8} ${ax + 3},${ay - R - 6}` };
  }
  const [cx, cy] = control(g, e);
  const sl = Math.hypot(cx - ax, cy - ay) || 1;
  const sx = ax + ((cx - ax) / sl) * (R + 1);
  const sy = ay + ((cy - ay) / sl) * (R + 1);
  const el = Math.hypot(bx - cx, by - cy) || 1;
  const tx = (bx - cx) / el;
  const ty = (by - cy) / el;
  const ex = bx - tx * (R + 2);
  const ey = by - ty * (R + 2);
  if (!g.directed) {
    const sx2 = ax + ((cx - ax) / sl) * R;
    const sy2 = ay + ((cy - ay) / sl) * R;
    const ex2 = bx - tx * R;
    const ey2 = by - ty * R;
    return { d: `M${f1(sx2)},${f1(sy2)} Q${f1(cx)},${f1(cy)} ${f1(ex2)},${f1(ey2)}`, head: "" };
  }
  const hx = ex - tx * 8;
  const hy = ey - ty * 8;
  const w = 4.2;
  return {
    d: `M${f1(sx)},${f1(sy)} Q${f1(cx)},${f1(cy)} ${f1(hx)},${f1(hy)}`,
    head: `${f1(ex)},${f1(ey)} ${f1(hx - ty * w)},${f1(hy + tx * w)} ${f1(hx + ty * w)},${f1(hy - tx * w)}`,
  };
}

function cycle(state: State, s: Snapshot): { vertices: Set<number>; edges: Set<number> } | null {
  if (!state.showCycle || s.lastBack < 0) return null;
  const c = cycleOf(state.run, s, s.lastBack);
  return { vertices: new Set(c.vertices), edges: new Set(c.edges) };
}

export function graphSvg(state: State): string {
  const r = state.run;
  const g = r.graph;
  const s = snapshot(r, state.step);
  const cyc = cycle(state, s);
  const current = s.last?.kind === "edge" ? s.last.e : -1;
  const halos: string[] = [];
  const edges: string[] = [];
  g.edges.forEach((_, e) => {
    const { d, head } = edgePath(g, e);
    const c = s.cls[e];
    const cls = ["dfs-edge", c ? `dfs-${c}` : "dfs-unseen", e === current ? "dfs-current" : ""].filter(Boolean).join(" ");
    if (cyc?.edges.has(e)) halos.push(`<path class="dfs-halo" d="${d}"/>`);
    const label = `${edgeName(g, e)}: ${c ?? "not yet examined"}`;
    edges.push(`<g class="${cls}"><title>${esc(label)}</title><path d="${d}"/>${head ? `<polygon points="${head}"/>` : ""}</g>`);
  });
  const spots = labelSpots(g);
  const nodes = g.names.map((name, v) => {
    const [x, y] = g.xy[v];
    const spot = spots[v];
    const color = s.color[v];
    const times = s.d[v] ? `${s.d[v]}/${s.f[v] || "·"}` : "";
    const cls = ["dfs-node", `dfs-${color}`, cyc?.vertices.has(v) ? "dfs-on-cycle" : "", s.stack[s.stack.length - 1] === v ? "dfs-top" : ""].filter(Boolean).join(" ");
    return `<g class="${cls}"><circle cx="${x}" cy="${y}" r="${R}"/><text class="dfs-name" text-anchor="middle" x="${x}" y="${y}">${esc(name)}</text>${times ? `<text class="dfs-times dfs-${spot.v}" text-anchor="${spot.anchor}" x="${f1(spot.x)}" y="${f1(spot.y)}">${times}</text>` : ""}</g>`;
  });
  const aria = `${g.directed ? "Directed" : "Undirected"} graph with ${g.names.length} vertices and ${g.edges.length} edges, after ${s.step} of ${r.events.length} search steps.`;
  return `<svg class="dfs-graph" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="img" aria-label="${esc(aria)}">${halos.join("")}${edges.join("")}${nodes.join("")}</svg>`;
}

export const TL_W = 560;
const TL_PAD = 14;
const ROW = 26;
const BAR = 20;
const AXIS = 26;

/** The discovery-finish intervals as bars, one row per depth in the DFS forest. */
export function timelineSvg(state: State): string {
  const r = state.run;
  const g = r.graph;
  const s = snapshot(r, state.step);
  const n = g.names.length;
  const span = 2 * n;
  const unit = (TL_W - 2 * TL_PAD) / span;
  const x = (t: number) => TL_PAD + (t - 0.5) * unit;
  // rows from the final forest, so bars do not jump between rows while stepping
  const depth = depths(r.parent);
  const rows = Math.max(1, ...depth.map((d) => d + 1));
  const h = rows * ROW + AXIS + 4;
  const out: string[] = [];
  for (let t = 1; t <= span; t++) {
    out.push(`<line class="dfs-grid" x1="${f1(x(t))}" y1="2" x2="${f1(x(t))}" y2="${rows * ROW + 4}"/>`);
    out.push(`<text class="dfs-tick" text-anchor="middle" x="${f1(x(t))}" y="${rows * ROW + 22}">${t}</text>`);
  }
  if (s.time > 0) out.push(`<line class="dfs-now" x1="${f1(x(s.time))}" y1="0" x2="${f1(x(s.time))}" y2="${rows * ROW + 6}"/>`);
  g.names.forEach((name, v) => {
    if (!s.d[v]) return;
    const open = !s.f[v];
    const x0 = x(s.d[v]) - unit * 0.42;
    const x1 = open ? Math.max(x(s.time) + unit * 0.42, x0 + unit * 0.84) : x(s.f[v]) + unit * 0.42;
    const y = depth[v] * ROW + 4 + (ROW - BAR) / 2;
    out.push(
      `<g class="dfs-bar ${open ? "dfs-open" : "dfs-closed"}"><rect x="${f1(x0)}" y="${y}" width="${f1(x1 - x0)}" height="${BAR}" rx="4"/><text class="dfs-bar-name" x="${f1(x0 + 6)}" y="${y + BAR / 2}">${esc(name)}</text></g>`,
    );
  });
  const aria = `Discovery-to-finish intervals by depth; time ${s.time} of ${span}.`;
  return `<svg class="dfs-timeline" viewBox="0 0 ${TL_W} ${h}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

/** The parenthesis string: "(a" at each discovery and "a)" at each finish, in time order. */
export function parens(state: State): string {
  const r = state.run;
  const s = snapshot(r, state.step);
  const marks: [number, string][] = [];
  r.graph.names.forEach((name, v) => {
    if (s.d[v]) marks.push([s.d[v], `(${name}`]);
    if (s.f[v]) marks.push([s.f[v], `${name})`]);
  });
  marks.sort((a, b) => a[0] - b[0]);
  return marks.length ? marks.map((m) => esc(m[1])).join(" ") : "&nbsp;";
}

export function stackHtml(state: State): string {
  const r = state.run;
  const s = snapshot(r, state.step);
  const chips = s.stack.length
    ? s.stack.map((v) => `<span class="dfs-chip">${esc(r.graph.names[v])}</span>`).join("")
    : `<span class="dfs-empty">empty</span>`;
  return `<span class="dfs-k">Stack <span class="dfs-dim">(top at right)</span></span><span class="dfs-chips">${chips}</span>`;
}

const CLASSES: Cls[] = ["tree", "back", "forward", "cross"];

export function counts(s: Snapshot): Record<Cls, number> {
  const out = { tree: 0, back: 0, forward: 0, cross: 0 };
  for (const c of s.cls) if (c) out[c]++;
  return out;
}

export function tally(state: State): string {
  const r = state.run;
  const s = snapshot(r, state.step);
  const c = counts(s);
  const shown = r.graph.directed ? CLASSES : (["tree", "back"] as Cls[]);
  return shown.map((k) => `<span><i class="dfs-sw dfs-sw-${k}"></i>${k} <b>${c[k]}</b></span>`).join("");
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function narration(state: State): string {
  const r = state.run;
  const g = r.graph;
  const s = snapshot(r, state.step);
  const N = (v: number) => g.names[v];
  if (s.step === r.events.length) {
    const c = counts(s);
    const roots = g.names.filter((_, v) => r.parent[v] < 0);
    const parts = (g.directed ? CLASSES : (["tree", "back"] as Cls[])).map((k) => `${c[k]} ${k}`);
    let text = `The search is complete: ${list(parts)} edges in ${roots.length} DFS tree${roots.length === 1 ? "" : "s"} (rooted at ${list(roots)}). Every pair of intervals below is nested or disjoint.`;
    if (c.back) {
      const backs = g.edges.map((_, e) => e).filter((e) => r.cls[e] === "back");
      text += ` The back edge${backs.length > 1 ? "s" : ""} ${list(backs.map((e) => edgeName(g, e)))} ${backs.length > 1 ? "each close" : "closes"} a cycle.`;
    } else if (g.directed) {
      const order = g.names.map((_, v) => v).sort((a, b) => r.f[b] - r.f[a]);
      text += ` No back edge appeared, so the graph is acyclic, and decreasing finishing time, ${order.map(N).join(", ")}, is a topological order.`;
    } else {
      text += " No back edge appeared, so the graph is a forest.";
    }
    return esc(text);
  }
  const ev = s.last;
  if (!ev) return esc(`All vertices are white. The outer loop will start the first DFS tree at ${N(0)}.`);
  if (ev.kind === "root") {
    const first = ev.t === 1;
    return esc(
      first
        ? `${N(ev.u)} is white, so the outer loop starts a DFS tree at ${N(ev.u)}: d[${N(ev.u)}] = ${ev.t}, and ${N(ev.u)} turns grey and is pushed.`
        : `Every vertex reachable from the previous root is black. ${N(ev.u)} is the next white vertex, so a new DFS tree starts there: d[${N(ev.u)}] = ${ev.t}.`,
    );
  }
  if (ev.kind === "finish") {
    return esc(`Every edge out of ${N(ev.u)} has been examined, so ${N(ev.u)} finishes: f[${N(ev.u)}] = ${ev.t}. It turns black and is popped, closing the interval [${s.d[ev.u]}, ${ev.t}].`);
  }
  const name = edgeName(g, ev.e, ev.u);
  const { u, v } = ev;
  switch (ev.cls) {
    case "tree":
      return esc(`Examine ${name}: ${N(v)} is white, so this is a tree edge. ${N(v)} is discovered at d[${N(v)}] = ${ev.t}, turns grey and is pushed.`);
    case "back": {
      const c = cycleOf(r, s, ev.e);
      const loop = c.vertices.length === 1;
      const path = [...c.vertices, c.vertices[0]].map(N).join(g.directed ? " → " : " – ");
      return esc(
        loop
          ? `Examine ${name}: a self loop is a back edge, and a cycle of length 1.`
          : `Examine ${name}: ${N(v)} is grey, still on the stack below ${N(u)}, so ${N(v)} is an ancestor of ${N(u)} and this is a back edge. With the tree path from ${N(v)} to ${N(u)} it closes the cycle ${path}.`,
      );
    }
    case "forward":
      return esc(`Examine ${name}: ${N(v)} is black and was discovered after ${N(u)} (d = ${s.d[v]} > ${s.d[u]}), so ${N(v)} is a descendant of ${N(u)} reached by another path. This is a forward edge.`);
    case "cross":
      return esc(`Examine ${name}: ${N(v)} is black and was discovered before ${N(u)} (d = ${s.d[v]} < ${s.d[u]}), so its interval closed before ${N(u)}'s opened. ${N(v)} is neither an ancestor nor a descendant of ${N(u)}: a cross edge.`);
  }
}

export function stepLabel(state: State): string {
  return `${state.step} / ${state.run.events.length}`;
}

export function render(props: Props = {}): string {
  const preset = presetKey(props.preset);
  const state = initialState(preset);
  const directed = state.run.graph.directed;
  const legend = directed
    ? `<span><i class="dfs-key dfs-key-tree"></i>tree</span><span><i class="dfs-key dfs-key-back"></i>back</span><span><i class="dfs-key dfs-key-forward"></i>forward</span><span><i class="dfs-key dfs-key-cross"></i>cross</span><span><i class="dfs-key dfs-key-unseen"></i>not yet examined</span>`
    : `<span><i class="dfs-key dfs-key-tree"></i>tree</span><span><i class="dfs-key dfs-key-back"></i>back</span><span><i class="dfs-key dfs-key-unseen"></i>not yet examined</span>`;
  return `<figure class="dfs" data-preset="${preset}" aria-label="Depth-first search stepper on ${directed ? "a directed" : "an undirected"} graph">
<div class="dfs-graph-wrap" data-part="graph">${graphSvg(state)}</div>
<div class="dfs-stack" data-part="stack">${stackHtml(state)}</div>
<div class="dfs-steps">
<button type="button" name="first" aria-label="Back to the start" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous step" disabled>◀</button>
<button type="button" name="next" aria-label="Next step" disabled>▶</button>
<button type="button" name="last" aria-label="Finish the search" disabled>⏭</button>
<output name="step">${stepLabel(state)}</output>
<span class="dfs-views">
<button type="button" name="cycle" aria-pressed="false" disabled>Show cycle</button>
<button type="button" name="random" disabled>Random graph</button>
<button type="button" name="preset" disabled>Original</button>
</span>
</div>
<p class="dfs-narration" data-part="narration" aria-live="polite">${narration(state)}</p>
<p class="dfs-tally" data-part="tally">${tally(state)}</p>
<div class="dfs-tl-wrap" data-part="timeline">${timelineSvg(state)}</div>
<p class="dfs-parens" data-part="parens">${parens(state)}</p>
<p class="dfs-legend" aria-hidden="true"><span><i class="dfs-sw dfs-sw-white"></i>white</span><span><i class="dfs-sw dfs-sw-grey"></i>grey (on the stack)</span><span><i class="dfs-sw dfs-sw-black"></i>black (finished)</span>${legend}</p>
<figcaption>Depth-first search computed in the browser on ${directed ? "a directed" : "an undirected"} graph, with neighbours scanned in label order. Each vertex shows d/f, its discovery and finishing times. The bars below span [d, f], one row per depth in the DFS forest; the vertical line marks the current time. Show cycle highlights the cycle closed by the most recent back edge. Random graph draws a new ${directed ? "directed" : "undirected"} graph with the same number of vertices.</figcaption>
</figure>`;
}
