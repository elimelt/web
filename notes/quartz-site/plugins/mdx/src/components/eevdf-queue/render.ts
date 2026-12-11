// Markup for the EEVDF figure: two CPU-bound tasks and a periodic probe on one
// CPU, simulated with the pick rules of Linux 6.18. The reader picks the
// probe's requested slice and how much CPU each of its wakeups needs. The top
// panel shows who ran around one wakeup; the middle panel shows the run queue
// in virtual time at that wakeup, which is why the probe did or did not get the
// CPU; the bottom panel compares the probe's wakeup latency over 60 simulated
// seconds with the same experiment on a real 6.18 kernel.

import { esc, num } from "../../shared/format";
import { MEASURED, GRID } from "./data";
import { TICK, probeSpecs, quantile, simulate, type Result, type TaskSpec, type WakeRec } from "./model";

export interface Props {
  /** Probe's requested slice in µs; 0 is the default base slice (2.1 ms). */
  slice?: number | string;
  /** CPU time per probe wakeup, µs. */
  work?: number | string;
  caption?: string;
}

export interface State {
  slice: number;
  work: number;
  /** Index into the shown run's probe wakeups. */
  wake: number;
}

export const SLICES = [100, 500, 1000, 0, 8000];
export const WORKS = [50, 500, 2000];
/** Probe wakeups offered on the slider (the first seconds of the shown run). */
export const SHOWN = 300;
const SECONDS = 20;
const SEEDS = 3;

const W = 640;
const LEFT = 58;
const RIGHT = 10;
const NAMES = ["hog A", "hog B", "probe"];
const CLS = ["eq-a", "eq-b", "eq-p"];

const ms = (us: number, d = 1): string => `${num(us / 1000, d)} ms`;

export interface Run {
  shown: Result;
  specs: TaskSpec[];
  /** Probe wakeups of the shown run, in order, with their latency. */
  wakes: (WakeRec & { lat: number })[];
  /** Probe latencies of all seeds, sorted. */
  lat: number[];
}

const cache = new Map<string, Run>();

/** Simulates the experiment for one slice and work, SEEDS runs of SECONDS each; cached. */
export function runFor(slice: number, work: number): Run {
  const key = `${slice}-${work}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let lat: number[] = [];
  let shown: Result | null = null;
  let specs: TaskSpec[] = [];
  for (let seed = 0; seed < SEEDS; seed++) {
    const p = probeSpecs(slice, work, SECONDS, seed);
    const r = simulate(p.specs, SECONDS * 1e6 + 20000, p.tick0, seed === 0);
    lat = lat.concat(r.lat[2]);
    if (seed === 0) { shown = r; specs = p.specs; }
  }
  lat.sort((a, b) => a - b);
  const s = shown as Result;
  const byRelease = new Map<number, number>();
  s.latAt[2].forEach((t, i) => byRelease.set(t, s.lat[2][i]));
  const wakes = s.wakes.filter((w) => w.task === 2 && w.reason !== "idle").slice(0, SHOWN).map((w) => ({ ...w, lat: byRelease.get(w.t) ?? 0 }));
  const run = { shown: s, specs, wakes, lat };
  cache.set(key, run);
  return run;
}

export function stateFrom(props: Props): State {
  const slice = SLICES.includes(Number(props.slice)) ? Number(props.slice) : 0;
  const work = WORKS.includes(Number(props.work)) ? Number(props.work) : 500;
  return { slice, work, wake: firstLate(runFor(slice, work)) };
}

/** The first shown wakeup the probe waited at, or the first wakeup. */
export function firstLate(r: Run, from = -1): number {
  for (let i = from + 1; i < r.wakes.length; i++) if (r.wakes[i].reason !== "picked") return i;
  for (let i = 0; i <= from && i < r.wakes.length; i++) if (r.wakes[i].reason !== "picked") return i;
  return Math.max(0, Math.min(from, r.wakes.length - 1));
}

// timeline -------------------------------------------------------------------

export function timelineHtml(s: State): string {
  const r = runFor(s.slice, s.work);
  const wk = r.wakes[s.wake];
  const t0 = wk.t - 6000, t1 = wk.t + 18000;
  const x = (t: number) => LEFT + ((W - LEFT - RIGHT) * (t - t0)) / (t1 - t0);
  // label rows sit below the lanes, one line each, so a phone's larger text does not collide
  const ROW = 22, top = 16;
  const H = top + 3 * ROW + 38;
  const p: string[] = [];
  // the model's ticks fall at tick0 + k * TICK
  const tick0 = probeSpecs(s.slice, s.work, SECONDS, 0).tick0;
  for (let tk = tick0 + Math.ceil((t0 - tick0) / TICK) * TICK; tk <= t1; tk += TICK) {
    p.push(`<line class="eq-tick" x1="${x(tk).toFixed(1)}" x2="${x(tk).toFixed(1)}" y1="${top - 4}" y2="${top + 3 * ROW + 2}"/>`);
    p.push(`<text class="eq-ticklabel" x="${x(tk).toFixed(1)}" y="${top + 3 * ROW + 16}">tick</text>`);
  }
  NAMES.forEach((n, i) => {
    const y = top + i * ROW;
    p.push(`<text class="eq-rowlabel" x="${LEFT - 8}" y="${y + ROW / 2 - 1}">${n}</text>`);
    p.push(`<line class="eq-guide" x1="${LEFT}" x2="${W - RIGHT}" y1="${y + ROW / 2 - 1}" y2="${y + ROW / 2 - 1}"/>`);
  });
  for (const [i, a, b] of r.shown.runs) {
    if (b < t0 || a > t1) continue;
    const xa = x(Math.max(a, t0)), xb = x(Math.min(b, t1));
    p.push(`<rect class="eq-run ${CLS[i]}" x="${xa.toFixed(1)}" y="${top + i * ROW + 2}" width="${Math.max(0.8, xb - xa).toFixed(1)}" height="${ROW - 6}"/>`);
  }
  // releases of the probe in the window, and the selected one's wait
  for (const w of r.wakes) {
    if (w.t < t0 || w.t > t1) continue;
    const sel = w === wk;
    const yy = top + 2 * ROW;
    if (w.lat > 0) p.push(`<rect class="eq-wait${sel ? "" : " eq-dim"}" x="${x(w.t).toFixed(1)}" y="${yy + 6}" width="${(x(w.t + w.lat) - x(w.t)).toFixed(1)}" height="${ROW - 14}"/>`);
    p.push(`<path class="eq-release${sel ? " eq-sel" : ""}" d="M${x(w.t).toFixed(1)} ${yy - 1} l-4.5 -7 h9 z"/>`);
  }
  p.push(`<text class="eq-axis" x="${x(t0).toFixed(1)}" y="${H - 1}">${ms(t0 - wk.t, 0)}</text>`);
  p.push(`<text class="eq-axis eq-end" x="${x(t1).toFixed(1)}" y="${H - 1}">+${ms(t1 - wk.t, 0)} from the wakeup</text>`);
  return `<svg class="eq-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Which task ran in the 24 ms around probe wakeup ${s.wake + 1}">${p.join("")}</svg>`;
}

// the run queue in virtual time at the wakeup -----------------------------------

export function queueHtml(s: State): string {
  const r = runFor(s.slice, s.work);
  const wk = r.wakes[s.wake];
  // virtual time relative to V, in ms of a nice-0 task's service
  const lo = -6000, hi = 10000;
  const x = (v: number) => LEFT + ((W - LEFT - RIGHT) * (Math.min(hi, Math.max(lo, v - wk.V)) - lo)) / (hi - lo);
  const ROW = 24, top = 28;
  const H = top + 3 * ROW + 40;
  const p: string[] = [];
  p.push(`<rect class="eq-elig" x="${x(lo + wk.V).toFixed(1)}" y="${top - 6}" width="${(x(wk.V) - x(lo + wk.V)).toFixed(1)}" height="${3 * ROW + 6}"/>`);
  p.push(`<text class="eq-eliglabel" x="${(x(wk.V) - 6).toFixed(1)}" y="${top - 11}">eligible (v ≤ V)</text>`);
  for (let g = lo; g <= hi; g += 2000) {
    p.push(`<line class="eq-grid" x1="${x(g + wk.V).toFixed(1)}" x2="${x(g + wk.V).toFixed(1)}" y1="${top - 6}" y2="${top + 3 * ROW}"/>`);
    p.push(`<text class="eq-axis eq-mid" x="${x(g + wk.V).toFixed(1)}" y="${top + 3 * ROW + 16}">${g === 0 ? "V" : `${g > 0 ? "+" : "−"}${Math.abs(g / 1000)}`}</text>`);
  }
  p.push(`<line class="eq-V" x1="${x(wk.V).toFixed(1)}" x2="${x(wk.V).toFixed(1)}" y1="${top - 6}" y2="${top + 3 * ROW}"/>`);
  wk.e.forEach((e, i) => {
    const y = top + i * ROW + ROW / 2;
    const running = wk.curr === i;
    p.push(`<text class="eq-rowlabel${running ? " eq-running" : ""}" x="${LEFT - 8}" y="${y}">${NAMES[i]}${running ? " ▸" : ""}</text>`);
    if (!e.onRq) return;
    const xa = x(e.v), xb = x(e.deadline);
    p.push(`<rect class="eq-req ${CLS[i]}" x="${Math.min(xa, xb).toFixed(1)}" y="${(y - 5).toFixed(1)}" width="${Math.max(1, Math.abs(xb - xa)).toFixed(1)}" height="10"/>`);
    p.push(`<circle class="eq-v ${e.eligible ? "" : "eq-inel"}" cx="${xa.toFixed(1)}" cy="${y.toFixed(1)}" r="4"/>`);
    p.push(`<line class="eq-dl" x1="${xb.toFixed(1)}" x2="${xb.toFixed(1)}" y1="${(y - 8).toFixed(1)}" y2="${(y + 8).toFixed(1)}"/>`);
    if (running && wk.vprot !== null && wk.vprot > e.v) {
      p.push(`<line class="eq-prot" x1="${x(wk.vprot).toFixed(1)}" x2="${x(wk.vprot).toFixed(1)}" y1="${(y - 8).toFixed(1)}" y2="${(y + 8).toFixed(1)}"/>`);
    }
  });
  p.push(`<text class="eq-axis eq-end" x="${W - RIGHT}" y="${H - 2}">virtual time relative to V, ms</text>`);
  return `<svg class="eq-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Each task's virtual runtime and virtual deadline at the wakeup">${p.join("")}</svg>`;
}

export function reasonHtml(s: State): string {
  const r = runFor(s.slice, s.work);
  const wk = r.wakes[s.wake];
  const c = wk.curr === null ? "" : NAMES[wk.curr];
  const other = wk.curr === 0 ? "hog B" : "hog A";
  const text: Record<string, string> = {
    picked: `The probe is eligible and its deadline is the earliest, so it preempts ${c} at once.`,
    protected: `${c} is still inside its protected run (it may run to its deadline or to the protection mark), so the wakeup does not preempt it. The probe waits ${ms(wk.lat, 2)}, until a tick finds the protection used up.`,
    "curr-earlier": `The probe is eligible, but ${c}, still running, is eligible too and its deadline is earlier, so it keeps the CPU. The probe waits ${ms(wk.lat, 2)}, until a tick.`,
    "other-earlier": `The probe is eligible, but ${other}, which is waiting, has an earlier deadline, so it runs first. The probe waits ${ms(wk.lat, 2)}.`,
    ineligible: `The probe's virtual runtime is past V (negative lag), so it is not eligible yet. It waits ${ms(wk.lat, 2)}.`,
  };
  return `<p><span class="eq-n">Wakeup ${s.wake + 1}.</span> ${esc(text[wk.reason] ?? "")}</p>`;
}

// latency distribution ---------------------------------------------------------

/** Fraction of latencies above each grid point. */
export function ccdf(sorted: number[], grid: number[]): number[] {
  let j = 0;
  return grid.map((g) => {
    while (j < sorted.length && sorted[j] <= g) j++;
    return (sorted.length - j) / sorted.length;
  });
}

export const keyOf = (s: { slice: number; work: number }) => `${s.slice}-${s.work}`;

export function plotHtml(s: State): string {
  const r = runFor(s.slice, s.work);
  const m = MEASURED[keyOf(s)];
  const H = 212, L = LEFT, R = RIGHT, T = 10, B = 44;
  const xmax = GRID[GRID.length - 1];
  const x = (v: number) => L + ((W - L - R) * v) / xmax;
  const y = (f: number) => T + ((H - T - B) * -Math.log10(Math.max(f, 1e-3))) / 3;
  const path = (ys: number[]) => {
    let out = "";
    ys.forEach((f, i) => { if (f > 0) out += `${out ? "L" : "M"}${x(GRID[i]).toFixed(1)} ${y(f).toFixed(1)}`; });
    return out;
  };
  const g: string[] = [];
  for (let v = 0; v <= xmax; v += 2000) g.push(`<line class="eq-grid" x1="${x(v)}" x2="${x(v)}" y1="${T}" y2="${H - B}"/><text class="eq-axis eq-mid" x="${x(v)}" y="${H - B + 17}">${v / 1000}</text>`);
  for (const e of [0, -1, -2, -3]) g.push(`<line class="eq-grid" x1="${L}" x2="${W - R}" y1="${y(10 ** e)}" y2="${y(10 ** e)}"/><text class="eq-axis eq-endy" x="${L - 6}" y="${y(10 ** e) + 4}">${["1", "0.1", "0.01", "0.001"][-e]}</text>`);
  g.push(`<text class="eq-axis eq-mid" x="${(L + W - R) / 2}" y="${H - 4}">probe's wakeup latency, ms</text>`);
  g.push(`<text class="eq-axis eq-mid" x="11" y="${(T + H - B) / 2}" transform="rotate(-90 11 ${(T + H - B) / 2})">fraction later</text>`);
  g.push(`<path class="eq-model" d="${path(ccdf(r.lat, GRID))}"/>`);
  if (m) g.push(`<path class="eq-meas" d="${path(m.ccdf)}"/>`);
  return `<svg class="eq-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Fraction of probe wakeups that waited longer than each latency, kernel and model">${g.join("")}</svg>`;
}

/** Fraction of wakeups the probe got the CPU within 150 µs (the model has no wakeup overhead). */
export const fast = (sorted: number[]): number => sorted.filter((v) => v < 150).length / sorted.length;

export function statsHtml(s: State): string {
  const r = runFor(s.slice, s.work);
  const m = MEASURED[keyOf(s)];
  const model = `Model: ${num(100 * fast(r.lat), 0)}% within 150 µs, 99th percentile ${ms(quantile(r.lat, 0.99), 1)}.`;
  const kernel = m
    ? `Kernel: ${num(100 * m.fast, 0)}% within 150 µs, 99th percentile ${ms(m.p99, 1)} (${m.n.toLocaleString("en-US")} wakeups).`
    : `Not measured on the kernel for this combination.`;
  return `<p>${kernel} ${model}</p>`;
}

const buttons = (name: string, values: number[], cur: number, label: (v: number) => string) =>
  values.map((v) => `<button type="button" class="eq-btn" data-${name}="${v}" aria-pressed="${v === cur}" disabled>${esc(label(v))}</button>`).join("");

export function render(props: Props): string {
  const s = stateFrom(props);
  const caption = props.caption ?? "Two CPU-bound tasks and a probe that wakes every 10 to 15 ms on one CPU. The top two panels are one simulated run of the 6.18 EEVDF rules; the plot compares 60 simulated seconds with 60 seconds of the same experiment on Linux 6.18.44.";
  return `<figure class="eq" data-state="${esc(JSON.stringify(s))}">
<div class="eq-controls">
<div class="eq-group"><span class="eq-clabel">Probe's slice</span><div class="eq-btns">${buttons("slice", SLICES, s.slice, (v) => (v === 0 ? "2.1 (default)" : num(v / 1000, v < 1000 ? 1 : 0)))}</div></div>
<div class="eq-group"><span class="eq-clabel">CPU per wakeup, ms</span><div class="eq-btns">${buttons("work", WORKS, s.work, (v) => num(v / 1000, v < 100 ? 2 : 1))}</div></div>
</div>
<div class="eq-controls">
<label class="eq-slider"><span>Wakeup <output name="wake">${s.wake + 1}</output></span><input type="range" name="wake" min="0" max="${SHOWN - 1}" step="1" value="${s.wake}" disabled></label>
<button type="button" class="eq-btn" name="next" disabled>Next late wakeup</button>
</div>
<div class="eq-legend"><span><i class="eq-key eq-a"></i>hog A</span><span><i class="eq-key eq-b"></i>hog B</span><span><i class="eq-key eq-p"></i>probe</span><span><i class="eq-key eq-key-wait"></i>probe waits</span></div>
<div data-part="timeline">${timelineHtml(s)}</div>
<div class="eq-legend"><span><i class="eq-key eq-key-v"></i>virtual runtime v</span><span><i class="eq-key eq-key-dl"></i>virtual deadline</span><span><i class="eq-key eq-key-prot"></i>end of slice protection</span><span>▸ running</span></div>
<div data-part="queue">${queueHtml(s)}</div>
<div class="eq-reason" data-part="reason">${reasonHtml(s)}</div>
<div class="eq-legend"><span><i class="eq-key eq-key-meas"></i>Linux 6.18.44</span><span><i class="eq-key eq-key-model"></i>model</span></div>
<div data-part="plot">${plotHtml(s)}</div>
<div class="eq-stats" data-part="stats">${statsHtml(s)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

