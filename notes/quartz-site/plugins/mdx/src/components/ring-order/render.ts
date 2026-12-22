// Markup for the ring-order figure: two 4-GPU nodes joined by one NIC each,
// the ring the reader routes by clicking GPUs, the load on every link, and
// the alpha-beta times of that ring, the node-aware ring, a binomial tree and
// a hierarchical AllReduce across message sizes. The build renders the whole
// figure with the rank-order ring; the client redraws the same parts.
//
// Both pictures are drawn at on-page and at phone proportions, and the
// stylesheet shows one, so SVG text keeps a readable size on a phone.

import { esc } from "../../shared/format";
import { GPUS, HW, NODE_AWARE, RANK_ORDER, hierTime, isRing, loads, nodeOf, ringTime, times } from "./model";

export interface State {
  /** GPUs in the order the ring visits them; fewer than 8 while the reader is routing. */
  order: number[];
}

type Key = "wide" | "narrow";

interface TopoGeom {
  key: Key;
  w: number;
  h: number;
  box: Array<[number, number]>;
  top: number;
  bottom: number;
  /** GPU centers for slot 0..3 of a node, relative to that node's box left edge. */
  slots: Array<[number, number]>;
  r: number;
  nicY: number;
}

export const TOPO: TopoGeom[] = [
  { key: "wide", w: 640, h: 236, box: [[14, 268], [372, 626]], top: 26, bottom: 206, slots: [[62, 76], [190, 76], [62, 160], [190, 160]], r: 20, nicY: 118 },
  { key: "narrow", w: 360, h: 236, box: [[4, 150], [210, 356]], top: 26, bottom: 206, slots: [[34, 76], [108, 76], [34, 160], [108, 160]], r: 17, nicY: 118 },
];

/** Where rank r sits: its node, and its slot within the node. */
const slotOf = (r: number): number => Math.floor(r / 2);

function center(g: TopoGeom, r: number): [number, number] {
  const [x0] = g.box[nodeOf(r)];
  const [sx, sy] = g.slots[slotOf(r)];
  return [x0 + sx, sy];
}

const NIC_W = 30;
const nicX = (g: TopoGeom, node: number): number => (node === 0 ? g.box[0][1] - NIC_W / 2 : g.box[1][0] + NIC_W / 2);

function arrowHead(x: number, y: number, ux: number, uy: number, cls: string): string {
  const s = 8;
  return `<path class="${cls}" d="M${x} ${y}L${x - ux * s - uy * s * 0.5} ${y - uy * s + ux * s * 0.5}L${x - ux * s + uy * s * 0.5} ${y - uy * s - ux * s * 0.5}Z"/>`;
}

const loadClass = (n: number): string => `ring-order-load${Math.min(n, 4)}`;

export function topo(g: TopoGeom, st: State): string {
  const out: string[] = [];
  const c = (s: string) => `ring-order-${s}`;
  const full = isRing(st.order);
  // Partial routes count only the hops placed so far (no closing hop).
  let ab = 0;
  let ba = 0;
  const hops: Array<[number, number]> = [];
  for (let i = 0; i + 1 < st.order.length; i++) hops.push([st.order[i], st.order[i + 1]]);
  if (full) hops.push([st.order[GPUS - 1], st.order[0]]);
  for (const [a, b] of hops) {
    if (nodeOf(a) === 0 && nodeOf(b) === 1) ab++;
    if (nodeOf(a) === 1 && nodeOf(b) === 0) ba++;
  }

  // Node boxes and the NIC link.
  for (let n = 0; n < 2; n++) {
    const [x0, x1] = g.box[n];
    out.push(`<rect class="${c("node")}" x="${x0}" y="${g.top}" width="${x1 - x0}" height="${g.bottom - g.top}" rx="8"/>`);
    out.push(`<text class="${c("nodelabel")}" x="${(x0 + x1) / 2}" y="${g.top - 8}" text-anchor="middle">node ${n ? "B" : "A"}${g.key === "wide" ? " · NVLink switch, 450 GB/s per GPU" : ""}</text>`);
  }
  const lx0 = nicX(g, 0) + NIC_W / 2;
  const lx1 = nicX(g, 1) - NIC_W / 2;
  out.push(`<line class="${c("link")} ${loadClass(ab)}" x1="${lx0}" y1="${g.nicY - 9}" x2="${lx1}" y2="${g.nicY - 9}"/>`);
  out.push(`<line class="${c("link")} ${loadClass(ba)}" x1="${lx0}" y1="${g.nicY + 9}" x2="${lx1}" y2="${g.nicY + 9}"/>`);
  const mid = (lx0 + lx1) / 2;
  out.push(`<text class="${c("linklabel")}" x="${mid}" y="${g.nicY - 20}" text-anchor="middle">A→B ×${ab}</text>`);
  out.push(`<text class="${c("linklabel")}" x="${mid}" y="${g.nicY + 32}" text-anchor="middle">B→A ×${ba}</text>`);
  out.push(`<text class="${c("linkbw")}" x="${mid}" y="${g.bottom + 22}" text-anchor="middle">${g.key === "wide" ? "50 GB/s per direction" : "50 GB/s"}</text>`);

  // Ring hops. A hop between nodes runs through both NICs, in its lane of the link.
  let laneAB = 0;
  let laneBA = 0;
  hops.forEach(([a, b], i) => {
    const [ax, ay] = center(g, a);
    const [bx, by] = center(g, b);
    const cross = nodeOf(a) !== nodeOf(b);
    const cls = `${c("hop")}${cross ? ` ${c("hop-cross")}` : ""}`;
    if (!cross) {
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy);
      const ux = dx / len;
      const uy = dy / len;
      // Bow to the left of the direction of travel, so a pair of opposite hops separates.
      const bow = 14;
      const mx = (ax + bx) / 2 - uy * bow;
      const my = (ay + by) / 2 + ux * bow;
      const sx = ax + ux * g.r;
      const sy = ay + uy * g.r;
      const ex = bx - ux * (g.r + 2);
      const ey = by - uy * (g.r + 2);
      // Tangent at the end of a quadratic curve: end minus control point.
      const tx = ex - mx;
      const ty = ey - my;
      const tl = Math.hypot(tx, ty);
      out.push(`<path class="${cls}" d="M${sx.toFixed(1)} ${sy.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" data-step="${i}"/>`);
      out.push(arrowHead(ex, ey, tx / tl, ty / tl, c("head")));
    } else {
      const fromA = nodeOf(a) === 0;
      const lane = fromA ? laneAB++ : laneBA++;
      const ly = g.nicY + (fromA ? -9 : 9) + (fromA ? -1 : 1) * lane * 2.2;
      const n0 = nicX(g, nodeOf(a));
      const n1 = nicX(g, nodeOf(b));
      const sx = ax + (n0 > ax ? g.r : -g.r);
      const ex = bx + (n1 > bx ? g.r + 2 : -g.r - 2);
      const d = `M${sx} ${ay}C${(sx + n0) / 2} ${ay} ${n0} ${ly} ${n0} ${ly}L${n1} ${ly}C${n1} ${ly} ${(ex + n1) / 2} ${by} ${ex} ${by}`;
      out.push(`<path class="${cls}" d="${d}" data-step="${i}"/>`);
      out.push(arrowHead(ex, by, Math.sign(ex - n1) || 1, 0, `${c("head")} ${c("head-cross")}`));
    }
  });

  // NICs over the hops' ends, so the hops read as entering them.
  for (let n = 0; n < 2; n++) {
    out.push(`<rect class="${c("nic")}" x="${nicX(g, n) - NIC_W / 2}" y="${g.nicY - 22}" width="${NIC_W}" height="44" rx="4"/>`);
    out.push(`<text class="${c("niclabel")}" x="${nicX(g, n)}" y="${g.nicY + 4}" text-anchor="middle">NIC</text>`);
  }

  // GPUs, on top of the hops.
  for (let r = 0; r < GPUS; r++) {
    const [x, y] = center(g, r);
    const pos = st.order.indexOf(r);
    const placed = pos >= 0;
    const next = !full && st.order.length < GPUS && !placed;
    const label = placed
      ? `GPU rank ${r}, node ${nodeOf(r) ? "B" : "A"}, step ${pos + 1} of the ring.${full ? " Press Enter to start a new ring here." : ""}`
      : `GPU rank ${r}, node ${nodeOf(r) ? "B" : "A"}, not yet in the ring. Press Enter to add it next.`;
    out.push(
      `<g class="${c("gpu")}${placed ? ` ${c("placed")}` : ""}${next ? ` ${c("open")}` : ""}${pos === 0 ? ` ${c("first")}` : ""}" data-rank="${r}" tabindex="0" role="button" aria-label="${esc(label)}">`,
      `<circle class="${c("gpudot")}" cx="${x}" cy="${y}" r="${g.r}"/>`,
      `<text class="${c("gpulabel")}" x="${x}" y="${y + 4}" text-anchor="middle">${r}</text>`,
      placed ? `<circle class="${c("badge")}" cx="${x + g.r * 0.8}" cy="${y - g.r * 0.8}" r="8"/><text class="${c("badgetext")}" x="${x + g.r * 0.8}" y="${y - g.r * 0.8 + 3.5}" text-anchor="middle">${pos + 1}</text>` : "",
      `</g>`,
    );
  }
  const desc = full ? `Ring ${st.order.join(" → ")} → ${st.order[0]}` : `Ring being routed: ${st.order.join(" → ") || "empty"}`;
  return `<svg class="${c("svg")} ${c("topo")} ${c(`svg-${g.key}`)}" viewBox="0 0 ${g.w} ${g.h}" role="group" aria-label="${esc(`Two nodes of four GPUs joined by one NIC each. ${desc}. The NIC link carries ${ab} hops from A to B and ${ba} from B to A.`)}">${out.join("")}</svg>`;
}

// ---- Times across message sizes.

interface ChartGeom {
  key: Key;
  w: number;
  h: number;
  m: { left: number; right: number; top: number; bottom: number };
}

export const CHART: ChartGeom[] = [
  { key: "wide", w: 640, h: 260, m: { left: 58, right: 96, top: 12, bottom: 38 } },
  { key: "narrow", w: 360, h: 260, m: { left: 46, right: 90, top: 12, bottom: 38 } },
];

const S_RANGE: [number, number] = [10, 30]; // log2 bytes
const T_RANGE: [number, number] = [1, 6]; // log10 µs

const sx = (g: ChartGeom, bytes: number) => g.m.left + ((Math.log2(bytes) - S_RANGE[0]) / (S_RANGE[1] - S_RANGE[0])) * (g.w - g.m.left - g.m.right);
const sy = (g: ChartGeom, t: number) => {
  const v = Math.min(T_RANGE[1], Math.max(T_RANGE[0], Math.log10(t)));
  return g.h - g.m.bottom - ((v - T_RANGE[0]) / (T_RANGE[1] - T_RANGE[0])) * (g.h - g.m.top - g.m.bottom);
};

export function sizeText(bytes: number): string {
  const units = ["B", "KiB", "MiB", "GiB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v % 1 ? v.toFixed(1) : v} ${units[i]}`;
}

export function timeText(t: number): string {
  const fix = (v: number) => v.toFixed(v >= 100 ? 0 : v >= 10 ? 1 : 2);
  if (t >= 1e6) return `${fix(t / 1e6)} s`;
  if (t >= 1e3) return `${fix(t / 1e3)} ms`;
  return `${t.toFixed(t >= 100 ? 0 : 1)} µs`;
}

const TICKS = ["10 µs", "100 µs", "1 ms", "10 ms", "100 ms", "1 s"];

const SERIES: Array<{ key: "ring" | "best" | "tree" | "hier"; label: string }> = [
  { key: "ring", label: "your ring" },
  { key: "best", label: "node-aware ring" },
  { key: "tree", label: "binomial tree" },
  { key: "hier", label: "hierarchical" },
];

export function chart(g: ChartGeom, st: State): string {
  const out: string[] = [];
  const c = (s: string) => `ring-order-${s}`;
  const sizes: number[] = [];
  for (let e = S_RANGE[0]; e <= S_RANGE[1] + 1e-9; e += 0.25) sizes.push(2 ** e);
  for (let e = T_RANGE[0]; e <= T_RANGE[1]; e++) {
    const y = sy(g, 10 ** e);
    out.push(`<line class="${c("grid")}" x1="${g.m.left}" x2="${g.w - g.m.right}" y1="${y}" y2="${y}"/>`);
    out.push(`<text class="${c("tick")}" x="${g.m.left - 5}" y="${y + 4}" text-anchor="end">${TICKS[e - 1]}</text>`);
  }
  for (let e = S_RANGE[0]; e <= S_RANGE[1]; e += g.key === "wide" ? 5 : 10) {
    const x = sx(g, 2 ** e);
    out.push(`<line class="${c("grid")}" x1="${x}" x2="${x}" y1="${g.m.top}" y2="${g.h - g.m.bottom}"/>`);
    out.push(`<text class="${c("tick")}" x="${x}" y="${g.h - g.m.bottom + 15}" text-anchor="middle">${sizeText(2 ** e)}</text>`);
  }
  out.push(`<text class="${c("tick")}" x="${g.w - g.m.right}" y="${g.h - 4}" text-anchor="end">bytes per GPU</text>`);
  const ends: Array<{ key: string; label: string; y: number }> = [];
  for (const s of SERIES) {
    const pts = sizes.map((b) => times(st.order, b)[s.key]);
    if (pts[0] === null) continue;
    const d = sizes.map((b, i) => `${i ? "L" : "M"}${sx(g, b).toFixed(1)} ${sy(g, pts[i] as number).toFixed(1)}`).join("");
    out.push(`<path class="${c("line")} ${c(`line-${s.key}`)}" d="${d}"/>`);
    ends.push({ key: s.key, label: s.label, y: sy(g, pts[pts.length - 1] as number) });
  }
  // End labels, nudged apart so they don't overlap.
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
  for (const e of ends) out.push(`<text class="${c("end")} ${c(`end-${e.key}`)}" x="${g.w - g.m.right + 5}" y="${e.y + 4}">${e.label}</text>`);
  return `<svg class="${c("svg")} ${c("chart")} ${c(`svg-${g.key}`)}" viewBox="0 0 ${g.w} ${g.h}" role="img" aria-label="AllReduce time against bytes per GPU for your ring, the node-aware ring, a binomial tree and a hierarchical AllReduce, from the alpha-beta model.">${out.join("")}</svg>`;
}

export const SIZES = [64 * 1024, 4 * 1024 * 1024, 256 * 1024 * 1024];

export function readout(st: State): string {
  const full = isRing(st.order);
  const head = `<tr><th scope="col">bytes per GPU</th>${SERIES.map((s) => `<th scope="col" data-series="${s.key}">${s.label}</th>`).join("")}</tr>`;
  const rows = SIZES.map((b) => {
    const t = times(full ? st.order : null, b);
    const best = Math.min(...(Object.values(t).filter((v) => v !== null) as number[]));
    const cell = (v: number | null) => (v === null ? `<td>–</td>` : `<td${Math.abs(v - best) < 1e-9 ? ' data-best="1"' : ""}>${timeText(v)}</td>`);
    return `<tr><th scope="row">${sizeText(b)}</th>${cell(t.ring)}${cell(t.best)}${cell(t.tree)}${cell(t.hier)}</tr>`;
  }).join("");
  let note: string;
  if (!full) {
    const left = GPUS - st.order.length;
    note = `Click ${left} more GPU${left === 1 ? "" : "s"} in the order the ring should visit them; the ring closes back to GPU ${st.order[0] ?? "you start from"}.`;
  } else {
    const l = loads(st.order);
    const big = 2 ** 30;
    const mine = ringTime(st.order, big).total;
    const ideal = ringTime(NODE_AWARE, big).total;
    const hier = hierTime(big).total;
    const per = Math.max(l.ab, l.ba);
    note = `Your ring crosses the NIC link ${l.crossings} times, so ${per} of its hops share each direction of the link at every step. At 1 GiB it takes ${(mine / ideal).toFixed(2)}× as long as the node-aware ring and ${(mine / hier).toFixed(2)}× as long as the hierarchical AllReduce.`;
  }
  return `<table class="ring-order-table"><thead>${head}</thead><tbody>${rows}</tbody></table><p class="ring-order-note">${note}</p>`;
}

export function status(st: State): string {
  if (isRing(st.order)) return `Ring: ${st.order.join(" → ")} → ${st.order[0]}. Click any GPU to route a new ring from it.`;
  return st.order.length ? `Routing: ${st.order.join(" → ")}` : "Click the GPU the ring starts from.";
}

export function parseOrder(v: unknown): number[] {
  if (typeof v !== "string") return [...RANK_ORDER];
  const o = v.split(/[\s,]+/).filter(Boolean).map(Number);
  return isRing(o) ? o : [...RANK_ORDER];
}

export interface Props {
  order?: string;
}

export function render(props: Props): string {
  const st: State = { order: parseOrder(props.order) };
  return [
    `<figure class="ring-order" data-order="${st.order.join(",")}">`,
    `<div class="ring-order-topo-wrap" data-part="topo">${TOPO.map((g) => topo(g, st)).join("")}</div>`,
    `<div class="ring-order-bar"><p class="ring-order-status" data-part="status" aria-live="polite">${esc(status(st))}</p><button type="button" name="undo" disabled>Undo</button><button type="button" name="clear" disabled>Start over</button></div>`,
    `<div class="ring-order-chart-wrap" data-part="chart">${CHART.map((g) => chart(g, st)).join("")}</div>`,
    `<div class="ring-order-readout" data-part="readout" aria-live="polite">${readout(st)}</div>`,
    `<figcaption>Times are the alpha-beta model, not a measurement: per-step latencies of ${HW.alphaNv} µs over NVLink and ${HW.alphaNet} µs over the network and ${HW.base} µs per launch (NCCL's Simple-protocol tuner constants), ${HW.bwNv} GB/s of NVLink per GPU and ${HW.bwNet} GB/s per NIC direction. Ranks are numbered as a round-robin launcher places them, so ranks 0 to 7 in order alternate between the nodes. Each hop of a ring moves one eighth of the buffer per step, and hops that cross the NIC link in the same direction share it. The tree runs over ranks grouped by node; it is unpipelined, so it moves the whole buffer at every step.</figcaption>`,
    `</figure>`,
  ].join("");
}
