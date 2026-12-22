// Markup for the topological-order figure. Two presets share the model:
//
//   preset="kahn"      Kahn's algorithm on the dependency DAG of httpx, with
//                      the reader choosing which ready package to output
//                      next; each package's count of unprocessed
//                      dependencies, the ready set, the number of
//                      topological orders that remain, and the orders a
//                      queue, a stack and a name heap would give;
//   preset="schedule"  list-schedules the measured zstd build on p workers
//                      and compares the makespan with max(W/p, L) and with
//                      Graham's bound.
//
// The build renders the initial state with the controls disabled; the client
// redraws the same parts with these functions.

import { esc, num } from "../../shared/format";
import { BUILD, META, PACKAGES } from "./data";
import { bounds, countOrders, kahn, levels, replay, schedule, stats, type Dag, type Discipline, type Job, type Priority } from "./model";

export interface Props {
  preset?: unknown;
}

export type Preset = "kahn" | "schedule";
export const presetKey = (p: unknown): Preset => (p === "schedule" ? "schedule" : "kahn");

// ---------------------------------------------------------------------------
// Kahn stepper

export const G_W = 580;
export const G_H = 250;
export const PILL_W = 120;
export const PILL_H = 46;
/** Font sizes of the package names in viewBox units on desktop and on a phone (style.scss). */
export const NAME_SIZE = { desktop: 15, phone: 20 };
export const BADGE_SIZE = { desktop: 13, phone: 17 };
const BADGE_R = 12;

/** Hand-placed centres for the httpx graph; other DAGs get a layered grid. */
const PLACED: Record<string, [number, number]> = {
  "typing-extensions": [80, 38],
  idna: [220, 38],
  certifi: [360, 38],
  h11: [500, 38],
  anyio: [150, 128],
  httpcore: [430, 128],
  httpx: [290, 218],
};

export function layout(dag: Dag): [number, number][] {
  if (dag.names.every((n) => n in PLACED)) return dag.names.map((n) => PLACED[n]);
  const lv = levels(dag);
  const rows = Math.max(...lv) + 1;
  return dag.names.map((_, v) => {
    const row = dag.names.map((__, u) => u).filter((u) => lv[u] === lv[v]);
    const k = row.indexOf(v);
    return [((k + 0.5) * G_W) / row.length, 38 + (lv[v] * (G_H - 76)) / Math.max(1, rows - 1)];
  });
}

/** A name split at its last hyphen when it is too long for one line of a pill. */
export function nameLines(name: string): string[] {
  if (name.length <= 9 || !name.includes("-")) return [name];
  const i = name.lastIndexOf("-");
  return [name.slice(0, i + 1), name.slice(i + 1)];
}

const f1 = (x: number) => x.toFixed(1);

/** Where an edge leaves its tail and meets its head: the pill borders along the line between centres. */
export function edgeEnds(a: [number, number], b: [number, number]): { x1: number; y1: number; x2: number; y2: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  // scale to the border of a PILL_W x PILL_H box around each centre
  const s = Math.min(PILL_W / 2 / Math.abs(dx || 1e-9), PILL_H / 2 / Math.abs(dy || 1e-9));
  const pad = 2;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  return { x1: a[0] + dx * s + ux * pad, y1: a[1] + dy * s + uy * pad, x2: b[0] - dx * s - ux * (pad + 1), y2: b[1] - dy * s - uy * (pad + 1) };
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const NAMES = PACKAGES.names;
const DISCS: [Discipline, string][] = [
  ["fifo", "Queue"],
  ["lifo", "Stack"],
  ["name", "By name"],
];
/** The order each ready-set structure produces on the httpx graph. */
export const RULE_ORDERS: Record<Discipline, number[]> = {
  fifo: kahn(PACKAGES, "fifo").states.at(-1)!.order,
  lifo: kahn(PACKAGES, "lifo").states.at(-1)!.order,
  name: kahn(PACKAGES, "name").states.at(-1)!.order,
};
export const TOTAL_ORDERS = countOrders(PACKAGES);

/** The graph after the reader has output `order`. Pickable pills carry data-v; the client handles their clicks. */
export function graphSvg(order: number[], dag: Dag = PACKAGES): string {
  const s = replay(dag, order);
  const xy = layout(dag);
  const done = new Set(s.order);
  const ready = new Set(s.ready);
  const edges = dag.edges.map(([a, b]) => {
    const { x1, y1, x2, y2 } = edgeEnds(xy[a], xy[b]);
    const ux = (x2 - x1) / Math.hypot(x2 - x1, y2 - y1);
    const uy = (y2 - y1) / Math.hypot(x2 - x1, y2 - y1);
    const hx = x2 - ux * 9;
    const hy = y2 - uy * 9;
    const w = 4.5;
    const cls = a === s.popped ? "topo-e topo-e-now" : done.has(a) ? "topo-e topo-e-used" : "topo-e";
    const title = `${dag.names[a]} before ${dag.names[b]}`;
    return `<g class="${cls}"><title>${esc(title)}</title><line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(hx)}" y2="${f1(hy)}"/><polygon points="${f1(x2)},${f1(y2)} ${f1(hx - uy * w)},${f1(hy + ux * w)} ${f1(hx + uy * w)},${f1(hy - ux * w)}"/></g>`;
  });
  const nodes = dag.names.map((name, v) => {
    const [x, y] = xy[v];
    const state = done.has(v) ? "done" : ready.has(v) ? "ready" : "wait";
    const cls = ["topo-n", `topo-${state}`, v === s.popped ? "topo-now" : ""].filter(Boolean).join(" ");
    const lines = nameLines(name);
    const text = lines
      .map((l, i) => `<text class="topo-name" x="${x}" y="${f1(y + (i - (lines.length - 1) / 2) * 20)}" text-anchor="middle">${esc(l)}</text>`)
      .join("");
    const pos = done.has(v) ? s.order.indexOf(v) + 1 : 0;
    const bx = x + PILL_W / 2 - 6;
    const by = y - PILL_H / 2 + 4;
    const badge = done.has(v)
      ? `<circle class="topo-badge topo-badge-done" cx="${bx}" cy="${by}" r="${BADGE_R}"/><text class="topo-count" x="${bx}" y="${by}" text-anchor="middle">${pos}</text>`
      : `<circle class="topo-badge" cx="${bx}" cy="${by}" r="${BADGE_R}"/><text class="topo-count" x="${bx}" y="${by}" text-anchor="middle">${s.indeg[v]}</text>`;
    const label = done.has(v) ? `output ${pos}` : `${s.indeg[v]} unprocessed ${s.indeg[v] === 1 ? "dependency" : "dependencies"}`;
    const version = "versions" in dag ? ` ${(dag as Dag & { versions: string[] }).versions[v]}` : "";
    const data = done.has(v) ? "" : ` data-v="${v}"`;
    return `<g class="${cls}"${data}><title>${esc(`${name}${version}: ${label}`)}</title><rect x="${x - PILL_W / 2}" y="${y - PILL_H / 2}" width="${PILL_W}" height="${PILL_H}" rx="9"/>${text}${badge}</g>`;
  });
  const aria = `Dependency graph of ${dag.names.length} packages with ${s.order.length} output and ${s.ready.length} in the ready set${s.ready.length ? `: ${list(s.ready.map((v) => dag.names[v]))}` : ""}.`;
  return `<svg class="topo-graph" viewBox="0 0 ${G_W} ${G_H}" role="img" aria-label="${esc(aria)}">${edges.join("")}${nodes.join("")}</svg>`;
}

const chip = (name: string, cls = "") => `<span class="topo-chip${cls ? ` ${cls}` : ""}">${esc(name)}</span>`;

/** The ready set as buttons, one per package that can be output next. */
export function readyHtml(order: number[], live = false): string {
  const s = replay(PACKAGES, order);
  const dis = live ? "" : " disabled";
  const chips = s.ready.length
    ? s.ready.map((v) => `<button type="button" class="topo-pickbtn" name="pick" value="${v}" aria-label="Output ${esc(NAMES[v])}"${dis}>${esc(NAMES[v])}</button>`).join("")
    : `<span class="topo-dim">empty</span>`;
  return `<span class="topo-k">Ready set</span><span class="topo-chips">${chips}</span>`;
}

export function orderHtml(order: number[], live = false): string {
  const chips = order.length ? order.map((v) => chip(NAMES[v], "topo-out")).join("") : `<span class="topo-dim">nothing yet</span>`;
  const dis = live && order.length ? "" : " disabled";
  return `<span class="topo-k">Output</span><span class="topo-chips">${chips}</span><span class="topo-edit"><button type="button" name="undo"${dis}>Undo</button><button type="button" name="reset"${dis}>Start over</button></span>`;
}

/** How many topological orders begin with the reader's output. */
export function countText(order: number[]): string {
  const left = countOrders(PACKAGES, order);
  if (!order.length) return `${TOTAL_ORDERS} topological orders exist; each sequence of choices from the ready set gives one of them.`;
  if (order.length === NAMES.length) return `This is 1 of the ${TOTAL_ORDERS} topological orders.`;
  return `${left} of the ${TOTAL_ORDERS} topological orders begin with this output.`;
}

/** The three ready-set structures' orders, with the reader's agreement marked. */
export function rulesHtml(order: number[]): string {
  return DISCS.map(([d, label]) => {
    const ro = RULE_ORDERS[d];
    const miss = order.findIndex((v, i) => ro[i] !== v);
    const agree = miss < 0 ? order.length : miss;
    const chips = ro.map((v, i) => chip(NAMES[v], i < agree ? "topo-same" : i === miss ? "topo-diff" : "")).join("");
    const verdict = !order.length ? "" : miss < 0 ? (order.length === ro.length ? "same order" : "agrees so far") : `differs at step ${miss + 1}`;
    return `<div class="topo-rule"><span class="topo-k">${esc(label)}</span><span class="topo-chips">${chips}</span><span class="topo-verdict">${esc(verdict)}</span></div>`;
  }).join("");
}

export function kahnNarration(order: number[]): string {
  const s = replay(PACKAGES, order);
  if (!order.length) {
    return esc(
      `Each badge counts a package's dependencies that have not been output yet; an arrow points from a dependency to its dependent. The ${s.ready.length} packages with count 0, ${list(s.ready.map((v) => NAMES[v]))}, form the ready set. Pick any of them, on the graph or in the row below, to output it.`,
    );
  }
  const prev = replay(PACKAGES, order.slice(0, -1));
  const v = s.popped;
  const drops = PACKAGES.edges.filter(([a]) => a === v).map(([, b]) => `${NAMES[b]} ${prev.indeg[b]} → ${s.indeg[b]}`);
  let text = `Output ${NAMES[v]}. `;
  text += drops.length ? `Its dependents' counts drop: ${list(drops)}.` : `Nothing depends on it.`;
  if (s.released.length) text += ` ${list(s.released.map((w) => NAMES[w]))} ${s.released.length === 1 ? "reaches" : "reach"} 0 and ${s.released.length === 1 ? "joins" : "join"} the ready set.`;
  if (order.length === NAMES.length) {
    const same = DISCS.filter(([d]) => RULE_ORDERS[d].join() === order.join()).map(([, l]) => l.toLowerCase());
    text += ` The ready set is empty and all ${NAMES.length} packages have been output, so the output is a topological order${same.length ? `, the one a ready set kept ${same.map((l) => (l === "by name" ? "in name order" : `as a ${l}`)).join(" or ")} produces` : ""}.`;
  }
  return esc(text);
}

/** Why a package that is not ready cannot be output yet. */
export function waitText(order: number[], v: number): string {
  const out = new Set(order);
  const missing = PACKAGES.edges.filter(([a, b]) => b === v && !out.has(a)).map(([a]) => NAMES[a]);
  return `${NAMES[v]} is not ready: it still depends on ${list(missing)}, which ${missing.length === 1 ? "has" : "have"} not been output.`;
}

// ---------------------------------------------------------------------------
// List schedule of the zstd build

export const S_W = 600;
export const LANES_H = 184;
export const S_LEFT = 34;
export const S_RIGHT = 14;
export const AXIS_H = 34;
/** Tick and lane label sizes in viewBox units on desktop and on a phone (style.scss). */
export const TICK_SIZE = { desktop: 12, phone: 19 };
export const PRIORITIES: [Priority, string][] = [
  ["manifest", "Manifest order"],
  ["chain", "Longest chain"],
  ["critical", "Critical path"],
];

export interface SchedView {
  p: number;
  priority: Priority;
}

export const BUILD_STATS = stats(BUILD);

/** A tick step of 1, 2 or 5 times a power of ten giving at most `max` ticks. */
export function tickStep(span: number, max = 6): number {
  const raw = span / max;
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * mag >= raw) return m * mag;
  return 10 * mag;
}

export function ganttSvg(view: SchedView, jobs: Job[] = BUILD): string {
  const st = jobs === BUILD ? BUILD_STATS : stats(jobs);
  const sch = schedule(jobs, view.p, view.priority);
  const b = bounds(st, view.p);
  const span = b.graham;
  const inner = S_W - S_LEFT - S_RIGHT;
  const x = (ms: number) => S_LEFT + (ms / span) * inner;
  const laneH = LANES_H / view.p;
  const crit = new Set(st.path);
  const out: string[] = [];
  const step = tickStep(span / 1000) * 1000;
  for (let t = 0; t <= span + 1e-6; t += step) {
    out.push(`<line class="topo-grid" x1="${f1(x(t))}" y1="0" x2="${f1(x(t))}" y2="${LANES_H}"/>`);
    out.push(`<text class="topo-tick" x="${f1(x(t))}" y="${LANES_H + 22}" text-anchor="middle">${Math.round(t / 1000)}</text>`);
  }
  for (let k = 0; k < view.p; k++) {
    out.push(`<rect class="topo-lane" x="${S_LEFT}" y="${f1(k * laneH)}" width="${inner}" height="${f1(laneH)}"/>`);
  }
  for (let k = 0; k < view.p; k++) out.push(`<text class="topo-lane-name" x="${S_LEFT - 6}" y="${f1((k + 0.5) * laneH)}" text-anchor="end">${k + 1}</text>`);
  const gap = Math.min(2, laneH * 0.12);
  jobs.forEach((j, v) => {
    if (j.kind === "phony" || j.ms === 0) return;
    const cls = `topo-bar topo-${j.kind}${crit.has(v) ? " topo-crit" : ""}`;
    const title = `${j.name}: ${num(j.ms / 1000, 2)} s, starts at ${num(sch.start[v] / 1000, 2)} s`;
    out.push(
      `<rect class="${cls}" x="${f1(x(sch.start[v]))}" y="${f1(sch.lane[v] * laneH + gap)}" width="${f1(Math.max(0.6, (j.ms / span) * inner))}" height="${f1(laneH - 2 * gap)}"><title>${esc(title)}</title></rect>`,
    );
  });
  out.push(`<line class="topo-lb" x1="${f1(x(b.lower))}" y1="-4" x2="${f1(x(b.lower))}" y2="${LANES_H + 4}"/>`);
  out.push(`<line class="topo-graham" x1="${f1(x(b.graham))}" y1="-4" x2="${f1(x(b.graham))}" y2="${LANES_H + 4}"/>`);
  out.push(`<line class="topo-mk" x1="${f1(x(sch.makespan))}" y1="-4" x2="${f1(x(sch.makespan))}" y2="${LANES_H + 4}"/>`);
  const commands = jobs.filter((j) => j.kind !== "phony").length;
  const aria = `Schedule of ${commands} commands on ${view.p} worker${view.p === 1 ? "" : "s"}: makespan ${num(sch.makespan / 1000, 1)} seconds.`;
  return `<svg class="topo-gantt" viewBox="0 -6 ${S_W} ${LANES_H + AXIS_H + 6}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

export function schedReadout(view: SchedView, jobs: Job[] = BUILD): string {
  const st = jobs === BUILD ? BUILD_STATS : stats(jobs);
  const sch = schedule(jobs, view.p, view.priority);
  const b = bounds(st, view.p);
  const s = (ms: number) => `${num(ms / 1000, 1)} s`;
  const cells = [
    ["Makespan", s(sch.makespan)],
    [`max(W/p, L)`, s(b.lower)],
    ["Graham bound", s(b.graham)],
    ["Ratio to max(W/p, L)", num(sch.makespan / b.lower, 2)],
  ];
  const grid = cells.map(([k, v]) => `<span><span class="topo-dim">${esc(k)}</span> <b>${esc(v)}</b></span>`).join("");
  const note = `W = ${s(st.W)} of work; the critical path L = ${s(st.L)} runs ${st.path.map((v) => jobs[v].name).join(" → ")}. Under this rule it starts at ${s(sch.start[st.path[0]])}.`;
  return `<span class="topo-cells">${grid}</span><span class="topo-note">${esc(note)}</span>`;
}

export function priorityButtons(view: SchedView): string {
  return PRIORITIES.map(([k, label]) => `<button type="button" name="prio-${k}" aria-pressed="${view.priority === k}" disabled>${esc(label)}</button>`).join("");
}

/** The slider's spoken value, kept in step with the visible output. */
export function workersText(p: number): string {
  return `${p} worker${p === 1 ? "" : "s"}`;
}

export const SCHED_DEFAULT: SchedView = { p: 8, priority: "manifest" };

// ---------------------------------------------------------------------------

function renderKahn(): string {
  const order: number[] = [];
  return `<figure class="topo topo-kahn" data-preset="kahn" aria-label="Kahn's algorithm on the dependency graph of httpx, with the reader choosing from the ready set">
<div class="topo-graph-wrap" data-part="graph">${graphSvg(order)}</div>
<p class="topo-narration" data-part="narration" aria-live="polite">${kahnNarration(order)}</p>
<div class="topo-row" data-part="ready">${readyHtml(order)}</div>
<div class="topo-row" data-part="order">${orderHtml(order)}</div>
<p class="topo-count-line" data-part="count">${esc(countText(order))}</p>
<div class="topo-rules" data-part="rules" aria-label="The order each ready-set structure produces">${rulesHtml(order)}</div>
<figcaption>Kahn's algorithm computed in the browser on the dependency graph of httpx ${esc(PACKAGES.versions[PACKAGES.names.indexOf("httpx")])}, as pip ${esc(META.pip)} resolved it for CPython ${esc(META.python)} on ${esc(META.date)}. You choose which ready package to output next; the counts, the ready set and the number of topological orders that remain are recomputed after each choice. The last three rows give the order a queue, a stack or a min-heap on names would produce, marked where it agrees with your choices.</figcaption>
</figure>`;
}

function renderSchedule(): string {
  const view = SCHED_DEFAULT;
  return `<figure class="topo topo-sched" data-preset="schedule" aria-label="List schedules of the zstd build on p workers">
<div class="topo-controls">
<label class="topo-slider"><span>Workers p <output name="p">${view.p}</output></span><input type="range" name="p" min="1" max="8" step="1" value="${view.p}" aria-label="Workers p" aria-valuetext="${workersText(view.p)}" disabled></label>
<span class="topo-prio" role="group" aria-label="Priority among ready steps">${priorityButtons(view)}</span>
</div>
<div class="topo-gantt-wrap" data-part="gantt">${ganttSvg(view)}</div>
<p class="topo-axis-label">seconds since the build started; one row per worker</p>
<p class="topo-readout" data-part="readout">${schedReadout(view)}</p>
<p class="topo-legend" aria-hidden="true"><span><i class="topo-sw topo-sw-compile"></i>compile</span><span><i class="topo-sw topo-sw-link"></i>archive or link</span><span><i class="topo-sw topo-sw-crit"></i>critical path</span><span><i class="topo-key topo-key-mk"></i>makespan</span><span><i class="topo-key topo-key-lb"></i>max(W/p, L)</span><span><i class="topo-key topo-key-graham"></i>Graham bound</span></p>
<figcaption>A simulation: list schedules of the ${BUILD.filter((j) => j.kind !== "phony").length} commands of zstd's CMake build (tests included), computed in the browser from durations measured in single-threaded builds on this site's test machine. Each command takes its median duration over three builds, so W and the makespans here differ by a few tenths of a second from the tables, which give the median over three whole-build simulations. A free worker takes the ready command that comes first in the build file (Manifest order, Ninja 1.11), that heads the longest chain of commands (Longest chain, Ninja 1.12 and later), or that heads the longest chain in measured time (Critical path).</figcaption>
</figure>`;
}

export function render(props: Props = {}): string {
  return presetKey(props.preset) === "schedule" ? renderSchedule() : renderKahn();
}
