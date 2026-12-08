// Markup for the clock synchronization figure: each clock's offset from the
// mean of the four clocks, and the spread between the fastest and slowest
// clock against the paper's bound. The build renders the default run; the
// client redraws the same parts after every change.

import { esc } from "../../shared/format";
import {
  KAPPA,
  NAMES,
  offsetSeries,
  PERIODS,
  run,
  TAU_STEPS,
  TOPOLOGIES,
  XI_STEPS_US,
  type Params,
  type Run,
  type Topology,
} from "./model";

export interface Props {
  topology?: unknown;
  tau?: unknown;
  xi?: unknown;
  seed?: unknown;
}

export const W = 600;
export const W_NARROW = 400;
/** At or below this viewport width (fig-phone's breakpoint) the chart uses the narrow coordinate system. */
export const PHONE_PX = 600;
const H = 300;
const TOP = [22, 150];
const BOT = [186, 266];
const AXIS_Y = 288;

const TOPO_LABEL: Record<Topology, string> = { complete: "Complete, d = 1", ring: "Ring, d = 2", line: "Line, d = 3" };
const TOPO_WORD: Record<Topology, string> = { complete: "complete graph", ring: "ring", line: "line" };

export function initialState(props: Props): Params {
  const topology = TOPOLOGIES.includes(props.topology as Topology) ? (props.topology as Topology) : "line";
  const tau = TAU_STEPS.includes(Number(props.tau)) ? Number(props.tau) : 0.5;
  const xiUs = XI_STEPS_US.includes(Number(props.xi)) ? Number(props.xi) : 100;
  const seed = Number.isInteger(Number(props.seed)) && props.seed !== undefined ? Number(props.seed) : 3;
  return { topology, tau, xi: xiUs * 1e-6, seed };
}

const f1 = (v: number): string => v.toFixed(1);
export const us = (s: number): string => `${Math.round(s * 1e6).toLocaleString("en-US")} µs`;
export const secs = (s: number): string => `${Number(s.toFixed(2))} s`;

/** The smallest of 1, 2, 2.5, 5 times a power of ten that is at least v. */
export function niceCeil(v: number): number {
  if (!(v > 0)) return 1e-6;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v * (1 - 1e-12)) return m * p;
  return 10 * p;
}

const tickUs = (v: number): string => {
  const x = Math.round(v * 1e6);
  return x < 0 ? `−${Math.abs(x)}` : `${x}`;
};

export function chart(r: Run, width: number = W): string {
  const narrow = width < 500;
  const L = narrow ? 44 : 50;
  const R = 10;
  const H_RUN = r.sched.horizon;
  const x = (t: number): number => L + (t / H_RUN) * (width - L - R);
  const ser = offsetSeries(r);
  // Scales cover the run after startup; startup values are clamped into the shaded band.
  let maxOff = 0;
  ser.t.forEach((t, k) => {
    if (t >= r.start) for (const v of ser.v) maxOff = Math.max(maxOff, Math.abs(v[k]));
  });
  const rTop = niceCeil(maxOff * 1.05);
  const rBot = niceCeil(Math.max(r.spread, r.bound) * 1.1);
  const yTop = (v: number): number => {
    const c = Math.max(-rTop, Math.min(rTop, v));
    return TOP[0] + ((rTop - c) / (2 * rTop)) * (TOP[1] - TOP[0]);
  };
  const yBot = (v: number): number => BOT[1] - (Math.min(rBot, Math.max(0, v)) / rBot) * (BOT[1] - BOT[0]);
  const out: string[] = [];
  // startup band
  out.push(`<rect class="csync-startup" x="${f1(x(0))}" y="${TOP[0]}" width="${f1(x(r.start) - x(0))}" height="${BOT[1] - TOP[0]}"/>`);
  // panel titles
  out.push(`<text class="csync-title" x="${L}" y="${TOP[0] - 9}">offset from the mean clock</text>`);
  out.push(`<text class="csync-title" x="${L}" y="${BOT[0] - 9}">spread, fastest minus slowest</text>`);
  // grids and y ticks
  for (const v of [-rTop, 0, rTop]) {
    const y = yTop(v);
    out.push(`<line class="${v === 0 ? "csync-zero" : "csync-grid"}" x1="${L}" x2="${width - R}" y1="${f1(y)}" y2="${f1(y)}"/>`);
    out.push(`<text class="csync-tick" x="${L - 5}" y="${f1(y + 4)}" text-anchor="end">${tickUs(v)}</text>`);
  }
  for (const v of [0, rBot / 2, rBot]) {
    const y = yBot(v);
    out.push(`<line class="${v === 0 ? "csync-zero" : "csync-grid"}" x1="${L}" x2="${width - R}" y1="${f1(y)}" y2="${f1(y)}"/>`);
    out.push(`<text class="csync-tick" x="${L - 5}" y="${f1(y + 4)}" text-anchor="end">${tickUs(v)}</text>`);
  }
  out.push(`<text class="csync-tick" x="${L - 5}" y="${TOP[0] - 9}" text-anchor="end">µs</text>`);
  out.push(`<text class="csync-tick" x="${L - 5}" y="${BOT[0] - 9}" text-anchor="end">µs</text>`);
  // x ticks every 4 periods
  for (let k = 0; k <= PERIODS; k += 4) {
    const t = k * r.params.tau;
    out.push(`<line class="csync-grid" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${BOT[1]}" y2="${BOT[1] + 4}"/>`);
    out.push(`<text class="csync-tick" x="${f1(x(t))}" y="${AXIS_Y}" text-anchor="${k === 0 ? "start" : k === PERIODS ? "end" : "middle"}">${secs(t)}</text>`);
  }
  // clocks
  ser.v.forEach((vals, i) => {
    const pts = ser.t.map((t, k) => `${f1(x(t))},${f1(yTop(vals[k]))}`).join(" ");
    out.push(`<polyline class="csync-clock csync-p${i}" points="${pts}"/>`);
  });
  // spread and bound
  const spreadPts = ser.t.map((t, k) => `${f1(x(t))},${f1(yBot(ser.spread[k]))}`).join(" ");
  out.push(`<polyline class="csync-spread" points="${spreadPts}"/>`);
  const yb = yBot(r.bound);
  out.push(`<line class="csync-bound" x1="${L}" x2="${width - R}" y1="${f1(yb)}" y2="${f1(yb)}"/>`);
  out.push(`<text class="csync-bound-label" x="${width - R - 2}" y="${f1(yb - 5)}" text-anchor="end">bound ${us(r.bound)}</text>`);
  const label =
    `Simulated clocks of four processes on a ${TOPO_WORD[r.params.topology]} over ${secs(H_RUN)}, ` +
    `resynchronized every ${secs(r.params.tau)} with delay jitter up to ${us(r.params.xi)}. ` +
    `After a startup of ${secs(r.start)} the largest spread is ${us(r.spread)}; the bound d(2κτ + ξ) is ${us(r.bound)}.`;
  return `<svg class="csync-svg" viewBox="0 0 ${width} ${H}" role="img" aria-label="${esc(label)}">${out.join("")}</svg>`;
}

export function readout(r: Run): string {
  const twoKT = 2 * KAPPA * r.params.tau;
  const light = (r.spread / (1 - KAPPA)) * 299792.458; // km
  const km = light < 10 ? light.toFixed(1) : Math.round(light).toLocaleString("en-US");
  return (
    `<p>Largest spread after startup: <b>${us(r.spread)}</b>. Bound d(2κτ + ξ) = ${r.d} × (${us(twoKT)} + ${us(r.params.xi)}) = <b>${us(r.bound)}</b>.</p>` +
    `<p>No external causal channel with minimum delay above spread ÷ (1 − κ) = ${us(r.spread / (1 - KAPPA))} (${km} km at light speed) can produce an anomalous ordering in this run.</p>`
  );
}

const pressed = (on: boolean): string => `aria-pressed="${on}"`;

export function controls(p: Params): string {
  const topo = TOPOLOGIES.map((t) => `<button type="button" name="topology" value="${t}" ${pressed(p.topology === t)} disabled>${TOPO_LABEL[t]}</button>`).join("");
  const xiUs = Math.round(p.xi * 1e6);
  return (
    `<div class="csync-row"><span class="csync-row-label">Graph</span><span class="csync-buttons">${topo}</span></div>` +
    `<div class="csync-sliders">` +
    `<label class="csync-slider"><span>Resync period τ <output name="tau-out">${secs(p.tau)}</output></span>` +
    `<input type="range" name="tau" min="0" max="${TAU_STEPS.length - 1}" step="1" value="${TAU_STEPS.indexOf(p.tau)}" aria-valuetext="${secs(p.tau)}" disabled></label>` +
    `<label class="csync-slider"><span>Delay jitter ξ <output name="xi-out">${xiUs} µs</output></span>` +
    `<input type="range" name="xi" min="0" max="${XI_STEPS_US.length - 1}" step="1" value="${XI_STEPS_US.indexOf(xiUs)}" aria-valuetext="${xiUs} microseconds" disabled></label>` +
    `</div>`
  );
}

export function legend(): string {
  const items = NAMES.map((n, i) => `<li><span class="csync-key csync-key-p${i}"></span>${n}</li>`);
  items.push(`<li><span class="csync-key csync-key-spread"></span>spread</li>`);
  items.push(`<li><span class="csync-key csync-key-bound"></span>bound</li>`);
  items.push(`<li><span class="csync-key csync-key-startup"></span>startup</li>`);
  return items.join("");
}

export const CAPTION =
  "Simulation of Lamport's rules IR1′ and IR2′ with four processes whose clocks run at fixed rates spread over ±90 ppm (κ = 100 ppm) and start up to 1 ms apart. Every τ seconds each process sends its clock reading to each neighbour; a message takes 20 µs (the known minimum μ) plus a uniform random delay below ξ, and the receiver sets its clock to max(C, Tₘ + μ). The shaded startup lasts d(τ + μ + ξ), the exact form of the paper's τd; values during it are clipped to the scale. New run redraws the rates, offsets and delays.";

export function body(p: Params, width: number = W): string {
  const r = run(p);
  return (
    `<form class="csync-controls">${controls(p)}</form>` +
    `<div class="csync-plot" data-part="chart">${chart(r, width)}</div>` +
    `<div class="csync-foot"><ul class="csync-legend">${legend()}</ul><button type="button" name="reseed" disabled>New run</button></div>` +
    `<div class="csync-readout" data-part="readout" aria-live="polite">${readout(r)}</div>`
  );
}

export function render(props: Props): string {
  const p = initialState(props);
  return `<figure class="csync" data-topology="${p.topology}" data-tau="${p.tau}" data-xi="${Math.round(p.xi * 1e6)}" data-seed="${p.seed}">${body(p)}<figcaption>${esc(CAPTION)}</figcaption></figure>`;
}
