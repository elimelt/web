// Markup for the NoC deadlock figure: the mesh with the drawn routes and the
// flits of the simulated run, the channel dependency graph beside it, the
// route list, and a timeline of the run. The build renders the opening
// routes with the run finished; the client redraws the same parts.

import { esc } from "../../shared/format";
import {
  cdg,

  chFrom,
  chName,
  chTo,
  channels,
  cycleEdges,
  CYCLE,
  held,
  isXY,
  K,
  LEN,
  MAX_ROUTES,
  name,
  simulate,
  turns,
  xOf,
  yOf,
  type Run,
} from "./model";

export interface State {
  routes: number[][];
  /** The route being drawn, or null. */
  drawing: number[] | null;
  /** Timeline column picked; -1 means the last one. */
  cycle: number;
  status: string;
}

export const initialState = (): State => ({ routes: CYCLE.map((r) => r.slice()), drawing: null, cycle: -1, status: "" });

export const S = 300;
const PITCH = 70;
const ORIGIN = 45;
const HALF = 15;
const LANE = 6;
const cx = (n: number) => ORIGIN + xOf(n) * PITCH;
const cy = (n: number) => ORIGIN + yOf(n) * PITCH;
const f1 = (v: number) => Math.round(v * 10) / 10;

/** Start, end and midpoint of a channel's lane. */
function lane(c: number) {
  const a = chFrom(c);
  const b = chTo(c);
  const ux = Math.sign(cx(b) - cx(a));
  const uy = Math.sign(cy(b) - cy(a));
  const vx = -uy * LANE;
  const vy = ux * LANE;
  const x1 = cx(a) + ux * (HALF + 3) + vx;
  const y1 = cy(a) + uy * (HALF + 3) + vy;
  const x2 = cx(b) - ux * (HALF + 3) + vx;
  const y2 = cy(b) - uy * (HALF + 3) + vy;
  return { x1, y1, x2, y2, mx: (x1 + x2) / 2, my: (y1 + y2) / 2, ux, uy };
}

const head = (x: number, y: number, ux: number, uy: number, size = 6) =>
  `M${f1(x)} ${f1(y)}L${f1(x - ux * size - uy * size * 0.6)} ${f1(y - uy * size + ux * size * 0.6)}L${f1(x - ux * size + uy * size * 0.6)} ${f1(y - uy * size - ux * size * 0.6)}Z`;

export function lastColumn(run: Run): number {
  return run.moved.length - 1;
}

export function pickedColumn(s: State, run: Run): number {
  const last = lastColumn(run);
  return s.cycle < 0 || s.cycle > last ? last : s.cycle;
}

export function meshSvg(s: State, run: Run): string {
  const parts: string[] = [];
  const g = cdg(s.routes);
  const onCycle = new Set<number>();
  for (const [a, b] of cycleEdges(g)) {
    onCycle.add(a);
    onCycle.add(b);
  }
  // Every channel, faint, with the cycle's channels underlaid in red.
  for (let n = 0; n < K * K; n++) {
    for (let d = 0; d < 4; d++) {
      const x = xOf(n) + [1, 0, -1, 0][d];
      const y = yOf(n) + [0, 1, 0, -1][d];
      if (x < 0 || y < 0 || x >= K || y >= K) continue;
      const c = n * 4 + d;
      const L = lane(c);
      if (onCycle.has(c)) parts.push(`<line class="noc-deadlock-hot" x1="${f1(L.x1)}" y1="${f1(L.y1)}" x2="${f1(L.x2)}" y2="${f1(L.y2)}"/>`);
      parts.push(`<line class="noc-deadlock-lane" x1="${f1(L.x1)}" y1="${f1(L.y1)}" x2="${f1(L.x2)}" y2="${f1(L.y2)}"/>`);
    }
  }
  const drawRoute = (r: number[], cls: string) => {
    for (const c of channels(r)) {
      const L = lane(c);
      parts.push(`<g class="${cls}"><line x1="${f1(L.x1)}" y1="${f1(L.y1)}" x2="${f1(L.x2 - L.ux * 4)}" y2="${f1(L.y2 - L.uy * 4)}"/><path d="${head(L.x2, L.y2, L.ux, L.uy)}"/></g>`);
    }
  };
  s.routes.forEach((r, p) => drawRoute(r, `noc-deadlock-route noc-deadlock-p${p}`));
  if (s.drawing && s.drawing.length > 1) drawRoute(s.drawing, `noc-deadlock-route noc-deadlock-drawing noc-deadlock-p${s.routes.length}`);

  for (let n = 0; n < K * K; n++) {
    const starts = s.routes.map((r, p) => (r[0] === n ? p : -1)).filter((p) => p >= 0);
    const ends = s.routes.map((r, p) => (r[r.length - 1] === n ? p : -1)).filter((p) => p >= 0);
    const tip = s.drawing && s.drawing[s.drawing.length - 1] === n;
    const words = [`Router ${name(n)}`];
    if (starts.length) words.push(`source of ${starts.map((p) => `P${p + 1}`).join(", ")}`);
    if (ends.length) words.push(`destination of ${ends.map((p) => `P${p + 1}`).join(", ")}`);
    if (tip) words.push("end of the route being drawn");
    parts.push(
      `<g class="noc-deadlock-router${tip ? " noc-deadlock-tip" : ""}" data-node="${n}" tabindex="0" role="button" aria-label="${esc(words.join(", "))}">`,
      `<rect x="${cx(n) - HALF}" y="${cy(n) - HALF}" width="${HALF * 2}" height="${HALF * 2}" rx="4"/>`,
      `<text x="${cx(n)}" y="${cy(n)}" text-anchor="middle" dominant-baseline="central">${xOf(n)},${yOf(n)}</text>`,
      `</g>`,
    );
  }

  // Flits after the picked cycle: in channel buffers, or queued at the source.
  const col = pickedColumn(s, run);
  const snap = run.states[col + 1] ?? run.states[0];
  for (const [c, p] of held(s.routes, snap)) {
    const L = lane(c);
    parts.push(`<rect class="noc-deadlock-flit noc-deadlock-p${p}" x="${f1(L.mx - 5)}" y="${f1(L.my - 5)}" width="10" height="10" rx="1.5"/>`);
  }
  snap.pos.forEach((fs, p) => {
    const waiting = fs.filter((v) => v < 0).length;
    if (!waiting) return;
    const n = s.routes[p][0];
    for (let i = 0; i < waiting; i++) parts.push(`<rect class="noc-deadlock-flit noc-deadlock-queued noc-deadlock-p${p}" x="${cx(n) - HALF + 2 + i * 7}" y="${cy(n) + HALF - 7}" width="5" height="5"/>`);
  });

  return `<svg class="noc-deadlock-mesh" viewBox="0 0 ${S} ${S}" role="group" aria-label="4 by 4 mesh of routers with ${s.routes.length} drawn routes">${parts.join("")}</svg>`;
}

export function cdgSvg(s: State): string {
  const g = cdg(s.routes);
  const hot = cycleEdges(g);
  const hotKey = new Set(hot.map(([a, b]) => `${a},${b}`));
  const hotNode = new Set(hot.flat());
  const parts: string[] = [];
  for (let n = 0; n < K * K; n++) parts.push(`<rect class="noc-deadlock-ghost" x="${cx(n) - HALF}" y="${cy(n) - HALF}" width="${HALF * 2}" height="${HALF * 2}" rx="4"/>`);
  for (const [a, b] of g.edges) {
    const A = lane(a);
    const B = lane(b);
    const r = chTo(a);
    // Bend through the shared router, then draw the arrowhead along the curve's last tangent.
    const qx = cx(r);
    const qy = cy(r);
    const tx = B.mx - qx;
    const ty = B.my - qy;
    const tl = Math.hypot(tx, ty) || 1;
    const ex = B.mx - (tx / tl) * 7;
    const ey = B.my - (ty / tl) * 7;
    const isHot = hotKey.has(`${a},${b}`);
    parts.push(
      `<g class="noc-deadlock-dep${isHot ? " noc-deadlock-cyc" : ""}"><path class="noc-deadlock-curve" d="M${f1(A.mx)} ${f1(A.my)}Q${qx} ${qy} ${f1(ex)} ${f1(ey)}"/><path d="${head(ex, ey, tx / tl, ty / tl, 6)}"/></g>`,
    );
  }
  for (const c of g.nodes) {
    const L = lane(c);
    parts.push(`<circle class="noc-deadlock-cnode${hotNode.has(c) ? " noc-deadlock-cyc" : ""}" cx="${f1(L.mx)}" cy="${f1(L.my)}" r="4.5"><title>${chName(c)}</title></circle>`);
  }
  const label = g.nodes.length
    ? `Channel dependency graph: ${g.nodes.length} channels, ${g.edges.length} dependencies, ${hot.length ? `${hot.length} of them on a cycle` : "no cycle"}.`
    : "Channel dependency graph, empty.";
  return `<svg class="noc-deadlock-cdg" viewBox="0 0 ${S} ${S}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export function routeList(s: State): string {
  const rows = s.routes.map((r, p) => {
    const ts = turns(r);
    const xy = isXY(r);
    return [
      `<li class="noc-deadlock-row" data-route="${p}">`,
      `<span class="noc-deadlock-swatch noc-deadlock-p${p}"></span>`,
      `<span class="noc-deadlock-desc"><strong>P${p + 1}</strong> ${name(r[0])} → ${name(r[r.length - 1])}, ${r.length - 1} hop${r.length === 2 ? "" : "s"}${ts.length ? `, turns ${ts.join(", ")}` : ", no turns"}${xy ? ' <span class="noc-deadlock-xy">XY</span>' : ""}</span>`,
      `<button type="button" name="xy" value="${p}"${xy ? " data-keep" : ""} disabled aria-label="Reroute P${p + 1} in XY order">XY</button>`,
      `<button type="button" name="drop" value="${p}" disabled aria-label="Delete P${p + 1}">✕</button>`,
      `</li>`,
    ].join("");
  });
  if (!rows.length) rows.push(`<li class="noc-deadlock-empty">No routes. Click a router to start one.</li>`);
  return `<ol class="noc-deadlock-list">${rows.join("")}</ol>`;
}

export function timeline(s: State, run: Run): string {
  const cols = run.moved.length;
  const col = pickedColumn(s, run);
  const rows = s.routes.map((_, p) => {
    const cells = run.moved.map((row, t) => {
      const delivered = run.states[t].pos[p].every((v) => v === channels(s.routes[p]).length);
      const cls = delivered ? "noc-deadlock-off" : row[p] ? `noc-deadlock-go noc-deadlock-p${p}` : "noc-deadlock-stuck";
      return `<span class="noc-deadlock-cell ${cls}${t === col ? " noc-deadlock-now" : ""}" data-col="${t}"></span>`;
    });
    return `<span class="noc-deadlock-tlabel">P${p + 1}</span>${cells.join("")}`;
  });
  const valueText = cols ? `after cycle ${col}` : "no run";
  return `<div class="noc-deadlock-timeline" data-part="timeline" tabindex="0" role="slider" aria-label="Cycle shown on the mesh" aria-valuemin="0" aria-valuemax="${Math.max(0, cols - 1)}" aria-valuenow="${Math.max(0, col)}" aria-valuetext="${valueText}" style="grid-template-columns: 2rem repeat(${Math.max(1, cols)}, minmax(0, 1fr))">${rows.join("")}</div>`;
}

export function summary(s: State, run: Run): string {
  const g = cdg(s.routes);
  const hot = cycleEdges(g);
  const hotChannels = new Set(hot.flat()).size;
  const graph = !s.routes.length
    ? "No routes, so the dependency graph is empty."
    : hot.length
      ? `The dependency graph has a cycle: ${hot.length} dependencies among ${hotChannels} channels lie on cycles (red).`
      : `The dependency graph on ${g.nodes.length} channels is acyclic.`;
  let sim = "";
  if (s.routes.length) {
    if (run.deadlock >= 0) {
      const last = run.states[run.states.length - 1];
      const stuck = last.pos.map((fs, p) => (fs.some((v) => v < channels(s.routes[p]).length) ? `P${p + 1}` : "")).filter(Boolean);
      sim = `Simulated: deadlock in cycle ${run.deadlock}, with ${stuck.join(", ")} waiting on channels that the others hold.`;
    } else if (run.done >= 0) sim = `Simulated: every packet delivered by cycle ${run.done}.`;
    else sim = `Simulated: still running after ${run.moved.length} cycles.`;
  }
  return `${graph} ${sim}`.trim();
}

export function stateLine(s: State, run: Run): string {
  if (s.status) return s.status;
  if (!run.moved.length) return "Click a router to start a route.";
  return `The mesh shows the flits after cycle ${pickedColumn(s, run)}; pick a cycle on the timeline to see another.`;
}

export function render(): string {
  const s = initialState();
  const run = simulate(s.routes);
  return [
    `<figure class="noc-deadlock">`,
    `<div class="noc-deadlock-panels">`,
    `<div class="noc-deadlock-panel"><span class="noc-deadlock-title">Routes and flits</span><div data-part="mesh">${meshSvg(s, run)}</div></div>`,
    `<div class="noc-deadlock-panel"><span class="noc-deadlock-title">Channel dependency graph</span><div data-part="cdg">${cdgSvg(s)}</div></div>`,
    `</div>`,
    `<p class="noc-deadlock-status" data-part="status" aria-live="polite">${esc(stateLine(s, run))}</p>`,
    `<div data-part="list">${routeList(s)}</div>`,
    `<div class="noc-deadlock-actions"><button type="button" name="allxy" disabled>Reroute all in XY order</button><button type="button" name="cycle" disabled>Four-turn cycle</button><button type="button" name="clear" disabled>Clear</button></div>`,
    `<div class="noc-deadlock-tl"><span class="noc-deadlock-title">Timeline: a colored cell is a cycle in which the packet moved, a red one a cycle it waited</span><div data-part="tl">${timeline(s, run)}</div></div>`,
    `<p class="noc-deadlock-summary" data-part="summary" aria-live="polite">${esc(summary(s, run))}</p>`,
    `<figcaption>Click a router to start a route, its neighbors to extend it, and the last router again to finish; Backspace removes a hop. Up to ${MAX_ROUTES} packets of ${LEN} flits each start together and are simulated cycle by cycle with wormhole flow control and one-flit channel buffers. The graph has an edge from one channel to the next whenever a route uses them in that order; red marks the dependencies that lie on a cycle.</figcaption>`,
    `</figure>`,
  ].join("");
}


