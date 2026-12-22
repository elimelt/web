// The spike view of the overload figure: a load profile whose base level,
// spike height and spike length are set by dragging their edges, the clients'
// retry count, and the goodput over time that the simulation gives for the
// server without admission control and for one admission policy. Where the
// setting matches the measured spike runs, the Go server's per-second goodput
// is drawn under the simulation. render() draws the default setting at build
// time; client.ts redraws the same parts with these functions.

import { esc } from "../../shared/format";
import { SPIKE } from "./measured";
import { DEFAULTS, POLICIES, simulate, type PolicyKey, type Result } from "./model";
import { CAPACITY, int, median } from "./curves";

export interface SpikeState {
  base: number; // offered callers/s outside the spike
  height: number; // offered callers/s during the spike
  dur: number; // spike length, s
  retries: number; // immediate retries per failed attempt
  policy: PolicyKey; // the admission policy in the second row
}

export const SPIKE_AT = 4;
export const WINDOW = 24; // seconds simulated
export const BUCKET = 0.5;
export const BASE = { min: 200, max: 2400, step: 100 };
export const HEIGHT = { min: 200, max: 5000, step: 100 };
export const DUR = { min: 0.5, max: 4, step: 0.5 };
export const RETRIES = [0, 1, 2];
export const SECOND: PolicyKey[] = ["fixed", "queue", "codel", "gradient"];

/** The setting of the measured spike runs. */
export const MEASURED_SPIKE: SpikeState = { base: 1400, height: 3500, dur: 2, retries: 2, policy: "fixed" };
export const DEFAULT_SPIKE: SpikeState = { ...MEASURED_SPIKE };

const snap = (v: number, r: { min: number; max: number; step: number }) => {
  const s = Math.round((Number.isFinite(v) ? v : r.min) / r.step) * r.step;
  return Number(Math.min(r.max, Math.max(r.min, s)).toFixed(2));
};

/** Snaps every field to its range; the spike is never below the base load. */
export function normalize(s: Partial<SpikeState>): SpikeState {
  const base = snap(Number(s.base ?? DEFAULT_SPIKE.base), BASE);
  const height = Math.max(base, snap(Number(s.height ?? DEFAULT_SPIKE.height), HEIGHT));
  const dur = snap(Number(s.dur ?? DEFAULT_SPIKE.dur), DUR);
  const retries = RETRIES.includes(Number(s.retries)) ? Number(s.retries) : DEFAULT_SPIKE.retries;
  const policy = SECOND.includes(s.policy as PolicyKey) ? (s.policy as PolicyKey) : DEFAULT_SPIKE.policy;
  return { base, height, dur, retries, policy };
}

export const spikeRun = (s: SpikeState, policy: PolicyKey, seed = 1): Result =>
  simulate({ ...DEFAULTS, policy, rate: s.base, retries: s.retries, duration: WINDOW, bucket: BUCKET, spikeAt: SPIKE_AT, spikeFor: s.dur, spikeRate: s.height }, seed);

/** Measured per-second goodput and attempts for this policy at this setting, if that run was made. */
export function measuredSpike(s: SpikeState, policy: PolicyKey): { goodput: number[][]; attempts: number[][] } | undefined {
  const m = MEASURED_SPIKE;
  if (s.base !== m.base || s.height !== m.height || s.dur !== m.dur) return undefined;
  return SPIKE[String(s.retries)]?.[policy];
}

/** Arrivals in the last moments have no outcome yet when the run ends; the series stops before them. */
export const cutAt = (s: SpikeState): number => WINDOW - Math.min(DEFAULTS.deadline * (s.retries + 1), 1);

export interface Outcome {
  /** First time after the spike from which every bucket delivers at least 80% of min(base, capacity); -1 if none. */
  recovered: number;
  /** Mean goodput and attempts per second over the last 4 s before the cut. */
  goodput: number;
  attempts: number;
}

/** The goodput that counts as recovered: 80% of what the server can deliver at the base load. */
export const want = (s: SpikeState): number => 0.8 * Math.min(s.base, CAPACITY);

export function outcome(s: SpikeState, r: Result): Outcome {
  const cut = cutAt(s);
  const buckets = r.series.filter((b) => b.t + BUCKET <= cut);
  const end = SPIKE_AT + s.dur;
  let recovered = -1;
  for (let i = buckets.length - 1; i >= 0 && buckets[i].t >= end; i--) {
    if (buckets[i].goodput < want(s)) break;
    recovered = buckets[i].t;
  }
  const tail = buckets.filter((b) => b.t >= cut - 4);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  return { recovered, goodput: mean(tail.map((b) => b.goodput)), attempts: mean(tail.map((b) => b.attempts)) };
}

const f1 = (v: number) => v.toFixed(1);
const num1 = (v: number) => String(Number(v.toFixed(1)));

// Shared horizontal scale, viewBox 640 wide.
const VW = 640;
const L = 52;
const R = 14;
export const tx = (t: number): number => L + ((VW - L - R) * t) / WINDOW;
export const tOf = (px: number): number => ((px - L) * WINDOW) / (VW - L - R);

// The load profile, viewBox 640 x 150.
export const LOAD_H = 150;
const LT = 14;
const LB = 136;
const LMAX = 5000;
export const ly = (v: number): number => LB - ((LB - LT) * Math.min(v, LMAX)) / LMAX;
export const vOf = (py: number): number => ((LB - py) * LMAX) / (LB - LT);

function handle(kind: "base" | "height" | "dur", label: string, value: number, range: { min: number; max: number }, text: string, vertical: boolean, shape: string): string {
  return `<g class="ovl-handle" data-handle="${kind}" tabindex="-1" aria-disabled="true" role="slider" aria-orientation="${vertical ? "vertical" : "horizontal"}" aria-label="${esc(label)}" aria-valuemin="${range.min}" aria-valuemax="${range.max}" aria-valuenow="${value}" aria-valuetext="${esc(text)}">${shape}</g>`;
}

export function loadChart(s: SpikeState): string {
  const x0 = tx(0);
  const xa = tx(SPIKE_AT);
  const xb = tx(SPIKE_AT + s.dur);
  const xe = tx(WINDOW);
  const yb = ly(s.base);
  const yh = ly(s.height);
  const parts: string[] = [];
  for (const v of [0, 2000, 4000]) {
    parts.push(`<line class="ovl-grid" x1="${L}" x2="${VW - R}" y1="${f1(ly(v))}" y2="${f1(ly(v))}"/>`);
    parts.push(`<text class="ovl-tick" x="${L - 6}" y="${f1(ly(v) + 4)}" text-anchor="end">${int(v)}</text>`);
  }
  parts.push(`<path class="ovl-offered" d="M${f1(x0)} ${LB}V${f1(yb)}H${f1(xa)}V${f1(yh)}H${f1(xb)}V${f1(yb)}H${f1(xe)}V${LB}Z"/>`);
  parts.push(`<line class="ovl-cap" x1="${L}" x2="${VW - R}" y1="${f1(ly(CAPACITY))}" y2="${f1(ly(CAPACITY))}"/>`);
  parts.push(`<text class="ovl-tick ovl-cap-label" x="${L + 4}" y="${f1(ly(CAPACITY) - 4)}">capacity ≈ ${int(CAPACITY)}</text>`);
  if (s.retries > 0) {
    const th = CAPACITY / (s.retries + 1);
    parts.push(`<line class="ovl-thresh" x1="${L}" x2="${VW - R}" y1="${f1(ly(th))}" y2="${f1(ly(th))}"/>`);
    parts.push(`<text class="ovl-tick ovl-thresh-label" x="${L + 4}" y="${f1(ly(th) + 12)}">capacity ÷ ${s.retries + 1} attempts ≈ ${int(th)}</text>`);
  }
  const baseText = `${int(s.base)} requests/s`;
  const heightText = s.height > s.base ? `${int(s.height)} requests/s` : `${int(s.height)} requests/s, no spike`;
  const durText = `${num1(s.dur)} s, from ${SPIKE_AT} s to ${num1(SPIKE_AT + s.dur)} s`;
  // Base: the baseline after the spike. Height: the spike's top edge. Length: its right edge.
  const bx = Math.max(xb + 10, tx(SPIKE_AT + DUR.max + 1));
  parts.push(handle("base", "Offered load outside the spike", s.base, BASE, baseText, true, `<rect class="ovl-hit" x="${f1(bx)}" y="${f1(yb - 12)}" width="${f1(xe - bx)}" height="24"/><rect class="ovl-knob" x="${f1(bx)}" y="${f1(yb - 2.5)}" width="${f1(xe - bx)}" height="5" rx="2.5"/>`));
  parts.push(handle("height", "Offered load during the spike", s.height, HEIGHT, heightText, true, `<rect class="ovl-hit" x="${f1(xa)}" y="${f1(yh - 12)}" width="${f1(xb - xa)}" height="24"/><rect class="ovl-knob" x="${f1(xa)}" y="${f1(yh - 2.5)}" width="${f1(xb - xa)}" height="5" rx="2.5"/>`));
  const top = Math.min(yh, yb - 16);
  parts.push(handle("dur", "Length of the spike", s.dur, DUR, durText, false, `<rect class="ovl-hit" x="${f1(xb - 12)}" y="${f1(top)}" width="24" height="${f1(yb - top)}"/><rect class="ovl-knob" x="${f1(xb - 2.5)}" y="${f1(top)}" width="5" height="${f1(yb - top)}" rx="2.5"/>`));
  parts.push(`<text class="ovl-tick" x="${VW - R}" y="${LT - 4}" text-anchor="end">offered load (requests/s)</text>`);
  const label = `Offered load: ${baseText}, with a spike to ${int(s.height)} requests/s for ${durText}. Clients retry a failed attempt ${retryWords(s.retries)}.`;
  return `<svg class="ovl-loadsvg" viewBox="0 0 ${VW} ${LOAD_H}" role="group" aria-label="${esc(label)}" data-part="load">${parts.join("")}</svg>`;
}

export const retryWords = (r: number): string => (r === 0 ? "never" : r === 1 ? "once" : "twice");

// A goodput row, viewBox 640 x 96 (plus the time axis on the last row).
export const ROW_H = 96;
export const AXIS_H = 26;
const GT = 8;
const GB = 88;
const GMAX = 2200;
const gy = (v: number) => GB - ((GB - GT) * Math.min(v, GMAX)) / GMAX;

export function goodputChart(s: SpikeState, policy: PolicyKey, r: Result, axis: boolean): string {
  const parts: string[] = [];
  parts.push(`<rect class="ovl-band" x="${f1(tx(SPIKE_AT))}" y="${GT}" width="${f1(tx(SPIKE_AT + s.dur) - tx(SPIKE_AT))}" height="${GB - GT}"/>`);
  for (const v of [0, 1000, 2000]) {
    parts.push(`<line class="ovl-grid" x1="${L}" x2="${VW - R}" y1="${f1(gy(v))}" y2="${f1(gy(v))}"/>`);
    parts.push(`<text class="ovl-tick" x="${L - 6}" y="${f1(gy(v) + 4)}" text-anchor="end">${int(v)}</text>`);
  }
  const level = Math.min(s.base, CAPACITY);
  parts.push(`<line class="ovl-ideal" x1="${L}" x2="${VW - R}" y1="${f1(gy(level))}" y2="${f1(gy(level))}"/>`);
  const ms = measuredSpike(s, policy);
  if (ms) {
    const secs = ms.goodput[0].length - 1; // the last second is cut off by the run's end
    for (let i = 0; i < secs; i++) {
      const vals = ms.goodput.map((ser) => ser[i]);
      const mid = median(vals);
      parts.push(`<rect class="ovl-step" x="${f1(tx(i) + 1.5)}" y="${f1(gy(mid))}" width="${f1(tx(1) - tx(0) - 3)}" height="${f1(GB - gy(mid))}"><title>second ${i}: ${int(mid)} measured (runs ${int(Math.min(...vals))} to ${int(Math.max(...vals))})</title></rect>`);
    }
  }
  const cut = cutAt(s);
  const pts = r.series.filter((b) => b.t + BUCKET <= cut).map((b) => `${f1(tx(b.t + BUCKET / 2))} ${f1(gy(b.goodput))}`);
  if (pts.length > 1) parts.push(`<path class="ovl-sim" d="M${pts.join("L")}"/>`);
  if (axis) {
    parts.push(`<line class="ovl-axis" x1="${L}" x2="${VW - R}" y1="${GB}" y2="${GB}"/>`);
    for (let t = 0; t <= WINDOW; t += 4) parts.push(`<text class="ovl-tick" x="${f1(tx(t))}" y="${GB + 15}" text-anchor="${t === WINDOW ? "end" : "middle"}">${t}${t === WINDOW ? " s" : ""}</text>`);
  }
  return parts.join("");
}

/** The sentence beside a row: when goodput recovers, or what the server is doing at the end. */
export function rowText(s: SpikeState, policy: PolicyKey, r: Result): string {
  const o = outcome(s, r);
  const end = SPIKE_AT + s.dur;
  const sim =
    o.recovered < 0
      ? `Simulated: no recovery by ${num1(cutAt(s))} s; at the end, ${int(o.attempts)} attempts/s arrive and ${int(o.goodput)} requests/s are answered in time.`
      : o.recovered <= end
        ? `Simulated: goodput holds at ${int(o.goodput)} requests/s through and after the spike.`
        : `Simulated: back to ${int(o.goodput)} requests/s at ${num1(o.recovered)} s, ${num1(o.recovered - end)} s after the spike ends.`;
  const ms = measuredSpike(s, policy);
  if (!ms) return sim;
  // The same reading of the measured runs, per second, on the median of the 3 runs.
  const secs = ms.goodput[0].length - 1;
  const mid = (series: number[][]) => Array.from({ length: secs }, (_, i) => median(series.map((ser) => ser[i])));
  const good = mid(ms.goodput);
  const att = mid(ms.attempts);
  let back = -1;
  for (let i = secs - 1; i >= end && good[i] >= want(s); i--) back = i;
  const from = Math.ceil(end) + 3;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const meas =
    back < 0
      ? `no recovery by ${secs} s; from ${from} s, ${int(mean(att.slice(from)))} attempts/s arrived and ${int(mean(good.slice(from)))} requests/s were answered in time.`
      : back <= end
        ? `goodput held at ${int(mean(good.slice(from)))} requests/s through and after the spike.`
        : `back to ${int(mean(good.slice(back)))} requests/s at ${back} s, ${num1(back - end)} s after the spike ends.`;
  return `${sim} Measured (bars, median of 3 runs): ${meas}`;
}

const rowAria = (s: SpikeState, policy: PolicyKey, r: Result) => `Goodput over time, ${POLICIES[policy].label}. ${rowText(s, policy, r)}`;

export function rows(s: SpikeState, runs: Record<string, Result>): string {
  const none = runs.none;
  const second = runs[s.policy];
  const options = SECOND.map((k) => `<option value="${k}"${k === s.policy ? " selected" : ""}>${esc(POLICIES[k].label)}</option>`).join("");
  return `<section class="ovl-row" data-row="none">
<p class="ovl-rowhead"><b>${esc(POLICIES.none.label)}</b> <span data-part="text-none" aria-live="polite">${rowText(s, "none", none)}</span></p>
<svg class="ovl-rowsvg" viewBox="0 0 ${VW} ${ROW_H}" role="img" aria-label="${esc(rowAria(s, "none", none))}" data-part="chart-none">${goodputChart(s, "none", none, false)}</svg>
</section>
<section class="ovl-row" data-row="second">
<p class="ovl-rowhead"><label><select name="policy" aria-label="Admission policy for this row" disabled>${options}</select></label> <span data-part="text-second" aria-live="polite">${rowText(s, s.policy, second)}</span></p>
<svg class="ovl-rowsvg ovl-rowsvg-axis" viewBox="0 0 ${VW} ${ROW_H + AXIS_H}" role="img" aria-label="${esc(rowAria(s, s.policy, second))}" data-part="chart-second">${goodputChart(s, s.policy, second, true)}</svg>
</section>`;
}

export function retryButtons(s: SpikeState): string {
  return RETRIES.map((n) => `<button type="button" name="retries" value="${n}" aria-pressed="${n === s.retries}" disabled>${retryWords(n)}</button>`).join("");
}

export function renderSpike(state: Partial<SpikeState> = {}): string {
  const s = normalize(state);
  const runs: Record<string, Result> = { none: spikeRun(s, "none"), [s.policy]: spikeRun(s, s.policy) };
  return `<figure class="ovl ovl-spike" data-state="${esc(JSON.stringify(s))}">
<div class="ovl-top">
<div class="ovl-retries" role="group" aria-label="Client retries per failed attempt"><span>Clients retry a failed attempt</span>${retryButtons(s)}</div>
<div class="ovl-key" aria-hidden="true"><span><span class="ovl-sw ovl-sw-sim"></span>simulation</span><span><span class="ovl-sw ovl-sw-step"></span>Go server, measured</span><span><span class="ovl-sw ovl-sw-ideal"></span>min(base load, capacity)</span></div>
</div>
${loadChart(s)}
<div data-part="rows">${rows(s, runs)}</div>
<figcaption>Simulation of the same 2-core server with a 100 ms client deadline, ${WINDOW} s per run, goodput by the second in which each caller arrived. The edges of the offered-load profile can be dragged, or moved with the arrow keys: its baseline, the spike's top and the spike's right end. Bars appear for the setting of the measured runs, a spike to ${int(MEASURED_SPIKE.height)} requests/s from ${SPIKE_AT} s to ${SPIKE_AT + MEASURED_SPIKE.dur} s on ${int(MEASURED_SPIKE.base)} requests/s: with 2 retries for every policy except the count-bounded queue, and with none for the server without admission control.</figcaption>
</figure>`;
}
