// Markup for the straggler timeline. One simulated job on ten workers, one
// row per worker and a bar per task attempt. Once every task has started,
// the job stops each time a worker falls idle, and the reader launches
// copies of running tasks onto idle workers under a fixed budget. When the
// job ends, a table compares the reader's run with the four policies on the
// same job, and each row can be shown on the timeline. Each copy of the
// figure opens on one scenario (a slow node, noisy neighbors, or skewed
// input) so it can sit beside the paragraph about it.

import { esc, num } from "../../shared/format";
import {
  POLICIES,
  SCENARIOS,
  play,
  scenario,
  simulate,
  TICKS_PER_TASK,
  type Live,
  type Manual,
  type Play,
  type Policy,
  type Result,
  type Scenario,
  type Setup,
} from "./model";

export interface Props {
  scenario?: unknown;
  seed?: unknown;
  budget?: unknown;
  caption?: unknown;
}

export const W = 620;
export const W_NARROW = 360;
/** A chart narrower than this many pixels redraws with the narrow layout;
 * style.scss reserves the narrow drawing's height below the same width. */
export const NARROW_PX = 485;
export const BUDGET = 3;

export const LABELS: Record<Policy, string> = {
  none: "No speculation",
  backup: "Backup tasks",
  late: "LATE",
  hedge: "Hedge at p95",
};

export type View = "you" | Policy;

export interface Config {
  scenario: Scenario;
  seed: number;
  budget: number;
}

export function config(props: Props): Config {
  const sc = (SCENARIOS as readonly string[]).includes(String(props.scenario)) ? (props.scenario as Scenario) : "slow-node";
  const seed = Number.isFinite(Number(props.seed)) ? Math.floor(Number(props.seed)) : 1;
  const b = Number(props.budget);
  return { scenario: sc, seed, budget: Number.isFinite(b) && b >= 1 ? Math.floor(b) : BUDGET };
}

export interface Computed {
  setup: Setup;
  results: Record<Policy, Result>;
  horizon: number;
}

/** Runs every policy on the job, so the axis is fixed for every run shown. */
export function compute(cfg: Config): Computed {
  const setup = scenario(cfg.scenario, cfg.seed);
  const results = {} as Record<Policy, Result>;
  for (const p of POLICIES) results[p] = simulate(p, setup);
  const end = Math.max(...POLICIES.map((p) => results[p].makespan));
  return { setup, results, horizon: Math.ceil(end / TICKS_PER_TASK + 0.15) * TICKS_PER_TASK };
}

export const freshManual = (cfg: Config): Manual => ({ choices: new Map(), committed: new Set(), budget: cfg.budget, pause: true });

const tasksOf = (ticks: number): string => num(ticks / TICKS_PER_TASK, 2);
const f1 = (v: number): string => v.toFixed(1);
const pct = (a: Live): string => `${Math.floor((100 * a.done) / a.units)}%`;
const workerName = (setup: Setup, w: number): string => (setup.slow.includes(w) ? "the slow worker" : `worker ${w}`);

/** Workers that may take a copy of `task` at this pause. */
export function lanesFor(p: Play, task: number): number[] {
  const a = p.attempts.find((x) => x.task === task && x.running);
  return a ? p.free.filter((w) => w !== a.worker) : [];
}

export interface ChartOpts {
  width?: number;
  /** The reader's run while it is paused, with its idle lanes and running tasks. */
  live?: Play;
  interactive?: boolean;
  selected?: number | null;
  label: string;
}

/** The timeline of one run: its attempts, and while paused, the reader's choices. */
export function chart(c: Computed, attempts: (Live | Result["attempts"][number])[], finish: number | null, o: ChartOpts): string {
  const width = o.width ?? W;
  const narrow = width < 500;
  const LABEL = narrow ? 30 : 42;
  const RIGHT = narrow ? 8 : 12;
  const TOP = 18;
  const ROW = narrow ? 16 : 18;
  const n = c.setup.workers;
  const H = TOP + n * ROW + 26;
  const x = (t: number): number => LABEL + (Math.min(t, c.horizon) / c.horizon) * (width - LABEL - RIGHT);
  const live = o.live && o.live.paused ? o.live : null;
  const now = live?.now ?? null;
  const canCopy = !!live && live.copiesLeft > 0;
  const lanes = live && o.selected != null ? lanesFor(live, o.selected) : [];
  const yAxis = TOP + n * ROW;
  // The wide drawing carries the narrow one's proportions for style.scss.
  const reserve = narrow ? "" : ` style="--sgt-narrow:${W_NARROW} / ${TOP + n * 16 + 26}"`;
  const out: string[] = [`<svg viewBox="0 0 ${width} ${H}" class="sgt-svg"${reserve} role="group" aria-label="${esc(o.label)}">`];

  for (let w = 0; w < n; w++) {
    const y = TOP + w * ROW;
    const slow = c.setup.slow.includes(w);
    if (slow) out.push(`<rect class="sgt-slow" x="${LABEL}" y="${y}" width="${f1(width - LABEL - RIGHT)}" height="${ROW}"/>`);
    for (const [a, b] of c.setup.episodes[w] ?? []) {
      if (a >= c.horizon) continue;
      out.push(`<rect class="sgt-episode" x="${f1(x(a))}" y="${y}" width="${f1(x(b) - x(a))}" height="${ROW}"><title>contention episode on worker ${w}</title></rect>`);
    }
    out.push(`<text class="sgt-wlabel${slow ? " sgt-wslow" : ""}" x="${LABEL - 5}" y="${f1(y + ROW / 2 + 3.5)}" text-anchor="end">${slow ? "slow" : `w${w}`}</text>`);
  }

  // Idle lanes at a pause; with a task selected, the eligible ones take the copy.
  if (live && now !== null) {
    for (const w of live.free) {
      const y = TOP + w * ROW + 1;
      const target = lanes.includes(w);
      const attrs =
        target && o.interactive
          ? ` data-lane="${w}" tabindex="0" role="button" aria-label="${esc(`Launch the copy of task ${o.selected} on ${workerName(c.setup, w)}`)}"`
          : "";
      out.push(
        `<g class="sgt-idle${target ? " sgt-target" : ""}"${attrs}><rect x="${f1(x(now) + 1)}" y="${y}" width="${f1(width - RIGHT - x(now) - 1)}" height="${ROW - 2}" rx="3"/><text x="${f1(x(now) + 6)}" y="${f1(y + ROW / 2 + 2.5)}">${target ? "place copy here" : "idle"}</text></g>`,
      );
    }
  }

  for (const a of attempts) {
    const y = TOP + a.worker * ROW + 2;
    const running = "running" in a && a.running && now !== null;
    const cls = `sgt-bar ${a.spec ? "sgt-spec" : "sgt-orig"}${a.won || running ? "" : " sgt-killed"}`;
    const end = running ? now! : a.end;
    const what = running
      ? `${a.spec ? "Copy of task" : "Task"} ${a.task} on ${workerName(c.setup, a.worker)}, started at ${tasksOf(a.start)}, ${pct(a as Live)} done`
      : `${a.spec ? "Copy of task" : "Task"} ${a.task} on ${workerName(c.setup, a.worker)}, ${tasksOf(a.start)} to ${tasksOf(a.end)}${a.won ? "" : ", killed when its twin finished"}`;
    const bar = `<rect class="${cls}" x="${f1(x(a.start) + 0.6)}" y="${y}" width="${f1(Math.max(1, x(end) - x(a.start) - 1.2))}" height="${ROW - 4}" rx="2"><title>${esc(what)}</title></rect>`;
    if (!running) {
      out.push(bar);
      continue;
    }
    // A running attempt: its projected end at its progress rate so far.
    const l = a as Live;
    let proj = "";
    if (l.done > 0 && now! > l.start) {
      const pe = l.start + ((now! - l.start) * l.units) / l.done;
      const ym = f1(y + (ROW - 4) / 2);
      proj = `<line class="sgt-proj" x1="${f1(x(now!))}" x2="${f1(x(pe))}" y1="${ym}" y2="${ym}"/>${pe > c.horizon ? `<text class="sgt-more" x="${f1(width - RIGHT + 1)}" y="${f1(y + ROW / 2 + 1)}">›</text>` : ""}`;
    }
    const pick = canCopy && live!.candidates.includes(l.task) && lanesFor(live!, l.task).length > 0;
    const sel = o.selected === l.task;
    const attrs =
      pick && o.interactive
        ? ` data-task="${l.task}" tabindex="0" role="button" aria-pressed="${sel}" aria-label="${esc(`${what}${projText(l, now!)}. ${sel ? "Selected; press again to cancel" : "Copy this task"}`)}"`
        : "";
    out.push(`<g class="sgt-run${pick && o.interactive ? " sgt-pickable" : ""}${sel ? " sgt-sel" : ""}"${attrs}>${bar}${proj}</g>`);
  }

  out.push(`<line class="sgt-axis" x1="${LABEL}" x2="${width - RIGHT}" y1="${yAxis}" y2="${yAxis}"/>`);
  for (let t = 0; t <= c.horizon; t += TICKS_PER_TASK) {
    out.push(`<line class="sgt-tick" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${yAxis}" y2="${yAxis + 4}"/>`);
    out.push(`<text class="sgt-ticklabel" x="${f1(x(t))}" y="${yAxis + 15}" text-anchor="middle">${t / TICKS_PER_TASK}</text>`);
  }
  const marker = (t: number, cls: string, label: string | null) => {
    const xm = x(t);
    out.push(`<line class="${cls}" x1="${f1(xm)}" x2="${f1(xm)}" y1="${TOP - 4}" y2="${yAxis}"/>`);
    if (label === null) return;
    const anchor = xm > width - 90 ? "end" : "start";
    out.push(`<text class="sgt-donelabel" x="${f1(xm + (anchor === "end" ? -4 : 4))}" y="${TOP - 6}" text-anchor="${anchor}">${label}</text>`);
  };
  if (now !== null) marker(now, "sgt-now", `now ${tasksOf(now)}`);
  if (finish !== null) {
    if (finish !== c.results.none.makespan) marker(c.results.none.makespan, "sgt-ghost", null);
    marker(finish, "sgt-done", `done ${tasksOf(finish)}`);
  }
  out.push(`</svg>`);
  return out.join("");
}

const projText = (a: Live, now: number): string =>
  a.done > 0 && now > a.start ? `, projected to end at ${tasksOf(a.start + ((now - a.start) * a.units) / a.done)}` : "";

const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
const extraOf = (r: Result): string => `${((100 * (r.work - r.need)) / r.need).toFixed(1)}%`;

/** The sentence under the timeline: what the reader can do now, or how the job went. */
export function prompt(c: Computed, p: Play, budget: number, selected: number | null): string {
  if (p.result) {
    const r = p.result;
    return `The job finished at ${tasksOf(r.makespan)}, against ${tasksOf(c.results.none.makespan)} without copies. ${
      r.backups ? `${plural(r.backups, "copy", "copies")}, ${r.won} of which finished first, added ${extraOf(r)} work.` : "No copies were launched."
    }`;
  }
  const idle = p.free.map((w) => workerName(c.setup, w));
  const idleText = idle.length === 1 ? `${idle[0]} is idle` : `${idle.length} workers are idle`;
  if (selected != null) {
    const a = p.attempts.find((x) => x.task === selected && x.running);
    if (a) return `Task ${selected} is ${pct(a)} done after ${tasksOf(p.now - a.start)}. Choose an idle worker for its copy, or select the task again to cancel.`;
  }
  return `At ${tasksOf(p.now)} every task has started and ${idleText}. ${plural(p.copiesLeft, "copy", "copies")} of ${budget} left: select a running task, then an idle worker for its copy, or continue to the next completion.`;
}

/** The comparison table body: the reader's run and each policy, each a radio that shows it. */
export function compare(c: Computed, p: Play, view: View, enabled: boolean): string {
  const dis = enabled ? "" : " disabled";
  const row = (v: View, label: string, r: Result | null) =>
    `<tr${v === view ? ' class="sgt-shown"' : ""}><th scope="row"><label><input type="radio" name="view" value="${v}"${v === view ? " checked" : ""}${dis}> ${label}</label></th>${
      r
        ? `<td>${tasksOf(r.makespan)}</td><td>${r.backups}${r.backups ? ` (${r.won} won)` : ""}</td><td>${extraOf(r)}</td>`
        : `<td>–</td><td>–</td><td>–</td>`
    }</tr>`;
  return [row("you", "Your copies", p.result), ...POLICIES.map((q) => row(q, LABELS[q], c.results[q]))].join("");
}

/** The timeline for a view: the reader's run (live or finished) or one policy's run. */
export function viewChart(c: Computed, p: Play, view: View, width: number, interactive: boolean, selected: number | null): string {
  const n = c.setup.sizes.length;
  const head = `One job of ${n} tasks on ${c.setup.workers} workers`;
  if (view !== "you") {
    const r = c.results[view];
    return chart(c, r.attempts, r.makespan, { width, label: `${head} under ${LABELS[view]}: it finishes at ${tasksOf(r.makespan)} task durations` });
  }
  if (p.result) {
    return chart(c, p.result.attempts, p.result.makespan, { width, label: `${head} with your copies: it finishes at ${tasksOf(p.result.makespan)} task durations` });
  }
  return chart(c, p.attempts, null, {
    width,
    live: p,
    interactive,
    selected,
    label: `${head}, stopped at ${tasksOf(p.now)} task durations with ${plural(p.free.length, "idle worker", "idle workers")}`,
  });
}

export function render(props: Props): string {
  const cfg = config(props);
  const c = compute(cfg);
  const p = play(c.setup, freshManual(cfg));
  const caption =
    typeof props.caption === "string"
      ? props.caption
      : `Simulation of one job of ${c.setup.sizes.length} tasks on ${c.setup.workers} single-slot workers, in units of a nominal task's duration. A dashed line extends each running task to the end its progress rate so far projects. A copy restarts the task from zero; whichever attempt finishes first wins and the other is killed.`;
  return `<figure class="sgt" data-scenario="${cfg.scenario}" data-seed="${cfg.seed}" data-budget="${cfg.budget}">
<div class="sgt-chart" data-part="chart">${viewChart(c, p, "you", W, false, null)}</div>
<div class="sgt-turn"><p class="sgt-prompt" data-part="prompt" aria-live="polite">${esc(prompt(c, p, cfg.budget, null))}</p>
<span class="sgt-act"><button type="button" name="go" disabled>Continue</button><button type="button" name="finish" disabled>Run to the end</button><button type="button" name="restart" disabled>Start over</button></span></div>
<div class="sgt-legend" aria-hidden="true"><span><i class="sgt-sw sgt-sw-orig"></i>task</span><span><i class="sgt-sw sgt-sw-spec"></i>copy</span><span><i class="sgt-sw sgt-sw-killed"></i>killed attempt</span><span><i class="sgt-sw sgt-sw-proj"></i>projected end</span><span><i class="sgt-sw sgt-sw-slow"></i>worker slowed</span><span><i class="sgt-sw sgt-sw-ghost"></i>finish without copies</span></div>
<form class="sgt-cmp" aria-label="Compare runs">
<table><thead><tr><th scope="col">Run shown</th><th scope="col">Job time</th><th scope="col">Copies</th><th scope="col">Extra work</th></tr></thead>
<tbody data-part="compare">${compare(c, p, "you", false)}</tbody></table>
</form>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
