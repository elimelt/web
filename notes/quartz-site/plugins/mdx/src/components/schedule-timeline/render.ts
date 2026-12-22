// Markup for the schedule timeline. Each copy of the figure shows one small
// scenario: the jobs, one row of service per policy (or per value of one
// policy parameter, for a static comparison), and at most one control, which
// sits on the timeline itself. With control="swap" the reader reorders jobs by
// clicking them; with control="arrival" the reader drags one job's arrival
// mark along the time axis. The build renders the finished figure; client.ts
// only redraws the rows when the reader acts.

import { esc, num } from "../../shared/format";
import { LETTERS, meanResponse, parseJobs, POLICIES, simulate, type Job, type Params, type Policy } from "./model";

export const CONTROLS = ["none", "swap", "arrival"] as const;
export type Control = (typeof CONTROLS)[number];

export interface Props {
  jobs?: string;
  policies?: string;
  control?: string;
  quantum?: number;
  q0?: number;
  levels?: number;
  boost?: number;
  /** Draw the first policy once per value of this parameter ("quantum" or "boost"). */
  vary?: string;
  /** The values for vary, "1, 3, 4, 8"; 0 means no boost. */
  values?: string;
  /** For control="arrival": the index of the job whose arrival the reader moves. */
  job?: number;
  min?: number;
  max?: number;
  step?: number;
  caption?: string;
}

/** One row of the chart: a policy run with its own parameters. */
export interface Row {
  policy: Policy;
  params: Params;
  label: string;
}

/** Everything a copy of the figure needs; it rides on the figure as JSON. */
export interface State {
  jobs: Job[];
  rows: Row[];
  control: Control;
  /** The back-to-back order for control="swap". */
  order: number[];
  job: number;
  min: number;
  max: number;
  step: number;
  /** The time axis is fixed for the figure so it doesn't jump as the reader acts. */
  horizon: number;
  /** The last swap, for the readout. */
  swapped?: { first: number; second: number; before: number; after: number };
}

const NAMES: Record<Policy, string> = {
  order: "Order",
  fifo: "FIFO",
  sjf: "SJF",
  srpt: "SRPT",
  rr: "RR",
  ps: "PS",
  mlfq: "MLFQ",
};

export const fmt = (v: number): string => (Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)).replace("-", "−") : num(v, 2).replace(/0$/, ""));

function rowsFrom(props: Props, policies: Policy[], params: Params): Row[] {
  const vary = props.vary === "quantum" || props.vary === "boost" ? props.vary : undefined;
  const values = (props.values ?? "")
    .split(",")
    .map((v) => Number(v.trim()))
    .filter((v) => Number.isFinite(v) && v >= 0 && (vary !== "quantum" || v > 0));
  const plain = (policy: Policy): Row => ({ policy, params, label: policy === "rr" ? `RR, q = ${fmt(params.quantum)}` : NAMES[policy] });
  if (!vary || !values.length) return policies.map(plain);
  const [first, ...rest] = policies;
  const varied = values.map((v): Row =>
    vary === "quantum"
      ? { policy: first, params: { ...params, quantum: v }, label: `${NAMES[first]}, q = ${fmt(v)}` }
      : { policy: first, params: { ...params, boost: v }, label: v === 0 ? "no boost" : `S = ${fmt(v)}` },
  );
  return [...varied, ...rest.map(plain)];
}

export function stateFrom(props: Props): State {
  const jobs = parseJobs(props.jobs ?? "0:8, 0:4, 0:1").slice(0, LETTERS.length);
  const policies = (props.policies ?? "fifo,sjf")
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is Policy => (POLICIES as readonly string[]).includes(s));
  const control = (CONTROLS as readonly string[]).includes(props.control ?? "") ? (props.control as Control) : "none";
  const params: Params = {
    quantum: typeof props.quantum === "number" && props.quantum > 0 ? props.quantum : 1,
    q0: typeof props.q0 === "number" && props.q0 > 0 ? props.q0 : 1,
    levels: typeof props.levels === "number" && props.levels >= 1 ? Math.min(Math.floor(props.levels), 8) : 3,
    boost: typeof props.boost === "number" && props.boost >= 0 ? props.boost : 0,
  };
  const rows = rowsFrom(props, policies.length ? policies : ["fifo"], params);
  const job = typeof props.job === "number" && props.job >= 0 && props.job < jobs.length ? props.job : jobs.length - 1;
  const min = typeof props.min === "number" ? props.min : 0;
  const max = typeof props.max === "number" ? props.max : 8;
  const step = typeof props.step === "number" && props.step > 0 ? props.step : 1;
  // The axis ends at the latest completion any arrival time produces, so it
  // stays put while the reader drags and has no empty stretch at the end.
  const arrivals = control === "arrival" ? arrivalValues(min, max, step) : [undefined];
  let end = 1;
  for (const a of arrivals) {
    const js = a === undefined ? jobs : jobs.map((j, i) => (i === job ? { ...j, arrival: a } : j));
    for (const r of rows) end = Math.max(end, a ?? 0, ...simulate(r.policy, js, r.params).done);
  }
  return { jobs, rows, control, order: jobs.map((_, i) => i), job, min, max, step, horizon: Math.ceil(end) };
}

export function arrivalValues(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  for (let k = 0; min + k * step <= max + 1e-9; k++) out.push(+(min + k * step).toFixed(9));
  return out;
}

/** Snaps a time to the arrival control's grid. */
export function snapArrival(s: State, t: number): number {
  const k = Math.round((t - s.min) / s.step);
  return Math.min(s.max, Math.max(s.min, +(s.min + k * s.step).toFixed(9)));
}

function niceStep(span: number): number {
  for (const s of [1, 2, 5, 10, 20, 50]) if (span / s <= 10) return s;
  return 100;
}

const pctOf = (s: State) => (t: number) => `${((t / s.horizon) * 100).toFixed(3)}%`;

/** The arrival marks, above the rows. With control="arrival", one of them is a slider. */
export function arrivalsHtml(s: State, interactive: boolean): string {
  const pct = pctOf(s);
  const show = s.control === "arrival" || s.jobs.some((j) => j.arrival > 0);
  if (!show) return "";
  const marks = s.jobs
    .map((j, i) => {
      const name = `${LETTERS[i]} arrives at ${fmt(j.arrival)}`;
      if (s.control === "arrival" && i === s.job) {
        const state = interactive ? `tabindex="0"` : `tabindex="-1" aria-disabled="true"`;
        return `<span class="st-arrive st-drag st-c${i % 5}" role="slider" ${state} aria-label="Arrival time of ${LETTERS[i]}" aria-valuemin="${s.min}" aria-valuemax="${s.max}" aria-valuenow="${j.arrival}" aria-valuetext="${esc(name)}" data-part="handle" style="left:${pct(j.arrival)}" title="${esc(name)}">${LETTERS[i]}</span>`;
      }
      return `<span class="st-arrive st-c${i % 5}" style="left:${pct(j.arrival)}" title="${esc(name)}">${LETTERS[i]}</span>`;
    })
    .join("");
  const cls = s.control === "arrival" ? "st-row st-arrivals st-movable" : "st-row st-arrivals";
  return `<div class="${cls}"><span class="st-name">Arrive</span><div class="st-track" data-part="arrivals">${marks}</div><span class="st-stat"></span></div>`;
}

/** The policy rows and the time axis. */
export function rowsHtml(s: State, interactive: boolean): string {
  const pct = pctOf(s);
  const rows: string[] = [];
  for (const row of s.rows) {
    const { policy } = row;
    const sched = simulate(policy, s.jobs, row.params, s.order);
    const pieces = sched.pieces
      .map((p) => {
        const w = p.end - p.start;
        const label = p.lanes <= 2 && w / s.horizon >= 0.035 ? LETTERS[p.job] + (p.level !== undefined && w / s.horizon >= 0.07 ? `<sub>Q${p.level}</sub>` : "") : "";
        const style = `left:${pct(p.start)};width:${pct(w)};top:${((p.lane / p.lanes) * 100).toFixed(2)}%;height:${(100 / p.lanes).toFixed(2)}%`;
        const title = `${LETTERS[p.job]} runs ${fmt(p.start)} to ${fmt(p.end)}${p.lanes > 1 ? ` at 1/${p.lanes} speed` : ""}${p.level !== undefined ? ` in queue ${p.level}` : ""}`;
        if (s.control === "swap" && policy === "order") {
          const pos = s.order.indexOf(p.job);
          const last = pos === s.order.length - 1;
          const aria = last ? `${LETTERS[p.job]}, size ${fmt(s.jobs[p.job].size)}` : `Swap ${LETTERS[p.job]} with ${LETTERS[s.order[pos + 1]]}`;
          return `<button type="button" class="st-seg st-c${p.job % 5}" style="${style}" data-pos="${pos}" aria-label="${esc(aria)}" title="${esc(title)}"${interactive && !last ? "" : " disabled"}>${label}</button>`;
        }
        return `<span class="st-seg st-c${p.job % 5}${p.lanes > 1 ? " st-shared" : ""}" style="${style}" title="${esc(title)}">${label}</span>`;
      })
      .join("");
    const ends = sched.done.map((d, i) => `<span class="st-done" style="left:${pct(d)}" title="${LETTERS[i]} done at ${fmt(d)}"></span>`).join("");
    const stat =
      s.control === "swap" && policy === "order"
        ? `ΣC = ${fmt(sched.done.reduce((a, b) => a + b, 0))}`
        : `mean ${fmt(Math.round(meanResponse(s.jobs, sched) * 100) / 100)}`;
    rows.push(`<div class="st-row"><span class="st-name">${esc(row.label)}</span><div class="st-track">${pieces}${ends}</div><span class="st-stat">${stat}</span></div>`);
  }
  const step = niceStep(s.horizon);
  const ticks: string[] = [];
  for (let t = 0; t <= s.horizon + 1e-9; t += step) ticks.push(`<span style="left:${pct(t)}">${t}</span>`);
  rows.push(`<div class="st-row st-axis"><span class="st-name"></span><div class="st-track">${ticks.join("")}</div><span class="st-stat"></span></div>`);
  return rows.join("");
}

export function chartHtml(s: State, interactive: boolean): string {
  return `${arrivalsHtml(s, interactive)}<div class="st-rows" data-part="rows">${rowsHtml(s, interactive)}</div>`;
}

/** At job j's arrival under SRPT: the job in service and its remaining work, if any. */
export function srptAtArrival(s: State): { job: number; left: number } | null {
  const j = s.job;
  const t = s.jobs[j].arrival;
  // What SRPT has done when j arrives is the schedule of the other jobs up to t.
  const idx = s.jobs.map((_, i) => i).filter((i) => i !== j);
  const sched = simulate("srpt", idx.map((i) => s.jobs[i]));
  const piece = sched.pieces.find((p) => p.start < t + 1e-9 && p.end > t + 1e-9);
  if (!piece) return null;
  const served = sched.pieces.filter((p) => p.job === piece.job && p.start < t).reduce((a, p) => a + Math.min(p.end, t) - p.start, 0);
  const who = idx[piece.job];
  return { job: who, left: s.jobs[who].size - served };
}

export function readoutText(s: State): string {
  if (s.control === "swap") {
    if (!s.swapped) return "Click a job to swap it with the job after it.";
    const { first, second, before, after } = s.swapped;
    const p1 = s.jobs[first].size;
    const p2 = s.jobs[second].size;
    const d = after - before;
    return `Moving ${LETTERS[second]} (size ${fmt(p2)}) ahead of ${LETTERS[first]} (size ${fmt(p1)}) changed ΣC from ${fmt(before)} to ${fmt(after)}: ${fmt(p2)} − ${fmt(p1)} = ${fmt(d)}.`;
  }
  if (s.control === "arrival") {
    const j = s.job;
    const t = s.jobs[j].arrival;
    const size = s.jobs[j].size;
    const at = srptAtArrival(s);
    if (!at) return `${LETTERS[j]} (size ${fmt(size)}) arrives at ${fmt(t)} to an idle server.`;
    const who = LETTERS[at.job];
    if (at.left >= s.jobs[at.job].size - 1e-9 && size < at.left - 1e-9)
      return `${LETTERS[j]} (size ${fmt(size)}) arrives at ${fmt(t)}, before ${who} has run: SRPT starts ${LETTERS[j]} first, since ${fmt(size)} < ${fmt(at.left)}.`;
    return at.left > size + 1e-9
      ? `${LETTERS[j]} (size ${fmt(size)}) arrives at ${fmt(t)}, when ${who} has ${fmt(at.left)} left: SRPT preempts ${who}, since ${fmt(size)} < ${fmt(at.left)}.`
      : `${LETTERS[j]} (size ${fmt(size)}) arrives at ${fmt(t)}, when ${who} has ${fmt(at.left)} left: SRPT keeps ${who} on the server, since ${fmt(size)} ≥ ${fmt(at.left)}.`;
  }
  return "";
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const readout = readoutText(s);
  const reset = s.control === "swap" ? `<button type="button" name="reset" disabled>Reset order</button>` : "";
  const foot = readout || reset ? `<div class="st-foot"><p class="st-readout" data-part="readout" aria-live="polite">${esc(readout)}</p>${reset}</div>` : "";
  return `<figure class="st st-${s.control}"${s.control === "none" ? " data-mdx-static" : ""} data-state="${esc(JSON.stringify(s))}">
<div class="st-chart" data-part="chart">${chartHtml(s, false)}</div>
${foot}
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
