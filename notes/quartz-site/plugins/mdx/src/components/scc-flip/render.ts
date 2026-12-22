// Markup for the SCC flip figure: the directed graph with its vertices
// coloured by strongly connected component, and its condensation laid out
// left to right by layer. The build renders the opening graph; the client
// redraws both after every flipped edge.

import { esc } from "../../shared/format";
import { condense, GRAPH, nontrivial, tarjan, type Graph, type Sccs } from "./model";

const P = "scc-flip";
export const GW = 450;
export const GH = 256;
export const CW = 250;
export const CH = 210;
const R = 15;
const COLORS = ["blue", "orange", "green", "purple", "red"];

export interface State {
  graph: Graph;
  /** Index of the edge flipped last, or -1. */
  last: number;
  /** Each vertex's colour in the previous drawing. */
  prev: (string | null)[];
  note: string;
}

/**
 * A colour per component of two or more vertices; singletons get none. Each
 * component keeps the colour most of its vertices had before (`prev`, by
 * vertex) when that colour is still free, so a flip recolours as little as
 * possible; the rest take free colours in order of their smallest vertex.
 */
export function colours(s: Sccs, prev: (string | null)[] = []): (string | null)[] {
  const big = s.members
    .map((m, i) => ({ i, m }))
    .filter((x) => x.m.length > 1)
    .sort((a, b) => b.m.length - a.m.length || a.m[0] - b.m[0]);
  const out: (string | null)[] = s.members.map(() => null);
  const used = new Set<string>();
  const waiting: typeof big = [];
  for (const x of big) {
    const votes = new Map<string, number>();
    for (const v of x.m) if (prev[v]) votes.set(prev[v]!, (votes.get(prev[v]!) ?? 0) + 1);
    const best = [...votes].filter(([c]) => !used.has(c)).sort((a, b) => b[1] - a[1] || COLORS.indexOf(a[0]) - COLORS.indexOf(b[0]))[0];
    if (best) {
      out[x.i] = best[0];
      used.add(best[0]);
    } else waiting.push(x);
  }
  for (const x of waiting.sort((a, b) => a.m[0] - b.m[0])) {
    const c = COLORS.find((k) => !used.has(k)) ?? COLORS[0];
    out[x.i] = c;
    used.add(c);
  }
  return out;
}

/** The colour of each vertex, for the next call of colours. */
export const vertexColours = (s: Sccs, col: (string | null)[]): (string | null)[] => s.comp.map((c) => col[c]);

const set = (g: Graph, m: number[]) => `{${m.map((v) => g.names[v]).join(", ")}}`;

function arrow(x1: number, y1: number, x2: number, y2: number, r1: number, r2: number) {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const sx = x1 + ux * r1;
  const sy = y1 + uy * r1;
  const tx = x2 - ux * (r2 + 2);
  const ty = y2 - uy * (r2 + 2);
  const head = `M${tx.toFixed(1)} ${ty.toFixed(1)}L${(tx - ux * 10 - uy * 5).toFixed(1)} ${(ty - uy * 10 + ux * 5).toFixed(1)}L${(tx - ux * 10 + uy * 5).toFixed(1)} ${(ty - uy * 10 - ux * 5).toFixed(1)}Z`;
  return { sx, sy, ex: tx - ux * 8, ey: ty - uy * 8, head };
}

export function graphSvg(state: State, s: Sccs, live: boolean): string {
  const g = state.graph;
  const col = colours(s, state.prev);
  const parts: string[] = [];
  g.edges.forEach(([u, v], i) => {
    const [x1, y1] = g.xy[u];
    const [x2, y2] = g.xy[v];
    const a = arrow(x1, y1, x2, y2, R, R);
    const inside = s.comp[u] === s.comp[v] ? col[s.comp[u]] : null;
    const cls = `${P}-edge${inside ? ` ${P}-c-${inside}` : ""}${i === state.last ? ` ${P}-last` : ""}`;
    const label = `Edge ${g.names[u]} to ${g.names[v]}${inside ? ", inside a component" : ""}. Press Enter to reverse it.`;
    parts.push(
      `<g class="${cls}" data-edge="${i}"${live ? ` tabindex="0"` : ""} role="button" aria-label="${label}">`,
      `<line class="${P}-hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`,
      `<line class="${P}-shaft" x1="${a.sx.toFixed(1)}" y1="${a.sy.toFixed(1)}" x2="${a.ex.toFixed(1)}" y2="${a.ey.toFixed(1)}"/>`,
      `<path class="${P}-head" d="${a.head}"/>`,
      `</g>`,
    );
  });
  g.names.forEach((name, v) => {
    const [x, y] = g.xy[v];
    const c = col[s.comp[v]];
    parts.push(
      `<g class="${P}-vertex${c ? ` ${P}-c-${c}` : ""}"><circle cx="${x}" cy="${y}" r="${R}"/><text x="${x}" y="${y + 5}" text-anchor="middle">${name}</text></g>`,
    );
  });
  return parts.join("");
}

export function condensationSvg(state: State, s: Sccs): string {
  const g = state.graph;
  const col = colours(s, state.prev);
  const cd = condense(s, g.edges);
  const layers = Math.max(0, ...cd.layer) + 1;
  const byLayer: number[][] = Array.from({ length: layers }, () => []);
  cd.layer.forEach((l, c) => byLayer[l].push(c));
  // Within a layer, order components by the mean height of their vertices in the graph.
  const meanY = (c: number) => s.members[c].reduce((t, v) => t + g.xy[v][1], 0) / s.members[c].length;
  const pos: [number, number][] = [];
  const left = 28;
  const right = CW - 28;
  byLayer.forEach((cs, l) => {
    cs.sort((a, b) => meanY(a) - meanY(b));
    const x = layers === 1 ? CW / 2 : left + ((right - left) * l) / (layers - 1);
    cs.forEach((c, k) => (pos[c] = [x, 24 + ((CH - 48) * (k + 0.5)) / cs.length]));
  });
  const radius = (c: number) => 9 + 4.5 * Math.sqrt(s.members[c].length - 1) * 1.6;
  const parts: string[] = [];
  for (const [a, b] of cd.edges) {
    const [x1, y1] = pos[a];
    const [x2, y2] = pos[b];
    const ar = arrow(x1, y1, x2, y2, radius(a), radius(b));
    parts.push(
      `<g class="${P}-cedge"><line x1="${ar.sx.toFixed(1)}" y1="${ar.sy.toFixed(1)}" x2="${ar.ex.toFixed(1)}" y2="${ar.ey.toFixed(1)}"/><path d="${ar.head}"/></g>`,
    );
  }
  s.members.forEach((m, c) => {
    const [x, y] = pos[c];
    const r = radius(c);
    const k = col[c];
    const label = m.map((v) => g.names[v]).join("");
    parts.push(
      `<g class="${P}-cnode${k ? ` ${P}-c-${k}` : ""}"><circle cx="${x}" cy="${y}" r="${r.toFixed(1)}"/><text x="${x}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${m.length > 1 ? m.length : label}</text>${m.length > 1 ? `<text class="${P}-members" x="${x}" y="${(y + r + 13).toFixed(1)}" text-anchor="middle">${label}</text>` : ""}</g>`,
    );
  });
  return parts.join("");
}

export function summary(state: State, s: Sccs): string {
  const g = state.graph;
  const big = nontrivial(s).sort((a, b) => a[0] - b[0]);
  const cd = condense(s, g.edges);
  const comps = s.members.length;
  const singles = comps - big.length;
  const head =
    comps === 1
      ? "The whole graph is one strongly connected component."
      : big.length
        ? `${comps} components: ${big.map((m) => set(g, m)).join(", ")}${singles ? ` and ${singles} single ${singles === 1 ? "vertex" : "vertices"}` : ""}.`
        : `${comps} components, every vertex on its own.`;
  const dag =
    comps === 1
      ? "The condensation is a single node."
      : `The condensation has ${comps} nodes and ${cd.edges.length} edge${cd.edges.length === 1 ? "" : "s"}, all pointing right.`;
  return `${state.note ? `${state.note} ` : ""}${head} ${dag}`;
}

/** Describes a reversal: `edge` is the edge as it was before it was reversed. */
export function noteFor(g: Graph, edge: [number, number], before: Sccs, after: Sccs, merged: number[][], split: number[][]): string {
  const e = `Reversing ${g.names[edge[0]]} → ${g.names[edge[1]]}`;
  if (merged.length) return `${e} merged ${merged.map((m) => set(g, m)).join(" and ")}.`;
  if (split.length) {
    return `${e} split ${split
      .map((m) => {
        const pieces = [...new Set(m.map((v) => after.comp[v]))].map((c) => after.members[c].filter((v) => m.includes(v)));
        const parts = pieces.sort((a, b) => a[0] - b[0]).map((p) => set(g, p));
        return `${set(g, m)} into ${parts.length === 2 ? parts.join(" and ") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`}`;
      })
      .join("; ")}.`;
  }
  return `${e} left the components as they were.`;
}

export const cloneGraph = (g: Graph): Graph => ({ names: [...g.names], xy: g.xy.map((p) => [...p] as [number, number]), edges: g.edges.map((e) => [...e] as [number, number]) });

export function initialState(): State {
  return { graph: cloneGraph(GRAPH), last: -1, note: "", prev: [] };
}

export function render(_props: Record<string, unknown> = {}): string {
  const state = initialState();
  const s = tarjan(state.graph.names.length, state.graph.edges);
  return `<figure class="${P}" aria-label="A directed graph coloured by strongly connected component, beside its condensation">
<div class="${P}-body">
<div class="${P}-panel"><div class="${P}-title">Graph: click an edge to reverse it</div>
<svg class="${P}-graph" data-part="graph" viewBox="0 0 ${GW} ${GH}" role="group" aria-label="Directed graph on vertices a to i">${graphSvg(state, s, false)}</svg></div>
<div class="${P}-panel"><div class="${P}-title">Condensation: one node per component</div>
<svg class="${P}-cond" data-part="cond" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Condensation of the graph">${condensationSvg(state, s)}</svg></div>
</div>
<p class="${P}-summary" data-part="summary" aria-live="polite">${esc(summary(state, s))}</p>
<figcaption>Vertices of one colour form a strongly connected component; grey vertices are components on their own. Components come from Tarjan's algorithm, rerun on every reversal. In the condensation, a node's size grows with its number of vertices, and nodes are placed in columns by the longest path reaching them, so every edge points right.</figcaption>
</figure>`;
}
