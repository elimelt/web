// The decode batching figure, static. The chart plots, for each batch size,
// the measured iteration time against the tokens per second it yields (the
// cost model's frontier), and the operating points of static and continuous
// batching from the simulation under saturating load, one per batch cap, so
// each policy traces a path as the cap grows. A table adds the light-load
// wait. Everything is simulated at build time.

import { esc, num } from "../../shared/format";
import { COST, MEASURED, SWEEP_CONTEXT } from "./cost";
import { experiment, POLICIES, stepTime, type Metrics, type Policy } from "./model";
import { PAIRS } from "./trace";

export const W = 640;
export const H = 290;
// Room for "250" and the rotated axis title at the phone font size (20 units),
// and for the tick labels above the x-axis title.
const M = { left: 74, right: 18, top: 14, bottom: 50 };

/** Batch caps the figure simulates. */
export const CAPS = [1, 2, 4, 8, 16, 32, 64];
/** Arrival rates (requests per second): one that saturates both policies, and a light load. */
export const HEAVY = 2;
export const LIGHT = 0.1;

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

export interface Point {
  bmax: number;
  heavy: Metrics;
  light: Metrics;
}

export type Results = Record<Policy, Point[]>;

export function run(): Results {
  const path = (policy: Policy) => CAPS.map((bmax) => ({ bmax, heavy: experiment(HEAVY, bmax, policy), light: experiment(LIGHT, bmax, policy) }));
  return { static: path("static"), continuous: path("continuous") };
}

function marker(policy: Policy, pt: Point): string {
  const m = pt.heavy;
  const x = xOf(m.meanTpotS * 1000);
  const y = yOf(m.tokensPerS);
  const title = `<title>${NAMES[policy]}, cap ${pt.bmax}: ${num(m.tokensPerS, 1)} tokens/s, ${dur(m.meanTpotS)} per token</title>`;
  return policy === "static"
    ? `<rect class="db-pt db-static" x="${(x - 5).toFixed(1)}" y="${(y - 5).toFixed(1)}" width="10" height="10">${title}</rect>`
    : `<circle class="db-pt db-cont" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5">${title}</circle>`;
}

export function chart(r: Results): string {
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
    // that corner is clear of it and of the policy paths, which sit below.
    out.push(`<text class="db-blabel" x="${(xOf(f.t * 1000) - 8).toFixed(1)}" y="${(yOf(f.tps) - 9).toFixed(1)}" text-anchor="end">B=${f.b}</text>`);
  }
  // Each policy's path as the cap grows from 1 to 64.
  for (const policy of POLICIES) {
    const pts = r[policy].map((pt) => `${xOf(pt.heavy.meanTpotS * 1000).toFixed(1)},${yOf(pt.heavy.tokensPerS).toFixed(1)}`).join(" ");
    out.push(`<polyline class="db-path db-${policy === "static" ? "static" : "cont"}" points="${pts}"/>`);
  }
  for (const policy of POLICIES) for (const pt of r[policy]) out.push(marker(policy, pt));
  // Caps under the static squares, which spread out along the bottom.
  r.static.forEach((pt, k) => {
    if (k === 1) return; // cap 2 sits between 1 and 4; its square is unlabelled
    out.push(`<text class="db-caplabel" x="${xOf(pt.heavy.meanTpotS * 1000).toFixed(1)}" y="${(yOf(pt.heavy.tokensPerS) + 19).toFixed(1)}" text-anchor="middle">${pt.bmax}</text>`);
  });
  const last = (p: Policy) => r[p][r[p].length - 1].heavy;
  const label = `Tokens per second against time per decode iteration at ${HEAVY} requests per second. The measured curve rises from ${num(frontier[0].tps, 0)} tokens per second at batch size 1 to ${num(frontier[frontier.length - 1].tps, 0)} at 64. As the cap grows from 1 to 64, continuous batching rises along the curve to ${num(last("continuous").tokensPerS, 1)} tokens per second at ${dur(last("continuous").meanTpotS)} per token, and static batching stays below it, reaching ${num(last("static").tokensPerS, 1)} at ${dur(last("static").meanTpotS)}.`;
  return `<svg class="db-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${out.join("")}</svg>`;
}

export function table(r: Results): string {
  const rows = CAPS.map((bmax, k) => {
    const s = r.static[k];
    const c = r.continuous[k];
    return `<tr><th scope="row">${bmax}</th><td>${num(s.heavy.tokensPerS, 1)}</td><td>${num(c.heavy.tokensPerS, 1)}</td><td>${dur(s.light.meanWaitS)}</td><td>${dur(c.light.meanWaitS)}</td></tr>`;
  });
  const keys = `<th scope="col"><span class="db-key db-static" aria-hidden="true"></span>Static</th><th scope="col"><span class="db-key db-cont" aria-hidden="true"></span>Continuous</th>`;
  return [
    `<table class="db-table"><thead>`,
    `<tr><th></th><th scope="colgroup" colspan="2">Tokens per second at ${num(HEAVY, 0)} req/s</th><th scope="colgroup" colspan="2">Mean wait at ${num(LIGHT, 1)} req/s</th></tr>`,
    `<tr><th scope="col">Cap</th>${keys}${keys}</tr>`,
    `</thead><tbody>${rows.join("")}</tbody></table>`,
  ].join("");
}

export interface Props {
  caption?: string;
}

export function render(props: Props = {}): string {
  const r = run();
  return [
    `<figure class="db">`,
    `<div class="db-legend" aria-hidden="true"><span><i class="db-key db-line"></i>cost at batch size B</span><span><i class="db-key db-static"></i>static, one square per cap</span><span><i class="db-key db-cont"></i>continuous, one dot per cap</span></div>`,
    chart(r),
    table(r),
    props.caption ? `<figcaption>${esc(String(props.caption))}</figcaption>` : "",
    `</figure>`,
  ].join("");
}
