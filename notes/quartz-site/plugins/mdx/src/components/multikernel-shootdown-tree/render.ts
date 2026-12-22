// Markup for the multikernel shootdown tree. The build renders the starting
// tree, its timeline and the comparison table with the controls disabled; the
// client redraws the same parts from these functions after every edit.

import { esc } from "../../shared/format";
import {
  cloneTree,
  COSTS,
  optimal,
  parents,
  ROOT,
  schedule,
  size,
  socketOf,
  TOPO,
  twoLevel,
  unicast,
  type Costs,
  type Order,
  type Schedule,
  type Tree,
} from "./model";

export type Start = "unicast" | "two-level" | "best";
export interface Props {
  start?: unknown;
}

export interface State {
  tree: Tree;
  order: Order;
  costs: Costs;
  /** The core picked up by keyboard, waiting for a new parent. */
  picked: number | null;
  /** The core under the pointer or with focus, whose sends are highlighted. */
  hot: number | null;
  status: string;
}

export const OCC = { min: 0, max: 450, step: 25 };

export function startTree(start: string, costs: Costs = COSTS): Tree {
  if (start === "two-level") return twoLevel(TOPO);
  if (start === "best") return optimal(TOPO, costs).tree;
  return unicast(TOPO);
}

export function initialState(start: string): State {
  return { tree: startTree(start), order: "attached", costs: { ...COSTS }, picked: null, hot: null, status: "" };
}

const fmt = (n: number): string => Math.round(n).toLocaleString("en-US");

// ---- Topology geometry, shared with the client for hit testing.

export const W = 640;
export const R = 18;
export type Layout = "row" | "grid";
const BOX = { w: 150, h: 150 };
/** Desktop: four sockets in a row. Phone: two by two, so cores stay large enough to drag. */
export const VIEW: Record<Layout, { x: number; y: number; w: number; h: number }> = {
  row: { x: 0, y: -30, w: W, h: 232 },
  grid: { x: 0, y: 0, w: 324, h: 334 },
};
function boxAt(s: number, layout: Layout): { x: number; y: number } {
  return layout === "row" ? { x: 6 + s * (BOX.w + 8), y: 46 } : { x: 6 + (s % 2) * (BOX.w + 12), y: 6 + Math.floor(s / 2) * (BOX.h + 16) };
}
export function corePos(core: number, layout: Layout = "row"): { x: number; y: number } {
  const b = boxAt(socketOf(TOPO, core), layout);
  const i = core % TOPO.per;
  return { x: b.x + 42 + (i % 2) * 66, y: b.y + 50 + Math.floor(i / 2) * 60 };
}

function arrow(x: number, y: number, ux: number, uy: number): string {
  return `M${x} ${y}L${x - ux * 9 - uy * 4.5} ${y - uy * 9 + ux * 4.5}L${x - ux * 9 + uy * 4.5} ${y - uy * 9 - ux * 4.5}Z`;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

function edge(from: number, to: number, cls: string, layout: Layout): string {
  const a = corePos(from, layout);
  const b = corePos(to, layout);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  let cx: number;
  let cy: number;
  if (socketOf(TOPO, from) === socketOf(TOPO, to)) {
    cx = (a.x + b.x) / 2;
    cy = (a.y + b.y) / 2;
  } else if (layout === "row") {
    // An arc over the boxes.
    cx = (a.x + b.x) / 2;
    cy = -18 - Math.abs(b.x - a.x) * 0.06;
  } else {
    // A bow to one side of the straight line.
    cx = (a.x + b.x) / 2 + ((b.y - a.y) / len) * len * 0.16;
    cy = (a.y + b.y) / 2 - ((b.x - a.x) / len) * len * 0.16;
  }
  const end = (p: { x: number; y: number }) => {
    const l = Math.hypot(cx - p.x, cy - p.y);
    return { x: p.x + ((cx - p.x) / l) * (R + 1), y: p.y + ((cy - p.y) / l) * (R + 1), ux: (p.x - cx) / l, uy: (p.y - cy) / l };
  };
  const s = end(a);
  const e = end(b);
  return `<g class="${cls}"><path class="msk-arc" d="M${r1(s.x)} ${r1(s.y)}Q${r1(cx)} ${r1(cy)} ${r1(e.x - e.ux * 6)} ${r1(e.y - e.uy * 6)}"/><path d="${arrow(r1(e.x), r1(e.y), e.ux, e.uy)}"/></g>`;
}

export function topology(state: State, sch: Schedule = schedule(TOPO, state.costs, state.tree, state.order), layout: Layout = "row"): string {
  const parts: string[] = [];
  for (let s = 0; s < TOPO.sockets; s++) {
    const b = boxAt(s, layout);
    parts.push(
      `<rect class="msk-socket" x="${b.x}" y="${b.y}" width="${BOX.w}" height="${BOX.h}" rx="8"/>`,
      `<text class="msk-sname" x="${b.x + 8}" y="${b.y + 15}">socket ${s}</text>`,
    );
  }
  const hot = state.hot;
  for (const send of sch.sends) {
    const on = hot !== null && (send.from === hot || send.to === hot);
    parts.push(edge(send.from, send.to, `msk-edge ${send.remote ? "msk-remote" : "msk-local"}${on ? " msk-on" : ""}`, layout));
  }
  const par = parents(state.tree);
  for (let v = 0; v < size(TOPO); v++) {
    const { x, y } = corePos(v, layout);
    const cls = ["msk-core", v === ROOT ? "msk-root" : "", v === sch.last ? "msk-last" : "", v === state.picked ? "msk-picked" : "", v === hot ? "msk-hot" : ""]
      .filter(Boolean)
      .join(" ");
    const label =
      v === ROOT
        ? `Core 0 starts the shootdown and messages ${state.tree[v].length} cores.`
        : `Core ${v}, socket ${socketOf(TOPO, v)}: gets the message from core ${par[v]} at ${fmt(sch.arrival[v])} cycles and forwards it to ${state.tree[v].length} cores. Press Enter to give it a new parent.`;
    parts.push(
      `<g class="${cls}" data-core="${v}" tabindex="0" role="button" aria-label="${esc(label)}"${v === state.picked ? ' aria-pressed="true"' : ""}>`,
      `<circle class="msk-dot" cx="${x}" cy="${y}" r="${R}"/>`,
      `<text class="msk-num" x="${x}" y="${y + 4.5}" text-anchor="middle">${v}</text>`,
      `<text class="msk-at" x="${x}" y="${y + R + 11}" text-anchor="middle">${v === ROOT ? "start" : fmt(sch.arrival[v])}</text>`,
      `</g>`,
    );
  }
  const vb = VIEW[layout];
  return `<svg class="msk-svg msk-topo msk-${layout}" data-layout="${layout}" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" role="group" aria-label="Sixteen cores on four sockets with the multicast tree drawn as arrows. Drag a core onto another core to make that core its parent.">${parts.join("")}</svg>`;
}

export const topologies = (state: State, sch: Schedule): string => topology(state, sch, "row") + topology(state, sch, "grid");

// ---- The timeline.

const ROWH = 20;
const TL = { left: 46, right: 12, top: 8, bottom: 34 };
export const TLH = TL.top + ROWH * 16 + TL.bottom;

function niceAxis(v: number): { top: number; step: number } {
  const span = Math.max(v * 1.04, 500);
  for (const step of [250, 500, 1000, 2500, 5000]) {
    const top = Math.ceil(span / step) * step;
    if (top / step <= 7) return { top, step };
  }
  return { top: Math.ceil(span / 10000) * 10000, step: 10000 };
}

export function timeline(state: State, sch: Schedule, refs: Comparison): string {
  const n = size(TOPO);
  const { top: tmax, step } = niceAxis(sch.completion);
  const pw = W - TL.left - TL.right;
  const xOf = (t: number) => TL.left + (t / tmax) * pw;
  const yOf = (v: number) => TL.top + v * ROWH;
  const parts: string[] = [];
  for (let s = 0; s < TOPO.sockets; s++) {
    if (s % 2) parts.push(`<rect class="msk-band" x="0" y="${yOf(s * TOPO.per)}" width="${W}" height="${ROWH * TOPO.per}"/>`);
  }
  for (let t = 0; t <= tmax + 1e-9; t += step) {
    const x = xOf(t);
    parts.push(
      `<line class="msk-tgrid" x1="${x}" x2="${x}" y1="${TL.top}" y2="${yOf(n)}"/>`,
      `<text class="msk-tick" x="${x}" y="${yOf(n) + 15}" text-anchor="middle">${fmt(t)}</text>`,
    );
  }
  parts.push(`<text class="msk-tick" x="${W - TL.right}" y="${TLH - 3}" text-anchor="end">cycles since core 0 began the shootdown</text>`);
  for (const [name, t] of [
    ["two-level", refs.twoLevel],
    ["fastest", refs.best],
  ] as const) {
    if (t <= tmax) parts.push(`<line class="msk-ref" x1="${xOf(t)}" x2="${xOf(t)}" y1="${TL.top}" y2="${yOf(n)}"><title>${name}: ${fmt(t)} cycles</title></line>`);
  }
  for (let v = 0; v < n; v++) {
    const y = yOf(v) + ROWH / 2;
    const hot = state.hot === v ? " msk-on" : "";
    parts.push(`<text class="msk-rowname${v === sch.last ? " msk-lastname" : ""}" x="${TL.left - 6}" y="${y + 4}" text-anchor="end">${v}</text>`);
    if (v !== ROOT) parts.push(`<line class="msk-wait" x1="${xOf(0)}" x2="${xOf(sch.arrival[v])}" y1="${y}" y2="${y}"/>`);
    for (const s of sch.out[v]) {
      const w = Math.max(xOf(s.end) - xOf(s.start), 1.5);
      parts.push(
        `<rect class="msk-send ${s.remote ? "msk-remote" : "msk-local"}${hot}" x="${xOf(s.start)}" y="${y - 6}" width="${w}" height="12"><title>core ${v} sends to core ${s.to}, ${fmt(s.start)} to ${fmt(s.end)} cycles; arrives at ${fmt(s.arrive)}</title></rect>`,
      );
    }
    parts.push(`<circle class="msk-arrive${v === sch.last ? " msk-lastdot" : ""}" cx="${xOf(sch.arrival[v])}" cy="${y}" r="4"/>`);
  }
  const xc = xOf(sch.completion);
  parts.push(`<line class="msk-done" x1="${xc}" x2="${xc}" y1="${TL.top - 4}" y2="${yOf(n)}"/>`);
  return `<svg class="msk-svg msk-tl" viewBox="0 0 ${W} ${TLH}" role="img" aria-label="Timeline: each row is a core; the dot marks when it has the message and the bars are the sends it makes. All cores have it at ${fmt(sch.completion)} cycles.">${parts.join("")}</svg>`;
}

// ---- The comparison table.

export interface Comparison {
  mine: number;
  unicast: number;
  twoLevel: number;
  best: number;
  bestTree: Tree;
}

export function compare(state: State, sch: Schedule): Comparison {
  const opt = optimal(TOPO, state.costs);
  return {
    mine: sch.completion,
    unicast: schedule(TOPO, state.costs, unicast(TOPO), "attached").completion,
    twoLevel: schedule(TOPO, state.costs, twoLevel(TOPO), "attached").completion,
    best: opt.time,
    bestTree: opt.tree,
  };
}

export function table(cmp: Comparison): string {
  const rows: Array<[string, number, Start | null]> = [
    ["Your tree", cmp.mine, null],
    ["One message per core", cmp.unicast, "unicast"],
    ["One forwarder per socket", cmp.twoLevel, "two-level"],
    ["Fastest tree for these costs", cmp.best, "best"],
  ];
  const top = Math.max(...rows.map((r) => r[1]));
  const body = rows
    .map(([name, t, key]) => {
      const pct = top ? (100 * t) / top : 0;
      const load = key ? `<button type="button" name="load" value="${key}" disabled>Edit this one</button>` : "";
      return `<tr${key ? "" : ' class="msk-mine"'}><th scope="row">${name}</th><td class="msk-num-cell">${fmt(t)}</td><td class="msk-barcell"><span class="msk-bar" style="width:${pct.toFixed(1)}%"></span></td><td class="msk-loadcell">${load}</td></tr>`;
    })
    .join("");
  return `<table class="msk-table"><thead><tr><th scope="col">Tree</th><th scope="col">Cycles</th><th scope="col" class="msk-barcell"><span class="msk-vh">Relative time</span></th><th scope="col"><span class="msk-vh">Action</span></th></tr></thead><tbody>${body}</tbody></table>`;
}

export function summary(state: State, sch: Schedule, cmp: Comparison): string {
  const hops = (() => {
    let depth = 0;
    const walk = (v: number, d: number) => {
      depth = Math.max(depth, d);
      for (const k of state.tree[v]) walk(k, d + 1);
    };
    walk(ROOT, 0);
    return depth;
  })();
  const remote = sch.sends.filter((s) => s.remote).length;
  const gap = sch.completion - cmp.best;
  return `Core ${sch.last} is reached last, at ${fmt(sch.completion)} cycles, ${hops} hop${hops === 1 ? "" : "s"} from core 0. The tree sends ${remote} of its 15 messages across sockets, and core 0 itself makes ${state.tree[ROOT].length} sends. ${gap > 0 ? `The fastest tree for these costs finishes ${fmt(gap)} cycles sooner.` : "No tree finishes sooner under these costs."}`;
}

export function render(props: Props = {}): string {
  const start = typeof props.start === "string" && ["unicast", "two-level", "best"].includes(props.start) ? props.start : "unicast";
  const state = initialState(start);
  const sch = schedule(TOPO, state.costs, state.tree, state.order);
  const cmp = compare(state, sch);
  return `<figure class="msk" data-start="${start}">
<div class="msk-plot" data-part="topo">${topologies(state, sch)}</div>
<p class="msk-status" data-part="status" aria-live="polite"></p>
<div class="msk-controls">
<label class="msk-check"><input type="checkbox" name="slowest" disabled> Each core messages its slowest subtree first</label>
<label class="msk-slider"><span>Sender busy per message <output name="occ-out">${COSTS.occupancy} cycles</output></span><input type="range" name="occ" min="${OCC.min}" max="${OCC.max}" step="${OCC.step}" value="${COSTS.occupancy}" disabled></label>
</div>
<div class="msk-timeline" data-part="timeline">${timeline(state, sch, cmp)}</div>
<div class="msk-compare" data-part="table">${table(cmp)}</div>
<p class="msk-summary" data-part="summary">${summary(state, sch, cmp)}</p>
<figcaption>Simulation of one shootdown multicast. A message takes ${COSTS.local} cycles between cores on one socket and ${COSTS.remote} across sockets (the URPC latencies measured on the paper's 4×4-core AMD machine); the time a sender stays busy per message is an assumption, set with the slider. Drag a core onto another core to make it the new parent, or focus a core and press Enter, then Enter on its new parent. Orange arrows and bars cross sockets; in the timeline, dashed lines mark the one-forwarder-per-socket tree and the fastest tree.</figcaption>
</figure>`;
}

export { cloneTree };
