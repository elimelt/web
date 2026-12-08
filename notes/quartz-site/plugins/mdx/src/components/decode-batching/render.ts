// Markup for the decode batching figure. The chart plots, for each batch
// size, the measured iteration time against the tokens per second it yields
// (the cost model's frontier), and the operating points of static and
// continuous batching from the simulation at the chosen load and batch cap.
// The build runs the default case; the client redraws with the same code.

import { esc, num } from "../../shared/format";
import { COST, MEASURED, SWEEP_CONTEXT } from "./cost";
import { experiment, stepTime, type Metrics, type Policy } from "./model";
import { PAIRS } from "./trace";

export const W = 640;
export const H = 290;
// Room for "250" and the rotated axis title at the phone font size (20 units),
// and for the tick labels above the x-axis title.
const M = { left: 74, right: 18, top: 14, bottom: 50 };

/** Batch caps the slider steps through. */
export const BMAXES = [1, 2, 4, 8, 12, 16, 24, 32, 48, 64];
/** Arrival rates (requests per second) the slider steps through. */
export const RATES = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.8, 1.0, 2.0];

/** Mean context a request holds over its decode, weighted by time: (E[pd] + E[d²]/2) / E[d]. */
export const CBAR = (() => {
  let pd = 0;
  let d2 = 0;
  let d = 0;
  for (let i = 0; i < PAIRS.length; i += 2) {
    pd += PAIRS[i] * PAIRS[i + 1];
    d2 += PAIRS[i + 1] * PAIRS[i + 1];
    d += PAIRS[i + 1];
  }
  return (pd + d2 / 2) / d;
})();

const frontier = Array.from({ length: COST.dense.length }, (_, i) => {
  const b = i + 1;
  const t = stepTime(b, CBAR);
  return { b, t, tps: b / t };
});

function niceCeil(v: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

const XMAX = niceCeil(1.15 * 1000 * frontier[frontier.length - 1].t); // ms
const YMAX = niceCeil(1.12 * Math.max(...frontier.map((f) => f.tps)));
const plotW = W - M.left - M.right;
const plotH = H - M.top - M.bottom;
const xOf = (ms: number) => M.left + (Math.min(ms, XMAX) / XMAX) * plotW;
const yOf = (tps: number) => M.top + (1 - Math.min(tps, YMAX) / YMAX) * plotH;

function ticks(max: number): number[] {
  const p = Math.pow(10, Math.floor(Math.log10(max)) - 1);
  const step = [1, 2, 2.5, 5, 10, 20].map((m) => m * p).find((s) => max / s <= 6) ?? p * 50;
  const out: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(+v.toPrecision(6));
  return out;
}

const LABELLED = new Set([1, 8, 16, 32, 64]);

export const NAMES: Record<Policy, string> = { static: "Static", continuous: "Continuous" };

/** Seconds as a short string: 85 ms, 1.4 s, 23 s, 4.1 min, 22 min. */
export function dur(s: number): string {
  if (s < 0.9995) return `${Math.round(s * 1000)} ms`;
  if (s < 9.95) return `${s.toFixed(1)} s`;
  if (s < 99.5) return `${Math.round(s)} s`;
  const min = s / 60;
  return min < 9.95 ? `${min.toFixed(1)} min` : `${Math.round(min)} min`;
}

export interface State {
  rate: number;
  bmax: number;
}

export type Results = Record<Policy, Metrics>;

export function run(state: State): Results {
  return {
    static: experiment(state.rate, state.bmax, "static"),
    continuous: experiment(state.rate, state.bmax, "continuous"),
  };
}

function marker(policy: Policy, m: Metrics): string {
  const x = xOf(m.meanTpotS * 1000);
  const y = yOf(m.tokensPerS);
  const title = `<title>${NAMES[policy]}: ${num(m.tokensPerS, 0)} tokens/s, ${dur(m.meanTpotS)} per token</title>`;
  // The square is larger than the dot, so when both policies sit at the same
  // point (light load, or a cap of 1) its corners still show around the dot.
  return policy === "static"
    ? `<rect class="db-pt db-static" x="${(x - 8).toFixed(1)}" y="${(y - 8).toFixed(1)}" width="16" height="16">${title}</rect>`
    : `<circle class="db-pt db-cont" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5">${title}</circle>`;
}

export function chart(state: State, r: Results): string {
  const out: string[] = [];
  for (const v of ticks(YMAX)) {
    const y = yOf(v).toFixed(1);
    out.push(`<line class="db-grid" x1="${M.left}" x2="${W - M.right}" y1="${y}" y2="${y}"/>`);
    out.push(`<text class="db-tick" x="${M.left - 7}" y="${(+y + 4).toFixed(1)}" text-anchor="end">${v}</text>`);
  }
  for (const v of ticks(XMAX)) {
    out.push(`<text class="db-tick" x="${xOf(v).toFixed(1)}" y="${H - M.bottom + 18}" text-anchor="middle">${v}</text>`);
  }
  out.push(
    `<line class="db-axis" x1="${M.left}" x2="${M.left}" y1="${M.top}" y2="${H - M.bottom}"/>`,
    `<line class="db-axis" x1="${M.left}" x2="${W - M.right}" y1="${H - M.bottom}" y2="${H - M.bottom}"/>`,
    `<text class="db-title" x="${M.left + plotW / 2}" y="${H - 8}" text-anchor="middle">time per decode iteration (ms)</text>`,
    `<text class="db-title" transform="translate(18 ${M.top + plotH / 2}) rotate(-90)" text-anchor="middle">tokens per second</text>`,
  );
  // Frontier: every batch size at the trace's mean context.
  out.push(`<polyline class="db-front" points="${frontier.map((f) => `${xOf(f.t * 1000).toFixed(1)},${yOf(f.tps).toFixed(1)}`).join(" ")}"/>`);
  // Measured batch sizes, with the spread of the run medians as a horizontal bar.
  for (const [b, runs] of MEASURED) {
    const extra = COST.k * b * (CBAR - SWEEP_CONTEXT - 1);
    const lo = (runs[0] + extra) * 1000;
    const hi = (runs[runs.length - 1] + extra) * 1000;
    const t = stepTime(b, CBAR);
    const y = yOf(b / t).toFixed(1);
    if (xOf(hi) - xOf(lo) > 1) out.push(`<line class="db-bar" x1="${xOf(lo).toFixed(1)}" x2="${xOf(hi).toFixed(1)}" y1="${y}" y2="${y}"/>`);
    out.push(`<circle class="db-meas" cx="${xOf(t * 1000).toFixed(1)}" cy="${y}" r="2.6"/>`);
  }
  for (const f of frontier) {
    if (!LABELLED.has(f.b)) continue;
    // Above and to the left of the point: the curve rises and flattens, so
    // that corner is clear of it and of the policy markers, which sit below.
    // The offset keeps the label's corner outside the cap ring (radius 10).
    out.push(`<text class="db-blabel" x="${(xOf(f.t * 1000) - 11).toFixed(1)}" y="${(yOf(f.tps) - 12).toFixed(1)}" text-anchor="end">B=${f.b}</text>`);
  }
  // The batch cap's point on the frontier.
  const cap = frontier[state.bmax - 1];
  out.push(`<circle class="db-cap" cx="${xOf(cap.t * 1000).toFixed(1)}" cy="${yOf(cap.tps).toFixed(1)}" r="10"/>`);
  out.push(marker("static", r.static), marker("continuous", r.continuous));
  const label = `Tokens per second against time per decode iteration. The measured curve rises from ${num(frontier[0].tps, 0)} tokens per second at batch size 1 to ${num(cap.tps, 0)} at the cap of ${state.bmax}. At ${num(state.rate, 2)} requests per second, static batching delivers ${num(r.static.tokensPerS, 0)} tokens per second at ${dur(r.static.meanTpotS)} per token and continuous batching ${num(r.continuous.tokensPerS, 0)} at ${dur(r.continuous.meanTpotS)}.`;
  return `<svg class="db-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${out.join("")}</svg>`;
}

export function table(r: Results): string {
  const row = (label: string, f: (m: Metrics, p: Policy) => string) =>
    `<tr><th scope="row">${label}</th><td>${f(r.static, "static")}</td><td>${f(r.continuous, "continuous")}</td></tr>`;
  return [
    `<table class="db-table"><colgroup><col class="db-c-label"><col><col></colgroup><thead><tr><th></th><th scope="col"><span class="db-key db-static" aria-hidden="true"></span>Static</th><th scope="col"><span class="db-key db-cont" aria-hidden="true"></span>Continuous</th></tr></thead><tbody>`,
    row("Tokens per second", (m) => num(m.tokensPerS, 0)),
    row("Mean wait for first token", (m) => dur(m.meanWaitS)),
    row("Mean time per output token", (m) => dur(m.meanTpotS)),
    row("Requests per iteration", (m, p) =>
      p === "static" ? `${num(m.usefulBatch, 1)} of ${num(m.computedBatch, 1)}` : num(m.usefulBatch, 1)),
    `</tbody></table>`,
  ].join("");
}

export const rateLabel = (v: number) => `${num(v, 2)} req/s`;
export const bmaxLabel = (b: number) => (b === 1 ? "1 request" : `${b} requests`);

export interface Props {
  rate?: number;
  bmax?: number;
  caption?: string;
}

export function stateFrom(props: Props): State {
  const rate = RATES.includes(Number(props.rate)) ? Number(props.rate) : 0.2;
  const bmax = BMAXES.includes(Number(props.bmax)) ? Number(props.bmax) : 16;
  return { rate, bmax };
}

export function render(props: Props): string {
  const state = stateFrom(props);
  const r = run(state);
  const ri = RATES.indexOf(state.rate);
  const bi = BMAXES.indexOf(state.bmax);
  return [
    `<figure class="db" data-state="${esc(JSON.stringify(state))}">`,
    `<form class="db-controls">`,
    `<label class="db-slider"><span>Arrival rate <output name="rate-out">${rateLabel(state.rate)}</output></span><input type="range" name="rate" min="0" max="${RATES.length - 1}" step="1" value="${ri}" aria-valuetext="${esc(rateLabel(state.rate))}" disabled></label>`,
    `<label class="db-slider"><span>Batch cap <output name="bmax-out">${bmaxLabel(state.bmax)}</output></span><input type="range" name="bmax" min="0" max="${BMAXES.length - 1}" step="1" value="${bi}" aria-valuetext="${esc(bmaxLabel(state.bmax))}" disabled></label>`,
    `</form>`,
    `<div class="db-legend" aria-hidden="true"><span><i class="db-key db-line"></i>cost at batch size B</span><span><i class="db-key db-ring"></i>batch cap</span><span><i class="db-key db-static"></i>static</span><span><i class="db-key db-cont"></i>continuous</span></div>`,
    `<div class="db-plot" data-part="chart">${chart(state, r)}</div>`,
    `<div data-part="table">${table(r)}</div>`,
    props.caption ? `<figcaption>${esc(String(props.caption))}</figcaption>` : "",
    `</figure>`,
  ].join("");
}
