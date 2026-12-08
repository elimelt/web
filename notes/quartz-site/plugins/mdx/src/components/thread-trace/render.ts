// Markup for the scheduler trace replay. The build renders the first step of
// the preset's first recording with the controls disabled; the client redraws
// the same parts from these functions.

import { esc } from "../../shared/format";
import {
  CPUS,
  describe,
  fmt,
  intervals,
  PRESETS,
  presetKey,
  RUNS,
  snapshot,
  steps,
  window,
  type Interval,
  type Run,
  type Scenario,
  type State,
} from "./model";

export interface Props {
  preset?: unknown;
}

export interface View {
  preset: string;
  mode: number;
  step: number;
}

const W = 640;
const GUTTER = 62;
const RIGHT = 14;
const ROW = 32;
const BAR = 18;
const TOP = 8;
const AXIS = 30;

const CAPTION =
  "Replays of recorded runs, from the kernel's sched_switch, sched_wakeup, fork and exit tracepoints on CPUs 2 and 3 of the 4-vCPU VM described under How this was measured. Life cycle: main creates three workers; each computes for 6 ms, reads an empty pipe, computes for 2 ms after main writes to the pipe, and exits. Ping-pong: two threads pass one byte back and forth three times over a pair of pipes, both on CPU 2 or one on each CPU; the axis spans the three round trips. Tracing adds work at every event, so traced times exceed the untraced ones in the table.";

export const scenario = (v: View): Scenario => PRESETS[v.preset].scenarios[v.mode];
export const runOf = (v: View): Run => RUNS[scenario(v).key];
export const scaleOf = (v: View): "ms" | "us" => scenario(v).scale;
export const stepsOf = (v: View): number[] => steps(runOf(v), scenario(v));

/** The event index the view's step stands for (-1 = before the first step). */
export function eventIndex(v: View): number {
  const st = stepsOf(v);
  return v.step === 0 ? st[0] - 1 : st[v.step - 1];
}

function niceStep(span: number, target: number): number {
  const raw = span / target;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

const FILL: Record<string, string> = {
  INIT: "tt-init",
  READY: "tt-ready",
  WAITING: "tt-wait",
};

const runClass = (cpu: number | null): string => (cpu === CPUS[0] ? "tt-run0" : "tt-run1");

/** Which legend entries the shown window uses. */
export function legendKeys(run: Run, a: number, b: number): string[] {
  const seen = new Set<string>();
  for (const iv of intervals(run)) {
    if (iv.to <= a || iv.from >= b || iv.to === iv.from) continue;
    seen.add(iv.state === "RUNNING" ? runClass(iv.cpu) : iv.state);
  }
  return ["tt-run0", "tt-run1", "INIT", "READY", "WAITING", "FINISHED"].filter((k) => seen.has(k));
}

const LEGEND: Record<string, string> = {
  "tt-run0": `Running on CPU ${CPUS[0]}`,
  "tt-run1": `Running on CPU ${CPUS[1]}`,
  INIT: "Init",
  READY: "Ready (in a run queue)",
  WAITING: "Waiting",
  FINISHED: "Finished",
};

export function legend(v: View): string {
  const run = runOf(v);
  const [a, b] = window(run, scenario(v));
  return legendKeys(run, a, b)
    .map((k) => {
      const sw = k === "FINISHED" ? "tt-sw tt-sw-fin" : `tt-sw ${FILL[k] ?? k}`;
      return `<span class="tt-key"><span class="${sw}"></span><span>${LEGEND[k]}</span></span>`;
    })
    .join("");
}

export function chartHeight(run: Run): number {
  return TOP + run.threads.length * ROW + AXIS;
}

/** The timeline: one row per thread, the part after the current event faded. */
export function chart(v: View): string {
  const run = runOf(v);
  const scale = scaleOf(v);
  const [a, b] = window(run, scenario(v));
  const ei = eventIndex(v);
  const now = ei < 0 ? a : run.events[ei].t;
  const x = (t: number) => GUTTER + ((Math.min(Math.max(t, a), b) - a) / (b - a || 1)) * (W - GUTTER - RIGHT);
  const rowY = new Map(run.threads.map((th, i) => [th, TOP + i * ROW]));
  const H = chartHeight(run);
  const parts: string[] = [];
  // axis
  const unit = scale === "ms" ? 1000 : 1;
  const span = (b - a) / unit;
  const step = niceStep(span, 5);
  const axisY = TOP + run.threads.length * ROW + 2;
  parts.push(`<line class="tt-axis" x1="${GUTTER}" x2="${W - RIGHT}" y1="${axisY}" y2="${axisY}"/>`);
  for (let k = 0; k * step <= span + 1e-9; k++) {
    const tx = x(a + k * step * unit);
    if (W - RIGHT - tx < 34 && k > 0) continue;
    const label = `${+(k * step).toFixed(3)}`;
    parts.push(`<line class="tt-tick" x1="${tx}" x2="${tx}" y1="${TOP - 2}" y2="${axisY + 4}"/>`);
    parts.push(`<text class="tt-num" x="${tx}" y="${axisY + 20}" text-anchor="middle">${label}</text>`);
  }
  parts.push(`<text class="tt-num tt-unit" x="${W - RIGHT}" y="${axisY + 20}" text-anchor="end">${scale === "ms" ? "ms" : "µs"}</text>`);
  // bars
  const bar = (iv: Interval, from: number, to: number, past: boolean): string => {
    const y = rowY.get(iv.th) ?? 0;
    const x0 = x(from);
    const w = Math.max(x(to) - x0, 0);
    if (w <= 0 && iv.state !== "INIT") return "";
    const cls = `${past ? "" : "tt-future "}`;
    if (iv.state === "FINISHED") {
      return `<line class="${cls}tt-fin" x1="${x0}" x2="${x0 + w}" y1="${y + BAR / 2}" y2="${y + BAR / 2}"/>`;
    }
    if (iv.state === "WAITING") {
      return `<rect class="${cls}tt-wait" x="${x0}" y="${y + BAR / 2 - 2}" width="${w}" height="4"/>`;
    }
    const fill = iv.state === "RUNNING" ? runClass(iv.cpu) : FILL[iv.state];
    return `<rect class="${cls}${fill}" x="${x0}" y="${y}" width="${Math.max(w, iv.state === "INIT" ? 1.5 : 0)}" height="${BAR}"/>`;
  };
  for (const iv of intervals(run)) {
    if (iv.to < a || iv.from > b) continue;
    if (iv.from < now) parts.push(bar(iv, iv.from, Math.min(iv.to, now), true));
    if (iv.to > now) parts.push(bar(iv, Math.max(iv.from, now), iv.to, false));
  }
  for (const th of run.threads) {
    parts.push(`<text class="tt-label" x="${GUTTER - 8}" y="${(rowY.get(th) ?? 0) + BAR / 2 + 5}" text-anchor="end">${esc(th)}</text>`);
  }
  const cx = x(now);
  parts.push(`<line class="tt-cursor" x1="${cx}" x2="${cx}" y1="${TOP - 4}" y2="${axisY}"/>`);
  return `<svg class="tt-chart" viewBox="0 0 ${W} ${H}" style="aspect-ratio: ${W} / ${H}" role="img" aria-label="${esc(ariaChart(v))}">${parts.join("")}</svg>`;
}

const STATE_NAME: Record<State, string> = {
  INIT: "init",
  READY: "ready",
  RUNNING: "running",
  WAITING: "waiting",
  FINISHED: "finished",
};

export function ariaChart(v: View): string {
  const run = runOf(v);
  const s = snapshot(run, eventIndex(v));
  const list = run.threads.map((th) => `${th} ${s.state[th] ? STATE_NAME[s.state[th] as State] : "not created"}`).join(", ");
  return `Timeline of ${run.threads.length} threads at ${fmt(s.t - window(run, scenario(v))[0], scaleOf(v))}: ${list}`;
}

const chip = (text: string, extra = ""): string => `<span class="tt-chip${extra}">${esc(text)}</span>`;

/** Where each thread is: on a CPU, in a run queue, waiting, or finished. */
export function panel(v: View): string {
  const run = runOf(v);
  const s = snapshot(run, eventIndex(v));
  const row = (label: string, body: string, cls = "") => `<div class="tt-row${cls}"><span class="tt-k">${label}</span><span class="tt-v">${body || '<span class="tt-none">none</span>'}</span></div>`;
  const cpuText = (c: number) => {
    const who = s.cpu[c];
    if (who === null || who === undefined) return '<span class="tt-none">not seen yet</span>';
    if (who === "idle") return '<span class="tt-none">idle task</span>';
    return run.threads.includes(who) ? chip(who, ` ${c === CPUS[0] ? "tt-c0" : "tt-c1"}`) : `<span class="tt-other">${esc(who)}</span>`;
  };
  const by = (st: State) => run.threads.filter((th) => s.state[th] === st);
  const queued = (c: number) => by("READY").filter((th) => s.queue[th] === c).map((th) => chip(th, " tt-cr")).join("");
  const waiting = by("WAITING").map((th) => chip(th, " tt-cw")).join("");
  const other = [...by("INIT").map((th) => chip(`${th} (init)`, " tt-ci")), ...by("FINISHED").map((th) => chip(th, " tt-cf"))].join("");
  return [
    row(`CPU ${CPUS[0]}`, cpuText(CPUS[0])),
    row(`CPU ${CPUS[1]}`, cpuText(CPUS[1])),
    row(`CPU ${CPUS[0]} queue`, queued(CPUS[0])),
    row(`CPU ${CPUS[1]} queue`, queued(CPUS[1])),
    row("Waiting", waiting, " tt-wide"),
    row("Init, finished", other, " tt-wide"),
  ].join("");
}

/** Which thread an event is mainly about, for the program-step line. */
function subject(run: Run, i: number): string | undefined {
  const e = run.events[i];
  if (e.k === "switch") return run.threads.includes(e.prev ?? "") ? e.prev : e.next;
  if (e.k === "new" || e.k === "wake") return run.threads.includes(e.by ?? "") ? e.by : e.th;
  return e.th;
}

export function eventText(v: View): { head: string; body: string; step: string } {
  const run = runOf(v);
  const scale = scaleOf(v);
  const [a] = window(run, scenario(v));
  const i = eventIndex(v);
  if (v.step === 0) {
    const s = snapshot(run, i);
    const list = run.threads.map((th) => `${th} ${s.state[th] ? STATE_NAME[s.state[th] as State] : "not yet created"}`).join(", ");
    return { head: `t = ${fmt(Math.max(s.t - a, 0), scale)}`, body: `Before the first event shown: ${list}.`, step: s.doing.main ? `main's last program step: ${s.doing.main}` : "" };
  }
  const e = run.events[i];
  const s = snapshot(run, i);
  const th = subject(run, i);
  const doing = th && s.doing[th] ? `${th}'s last program step: ${s.doing[th]}` : "";
  return { head: `t = ${fmt(e.t - a, scale)}, CPU ${e.c}`, body: describe(run, i, scale), step: doing };
}

export function stepLabel(v: View): string {
  return `${v.step} of ${stepsOf(v).length}`;
}

function modes(v: View): string {
  const sc = PRESETS[v.preset].scenarios;
  if (sc.length < 2) return "";
  const b = sc
    .map((s, i) => `<button type="button" name="mode-${i}" aria-pressed="${i === v.mode}" disabled>${esc(s.label)}</button>`)
    .join("");
  return `<div class="tt-modes" role="group" aria-label="Recording">${b}</div>`;
}

export function render(props: Props = {}): string {
  const v: View = { preset: presetKey(props.preset), mode: 0, step: 0 };
  const t = eventText(v);
  const n = stepsOf(v).length;
  return `<figure class="tt" data-preset="${v.preset}" aria-label="${esc(PRESETS[v.preset].label)}">
${modes(v)}<div data-part="chart">${chart(v)}</div>
<div class="tt-legend" data-part="legend">${legend(v)}</div>
<div class="tt-panel" data-part="panel">${panel(v)}</div>
<div class="tt-event" aria-live="polite"><p class="tt-head" data-part="head">${esc(t.head)}</p><p data-part="body">${esc(t.body)}</p><p class="tt-step" data-part="step">${esc(t.step)}</p></div>
<div class="tt-controls"><button type="button" name="prev" disabled>Back</button><label class="tt-slider"><span>Event <output name="step">${stepLabel(v)}</output></span><input type="range" name="step" min="0" max="${n}" value="0" step="1" aria-valuetext="Event 0 of ${n}" disabled></label><button type="button" name="next" disabled>Next</button></div>
<figcaption>${esc(CAPTION)}</figcaption>
</figure>`;
}
