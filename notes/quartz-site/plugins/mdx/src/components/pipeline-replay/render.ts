// Markup for the pipeline replay figure: one schedule at a time, one lane per
// rank with that rank's recorded compute actions on a shared time axis
// (forward, backward for inputs, backward for weights, full backward), the
// blocked send/receive waits under them, and a table that sets the measured
// idle fraction, makespan and peak in-flight activations beside the
// equal-cost replay and the closed form. The build renders the finished
// figure; client.ts switches schedule and view.

import { esc, num } from "../../shared/format";
import { byId, closedIdle, STARTUP_BOUND, closedPeak, metrics, SCHEDULES, stagesOf, unitSim, type Ev, type Lane, type Sched } from "./model";

export type View = "recorded" | "sim";

export interface Props {
  schedule?: string;
  view?: string;
  caption?: string;
}

export interface State {
  id: string;
  view: View;
}

export function stateFrom(props: Props): State {
  const id = SCHEDULES.some((s) => s.id === props.schedule) ? (props.schedule as string) : "1f1b";
  return { id, view: props.view === "sim" ? "sim" : "recorded" };
}

const KIND_NAME: Record<string, string> = { F: "Forward", I: "Backward for inputs", W: "Backward for weights", B: "Full backward" };

const PLACEMENT: Record<string, string> = {
  gpipe: "one stage of 4 blocks per rank; all forwards, then all backwards",
  "1f1b": "one stage of 4 blocks per rank; p − i warm-up forwards on rank i, then one forward per backward",
  zb1p: "one stage per rank; backward split into I and W, with W deferred into the cool-down (ScheduleInterleavedZeroBubble with one stage per rank)",
  interleaved: "two stages of 2 blocks per rank, looped (rank r holds stages r and r + 4); depth first",
  loopedbfs: "two stages per rank, looped; every microbatch through the earlier local stage first (breadth first)",
  interleavedzb: "two stages per rank, looped; I and W split, W filling the bubbles",
  zbv: "two stages per rank in a V (rank r holds stages r and 7 − r); I and W split",
  dualpipev: "two stages per rank in a V; forward of one stage paired with backward of the other",
};

const pct = (x: number) => `${num(x * 100, 1)}%`;
const fmt = (x: number) => (Math.abs(x - Math.round(x)) < 1e-9 ? String(Math.round(x)) : num(x, 1));

function lanesFor(s: Sched, view: View): { lanes: Lane[]; unit: string } {
  if (view === "sim") return { lanes: unitSim(s).lanes, unit: "chunk forwards" };
  return { lanes: s.lanes, unit: "ms" };
}

function segTitle(s: Sched, e: Ev, unit: string): string {
  const [k, stage, mb, a, b] = e;
  const u = unit === "ms" ? " ms" : "";
  return `${KIND_NAME[k]} of microbatch ${mb + 1} on stage ${stage}, ${num(a, 1)} to ${num(b, 1)}${u}`;
}

export function chartHtml(st: State): string {
  const s = byId(st.id);
  const { lanes, unit } = lanesFor(s, st.view);
  const met = metrics(lanes, s.v);
  const horizon = met.t1 > 0 ? met.t1 : 1;
  const pos = (t: number) => `${((t / horizon) * 100).toFixed(3)}%`;
  const rows: string[] = [];
  lanes.forEach((lane, r) => {
    const mine = stagesOf(s, r);
    const segs = lane.ev
      .map((e) => {
        const [k, stage, mb, a, b] = e;
        const w = (b - a) / horizon;
        const chunk = Math.max(0, mine.indexOf(stage));
        const label = w >= 0.022 ? String(mb + 1) : "";
        return `<span class="pr-seg pr-${k} pr-k${chunk}" style="left:${pos(a)};width:${pos(b - a)}" title="${esc(segTitle(s, e, unit))}">${label}</span>`;
      })
      .join("");
    const waits = lane.waits
      .map(([a, b]) => `<span class="pr-wait" style="left:${pos(a)};width:${pos(b - a)}" title="${esc(`blocked in a send or receive wait, ${num(b - a, 1)} ms`)}"></span>`)
      .join("");
    rows.push(
      `<div class="pr-row"><span class="pr-name">Rank ${r}<small>stage${mine.length > 1 ? "s" : ""} ${mine.join(", ")}</small></span><div class="pr-track">${segs}${waits}</div><span class="pr-stat" title="peak microbatches in flight">${fmt(met.peak[r])}</span></div>`,
    );
  });
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500];
  const step = steps.find((x) => horizon / x <= 8) ?? 1000;
  const ticks: string[] = [];
  for (let t = 0; t <= horizon + 1e-9; t += step) ticks.push(`<span style="left:${pos(t)}">${t}</span>`);
  rows.push(`<div class="pr-row pr-axis"><span class="pr-name">${unit}</span><div class="pr-track">${ticks.join("")}</div><span class="pr-stat"></span></div>`);
  return rows.join("");
}

export function headHtml(st: State): string {
  const s = byId(st.id);
  const what = st.view === "sim" ? "Simulated with equal costs (F = I = W per chunk) and no communication" : "Recorded step";
  return `<strong>${esc(s.name)}</strong>, p = ${s.p}, m = ${s.m}${s.v > 1 ? `, v = ${s.v}` : ""}: ${esc(PLACEMENT[s.id] ?? "")}. ${what}.`;
}

export function statsHtml(st: State): string {
  const s = byId(st.id);
  const rec = metrics(s.lanes, s.v);
  const sim = unitSim(s).metrics;
  const cIdle = closedIdle(s.id, s.p, s.m, s.v);
  const cPeak = Array.from({ length: s.p }, (_, i) => closedPeak(s.id, s.p, s.m, s.v, i));
  const peaks = (xs: (number | null)[]) => (xs.every((x) => x !== null) ? xs.map((x) => fmt(x as number)).join(", ") : "not published");
  return `<table class="pr-table"><thead><tr><th></th><th>Idle, mean of ranks</th><th>Peak in flight, ranks 0 to 3</th><th>Makespan</th></tr></thead><tbody>
<tr><th>Recorded</th><td>${pct(rec.idleMean)}</td><td>${peaks(rec.peak)}</td><td>${num(rec.span, 0)} ms</td></tr>
<tr><th>Equal costs</th><td>${pct(sim.idleMean)}</td><td>${peaks(sim.peak)}</td><td>${fmt(sim.span)} chunk F</td></tr>
<tr><th>Closed form</th><td>${cIdle === null ? "not published" : pct(cIdle)}${STARTUP_BOUND.has(s.id) ? "<sup>*</sup>" : ""}</td><td>${peaks(cPeak)}</td><td></td></tr>
</tbody></table>${STARTUP_BOUND.has(s.id) ? `<p class="pr-note"><sup>*</sup>Start-up bound (p − 1) t<sub>F</sub> / v for one step. The paper's value, 0, assumes the optimizer step no longer synchronises the ranks.</p>` : ""}`;
}

export function controlsHtml(st: State, interactive: boolean): string {
  const dis = interactive ? "" : " disabled";
  const pick = SCHEDULES.map(
    (s) => `<button type="button" name="s-${s.id}" aria-pressed="${s.id === st.id}"${dis}>${esc(s.name)}</button>`,
  ).join("");
  const view = (["recorded", "sim"] as const)
    .map((v) => `<button type="button" name="view-${v}" aria-pressed="${st.view === v}"${dis}>${v === "recorded" ? "Recorded" : "Equal-cost replay"}</button>`)
    .join("");
  return `<div class="pr-pick" role="group" aria-label="Schedule">${pick}</div><div class="pr-view" role="group" aria-label="View">${view}</div>`;
}

export function render(props: Props): string {
  const st = stateFrom(props);
  return `<figure class="pr" data-schedule="${esc(st.id)}" data-view="${st.view}">
<div class="pr-controls" data-part="controls">${controlsHtml(st, false)}</div>
<p class="pr-head" data-part="head">${headHtml(st)}</p>
<div class="pr-legend" aria-hidden="true"><span class="pr-key pr-F"></span>F forward <span class="pr-key pr-I"></span>I backward for inputs <span class="pr-key pr-W"></span>W backward for weights <span class="pr-key pr-B"></span>B full backward <span class="pr-key pr-gap"></span>idle <span class="pr-key pr-waitkey"></span>blocked in send/receive. Numbers are microbatches; lighter shades are a rank's second stage; the right column is the peak number of microbatches whose activations the rank holds.</div>
<div class="pr-chart" data-part="chart">${chartHtml(st)}</div>
<div class="pr-stats" data-part="stats">${statsHtml(st)}</div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
