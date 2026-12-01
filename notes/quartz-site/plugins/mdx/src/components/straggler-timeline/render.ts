// Markup for the straggler timeline: one simulated job on ten workers, one row
// per worker, a bar per task attempt, under the speculation policy the reader
// picks. Each copy of the figure opens on one scenario (a slow node, noisy
// neighbors, or skewed input) so it can sit beside the paragraph about it.

import { esc, num } from "../../shared/format";
import { POLICIES, SCENARIOS, scenario, simulate, TICKS_PER_TASK, type Policy, type Result, type Scenario, type Setup } from "./model";

export interface Props {
  scenario?: unknown;
  policy?: unknown;
  seed?: unknown;
  caption?: unknown;
}

export interface State {
  scenario: Scenario;
  policy: Policy;
  seed: number;
}

export const W = 620;
export const W_NARROW = 360;
/** Figures narrower than this many pixels redraw with the narrow layout. */
export const NARROW_PX = 520;

export const LABELS: Record<Policy, string> = {
  none: "No speculation",
  backup: "Backup tasks",
  late: "LATE",
  hedge: "Hedge at p95",
};

export function initialState(props: Props): State {
  const sc = (SCENARIOS as readonly string[]).includes(String(props.scenario)) ? (props.scenario as Scenario) : "slow-node";
  const pol = (POLICIES as readonly string[]).includes(String(props.policy)) ? (props.policy as Policy) : "none";
  const seed = Number.isFinite(Number(props.seed)) ? Math.floor(Number(props.seed)) : 1;
  return { scenario: sc, policy: pol, seed };
}

export interface Computed {
  setup: Setup;
  results: Record<Policy, Result>;
  horizon: number;
}

/** Runs every policy on the state's job, so the axis is fixed across policies. */
export function compute(s: State): Computed {
  const setup = scenario(s.scenario, s.seed);
  const results = {} as Record<Policy, Result>;
  for (const p of POLICIES) results[p] = simulate(p, setup);
  const end = Math.max(...POLICIES.map((p) => results[p].makespan));
  return { setup, results, horizon: Math.ceil(end / TICKS_PER_TASK + 0.15) * TICKS_PER_TASK };
}

const tasksOf = (ticks: number): string => num(ticks / TICKS_PER_TASK, 2);
const f1 = (v: number): string => v.toFixed(1);

export function chart(s: State, c: Computed, width: number = W): string {
  const narrow = width < 500;
  const LABEL = narrow ? 30 : 42;
  const RIGHT = narrow ? 8 : 12;
  const TOP = 18;
  const ROW = narrow ? 15 : 17;
  const n = c.setup.workers;
  const H = TOP + n * ROW + 26;
  const x = (t: number): number => LABEL + (t / c.horizon) * (width - LABEL - RIGHT);
  const res = c.results[s.policy];
  const base = c.results.none;
  const out: string[] = [
    `<svg viewBox="0 0 ${width} ${H}" class="sgt-svg" role="img" aria-label="${esc(
      `Timeline of one job of ${c.setup.sizes.length} tasks on ${n} workers under ${LABELS[s.policy]}: the job finishes at ${tasksOf(res.makespan)} nominal task durations`,
    )}">`,
  ];
  for (let w = 0; w < n; w++) {
    const y = TOP + w * ROW;
    const slow = c.setup.slow.includes(w);
    if (slow) out.push(`<rect class="sgt-slow" x="${LABEL}" y="${y}" width="${f1(width - LABEL - RIGHT)}" height="${ROW}"/>`);
    for (const [a, b] of c.setup.episodes[w] ?? []) {
      if (a >= c.horizon) continue;
      out.push(`<rect class="sgt-episode" x="${f1(x(a))}" y="${y}" width="${f1(x(Math.min(b, c.horizon)) - x(a))}" height="${ROW}"><title>contention episode on worker ${w}</title></rect>`);
    }
    out.push(`<text class="sgt-wlabel${slow ? " sgt-wslow" : ""}" x="${LABEL - 5}" y="${f1(y + ROW / 2 + 3.5)}" text-anchor="end">${slow ? "slow" : `w${w}`}</text>`);
  }
  for (const a of res.attempts) {
    const y = TOP + a.worker * ROW + 2;
    const cls = `sgt-bar ${a.spec ? "sgt-spec" : "sgt-orig"}${a.won ? "" : " sgt-killed"}`;
    const what = `${a.spec ? "Backup of task" : "Task"} ${a.task} on ${c.setup.slow.includes(a.worker) ? "the slow worker" : `worker ${a.worker}`}, ${tasksOf(a.start)} to ${tasksOf(a.end)}${
      a.won ? "" : ", killed when its twin finished"
    }`;
    out.push(`<rect class="${cls}" x="${f1(x(a.start) + 0.6)}" y="${y}" width="${f1(Math.max(1, x(a.end) - x(a.start) - 1.2))}" height="${ROW - 4}" rx="2"><title>${esc(what)}</title></rect>`);
  }
  // Axis in nominal task durations.
  const yAxis = TOP + n * ROW;
  out.push(`<line class="sgt-axis" x1="${LABEL}" x2="${width - RIGHT}" y1="${yAxis}" y2="${yAxis}"/>`);
  for (let t = 0; t <= c.horizon; t += TICKS_PER_TASK) {
    out.push(`<line class="sgt-tick" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${yAxis}" y2="${yAxis + 4}"/>`);
    out.push(`<text class="sgt-ticklabel" x="${f1(x(t))}" y="${yAxis + 15}" text-anchor="middle">${t / TICKS_PER_TASK}</text>`);
  }
  // The no-speculation finish as a reference, then this policy's finish.
  if (s.policy !== "none" && base.makespan !== res.makespan) {
    out.push(`<line class="sgt-ghost" x1="${f1(x(base.makespan))}" x2="${f1(x(base.makespan))}" y1="${TOP - 4}" y2="${yAxis}"/>`);
  }
  const xm = x(res.makespan);
  out.push(`<line class="sgt-done" x1="${f1(xm)}" x2="${f1(xm)}" y1="${TOP - 4}" y2="${yAxis}"/>`);
  const anchor = xm > width - 90 ? "end" : "start";
  out.push(`<text class="sgt-donelabel" x="${f1(xm + (anchor === "end" ? -4 : 4))}" y="${TOP - 6}" text-anchor="${anchor}">done ${tasksOf(res.makespan)}</text>`);
  out.push(`</svg>`);
  return out.join("");
}

export function stats(s: State, c: Computed): string {
  const res = c.results[s.policy];
  const base = c.results.none;
  const extra = (res.work - res.need) / res.need;
  const delta = (res.makespan - base.makespan) / base.makespan;
  const vs = s.policy === "none" ? "" : ` <span class="sgt-vs">(${delta === 0 ? "same as" : `${delta < 0 ? "−" : "+"}${Math.abs(delta * 100).toFixed(0)}% vs.`} none)</span>`;
  return [
    `<div><span class="sgt-k">Job time</span><span class="sgt-v">${tasksOf(res.makespan)}${vs}</span></div>`,
    `<div><span class="sgt-k">Backups</span><span class="sgt-v">${res.backups} launched, ${res.won} finished first</span></div>`,
    `<div><span class="sgt-k">Extra work</span><span class="sgt-v">${(extra * 100).toFixed(1)}%</span></div>`,
  ].join("");
}

function buttons(s: State, interactive: boolean): string {
  const dis = interactive ? "" : " disabled";
  return POLICIES.map(
    (p) => `<button type="button" name="policy-${p}" data-policy="${p}" aria-pressed="${p === s.policy}"${dis}>${LABELS[p]}</button>`,
  ).join("");
}

export function render(props: Props): string {
  const s = initialState(props);
  const c = compute(s);
  const caption =
    typeof props.caption === "string"
      ? props.caption
      : `Simulation of one job of ${c.setup.sizes.length} tasks on ${c.setup.workers} single-slot workers, in units of a nominal task's duration. "New job" draws another job from the same scenario.`;
  return `<figure class="sgt" data-state="${esc(JSON.stringify(s))}">
<div class="sgt-controls" role="group" aria-label="Speculation policy">${buttons(s, false)}<button type="button" name="reroll" class="sgt-reroll" disabled>New job</button></div>
<div class="sgt-chart" data-part="chart">${chart(s, c)}</div>
<div class="sgt-legend" aria-hidden="true"><span><i class="sgt-sw sgt-sw-orig"></i>task</span><span><i class="sgt-sw sgt-sw-spec"></i>backup copy</span><span><i class="sgt-sw sgt-sw-killed"></i>killed copy</span><span><i class="sgt-sw sgt-sw-slow"></i>worker slowed</span><span><i class="sgt-sw sgt-sw-ghost"></i>finish without speculation</span></div>
<div class="sgt-stats" data-part="stats" aria-live="polite">${stats(s, c)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
