// Markup for the dispatch game. The build renders the first arrival waiting
// at four empty servers, and the scoreboard rows the policies earn on the
// same trace, with every control disabled; the client redraws after each
// dispatch.

import { esc, num } from "../../shared/format";
import { DISTS, JOBS, makeTrace, mean, POLICIES, runChoices, runPolicy, runShared, SERVERS, viewAt, type Trace } from "./model";

export interface Props {
  service?: unknown;
  load?: unknown;
  seed?: unknown;
}

export interface State {
  dist: string;
  rho: number;
  seed: number;
  trace: Trace;
  choices: number[];
}

export const LOADS = [0.7, 0.9];
export const LONG = 2; // a job at least this many mean service times is drawn as long once it finishes

export function makeState(dist: string, rho: number, seed: number): State {
  const d = DISTS[dist] ? dist : "bi5";
  const r = LOADS.includes(rho) ? rho : 0.9;
  return { dist: d, rho: r, seed, trace: makeTrace(JOBS, r, DISTS[d], seed), choices: [] };
}

const f = (x: number) => num(x, x < 10 ? 2 : 1);

export interface Results {
  rows: { key: string; label: string; R: number[] }[];
  mine: number[];
  /** Indices of jobs that have finished in the reader's schedule by now. */
  done: number[];
  now: number;
  over: boolean;
}

export function results(s: State): Results {
  const over = s.choices.length >= JOBS;
  const now = over ? Infinity : s.trace.arrivals[s.choices.length];
  const mine = runChoices(s.trace, s.choices);
  const done = mine.map((a, i) => (a.finish <= now ? i : -1)).filter((i) => i >= 0);
  const rows = [
    ...Object.entries(POLICIES).map(([key, p]) => ({ key, label: p.label, R: runPolicy(s.trace, p.pick) })),
    { key: "shared", label: "One shared queue", R: runShared(s.trace) },
  ];
  return { rows, mine: mine.map((a, i) => a.finish - s.trace.arrivals[i]), done, now, over };
}

export function servers(s: State): string {
  const over = s.choices.length >= JOBS;
  const i = s.choices.length;
  const t = over ? s.trace.arrivals[JOBS - 1] : s.trace.arrivals[i];
  const assigned = runChoices(s.trace, s.choices);
  const { counts } = viewAt(assigned, t);
  const cols: string[] = [];
  for (let k = 0; k < SERVERS; k++) {
    const here = assigned.map((a, j) => ({ ...a, j })).filter((a) => a.server === k && a.finish > t);
    const serving = here.find((a) => a.start <= t);
    const waiting = here.filter((a) => a.start > t);
    const shown = waiting.slice(0, 7);
    const more = waiting.length - shown.length;
    const label = over ? `Server ${k + 1}` : `Server ${k + 1}, ${counts[k]} job${counts[k] === 1 ? "" : "s"} present. Send job ${i + 1} here.`;
    cols.push(
      `<button type="button" class="dg-server" name="server" value="${k}" aria-label="${label}" disabled>`,
      `<span class="dg-queue">${more > 0 ? `<span class="dg-more">+${more}</span>` : ""}${shown
        .reverse()
        .map((a) => `<span class="dg-job" title="job ${a.j + 1}">${a.j + 1}</span>`)
        .join("")}</span>`,
      `<span class="dg-desk">${serving ? `<span class="dg-job dg-busy" title="job ${serving.j + 1}, in service">${serving.j + 1}</span>` : `<span class="dg-idle">idle</span>`}</span>`,
      `<span class="dg-sname"><kbd>${k + 1}</kbd> server ${k + 1}</span>`,
      `</button>`,
    );
  }
  return cols.join("");
}

export function prompt(s: State): string {
  const i = s.choices.length;
  if (i >= JOBS) return `All ${JOBS} jobs dispatched. The table compares every job's response time; the chart marks jobs that turned out long.`;
  return `Job <strong>${i + 1}</strong> of ${JOBS} arrives at t = ${f(s.trace.arrivals[i])}. Choose a server (or press 1 to 4).`;
}

export function table(s: State, res: Results = results(s)): string {
  const idx = res.over ? res.mine.map((_, i) => i) : res.done;
  const stat = (R: number[]) => (idx.length ? `<td>${f(mean(idx.map((i) => R[i])))}</td><td>${f(Math.max(...idx.map((i) => R[i])))}</td>` : `<td>–</td><td>–</td>`);
  const rows = [
    `<tr class="dg-you"><th scope="row">You</th>${stat(res.mine)}</tr>`,
    ...res.rows.map((r) => `<tr class="dg-row-${r.key}"><th scope="row">${esc(r.label)}</th>${stat(r.R)}</tr>`),
  ].join("");
  const scope = res.over ? `all ${JOBS} jobs` : `the ${idx.length} job${idx.length === 1 ? "" : "s"} finished so far in your schedule`;
  return `<table class="dg-table"><caption>Response time, in mean service times, over ${scope}</caption><thead><tr><th scope="col">Dispatcher</th><th scope="col">Mean</th><th scope="col">Slowest</th></tr></thead><tbody>${rows}</tbody></table>`;
}

const CW = 640;
const CH = 150;
const CM = { l: 34, r: 8, t: 10, b: 26 };

/** Each job's response time: yours as bars, the shared queue's as ticks. Only finished jobs are drawn. */
export function chart(s: State, res: Results = results(s)): string {
  const shared = res.rows.find((r) => r.key === "shared")!.R;
  const idx = res.over ? res.mine.map((_, i) => i) : res.done;
  const top = Math.max(4, ...idx.map((i) => Math.max(res.mine[i], shared[i])));
  const ymax = Math.ceil(top / 2) * 2;
  const pw = CW - CM.l - CM.r;
  const ph = CH - CM.t - CM.b;
  const xOf = (i: number) => CM.l + ((i + 0.5) / JOBS) * pw;
  const yOf = (v: number) => CM.t + ph - (v / ymax) * ph;
  const bw = (pw / JOBS) * 0.6;
  const parts: string[] = [];
  const step = ymax <= 8 ? 2 : ymax <= 20 ? 5 : 10;
  for (let v = 0; v <= ymax; v += step) {
    parts.push(`<line class="dg-grid" x1="${CM.l}" x2="${CW - CM.r}" y1="${yOf(v)}" y2="${yOf(v)}"/><text class="dg-tick" x="${CM.l - 5}" y="${yOf(v) + 4}" text-anchor="end">${v}</text>`);
  }
  for (const j of [1, 10, 20, 30, 40]) parts.push(`<text class="dg-tick" x="${xOf(j - 1)}" y="${CH - 10}" text-anchor="middle">${j}</text>`);
  parts.push(`<text class="dg-tick" x="${CM.l - 5}" y="${CH - 10}" text-anchor="end">job</text>`);
  for (const i of idx) {
    const long = s.trace.sizes[i] >= LONG;
    parts.push(
      `<rect class="dg-bar${long ? " dg-long" : ""}" x="${xOf(i) - bw / 2}" y="${yOf(res.mine[i])}" width="${bw}" height="${yOf(0) - yOf(res.mine[i])}"><title>job ${i + 1}: you ${f(res.mine[i])}, shared queue ${f(shared[i])}${long ? `; a long job (${f(s.trace.sizes[i])})` : ""}</title></rect>`,
      `<line class="dg-shared" x1="${xOf(i) - bw}" x2="${xOf(i) + bw}" y1="${yOf(shared[i])}" y2="${yOf(shared[i])}"/>`,
    );
  }
  return `<svg class="dg-chart" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Response time of each finished job: yours as bars, the shared queue's as ticks.">${parts.join("")}</svg>`;
}

export function render(props: Props = {}): string {
  const seed = Number.isInteger(Number(props.seed)) ? Number(props.seed) : 7;
  const s = makeState(String(props.service ?? "bi5"), Number(props.load ?? 0.9), seed);
  const res = results(s);
  const distOpts = Object.values(DISTS)
    .map((d) => `<option value="${d.key}"${d.key === s.dist ? " selected" : ""}>${esc(d.label)}</option>`)
    .join("");
  const loadOpts = LOADS.map((r) => `<option value="${r}"${r === s.rho ? " selected" : ""}>${r}</option>`).join("");
  return `<figure class="dg" data-service="${s.dist}" data-load="${s.rho}" data-seed="${seed}">
<p class="dg-prompt" data-part="prompt" aria-live="polite">${prompt(s)}</p>
<div class="dg-servers" data-part="servers">${servers(s)}</div>
<div class="dg-chart-wrap" data-part="chart">${chart(s, res)}</div>
<div class="dg-score" data-part="table">${table(s, res)}</div>
<div class="dg-controls">
<label>Service times <select name="service" disabled>${distOpts}</select></label>
<label>Utilization <select name="load" disabled>${loadOpts}</select></label>
<button type="button" name="again" disabled>Same jobs again</button>
<button type="button" name="fresh" disabled>New jobs</button>
</div>
<figcaption>Simulation. ${JOBS} jobs arrive as a Poisson stream to ${SERVERS} first-come first-served servers; each server's column shows the jobs present, but not their sizes. Every other dispatcher in the table runs on the same arrivals and sizes. In the chart, bars are your response times and ticks the shared queue's, drawn once a job finishes in your schedule; orange bars mark jobs that took at least ${LONG} mean service times.</figcaption>
</figure>`;
}
