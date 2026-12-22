// Markup for the fan-out tail figure, a static figure built from the recorded
// histograms: one log-log panel per measured fan-out k, each with the fraction
// of requests slower than t for one leaf measured alone, for the root as the
// independence assumption predicts it from that leaf (F(t)^k) and from the leaf
// measured at the same fan-out, and for the root as measured.

import { esc, num } from "../../shared/format";
import { BINS, cdf, edge, FANOUTS, MEASURED, predictedCdf, summarize } from "./model";

export const W = 320;
export const H = 250;
const M = { left: 44, right: 8, top: 8, bottom: 38 };
const X0 = 20; // us
const X1 = 10000;
const Y0 = 1e-4; // smallest fraction drawn

const lx = (t: number) => M.left + (Math.log10(t / X0) / Math.log10(X1 / X0)) * (W - M.left - M.right);
const ly = (p: number) => M.top + (-Math.log10(Math.max(p, Y0)) / -Math.log10(Y0)) * (H - M.top - M.bottom);

export function us(t: number): string {
  return t >= 1000 ? `${num(t / 1000, t >= 10000 ? 0 : 2)} ms` : `${num(t, 0)} µs`;
}

const pct = (p: number) => (p >= 0.9995 ? "100%" : p >= 0.995 ? `${num(p * 100, 1)}%` : `${num(p * 100, p < 0.1 ? 1 : 0)}%`);

/** SVG path of the survival function 1 - F(t), evaluated at every bin edge in range. */
function survival(f: (t: number) => number): string {
  const pts: string[] = [];
  for (let i = 0; i <= BINS; i++) {
    const t = edge(i);
    if (t < X0 || t > X1) continue;
    const s = 1 - f(t);
    if (s < Y0) {
      pts.push(`${pts.length ? "L" : "M"}${lx(t).toFixed(1)} ${ly(Y0).toFixed(1)}`);
      break;
    }
    pts.push(`${pts.length ? "L" : "M"}${lx(t).toFixed(1)} ${ly(s).toFixed(1)}`);
  }
  return pts.join("");
}

/** One panel: the four curves at fan-out k. */
export function panel(k: number): string {
  const s = summarize(k, "alone");
  const alone = FANOUTS[1].leaf;
  const loaded = FANOUTS[k].leaf;
  const parts: string[] = [];
  for (const t of [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
    const x = lx(t).toFixed(1);
    parts.push(`<line class="ft-grid" x1="${x}" x2="${x}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    if (t === 100 || t === 1000 || t === 10000 || t === 20) {
      parts.push(`<text class="ft-tick" x="${x}" y="${H - M.bottom + 14}" text-anchor="middle">${t >= 1000 ? `${t / 1000} ms` : t === 20 ? "20 µs" : t}</text>`);
    }
  }
  for (let e = 0; e <= 4; e++) {
    const y = ly(10 ** -e).toFixed(1);
    parts.push(`<line class="ft-grid" x1="${M.left}" x2="${W - M.right}" y1="${y}" y2="${y}"/>`);
    parts.push(`<text class="ft-tick" x="${M.left - 5}" y="${(+y + 4).toFixed(1)}" text-anchor="end">${["1", "0.1", "0.01", "10⁻³", "10⁻⁴"][e]}</text>`);
  }
  const yp = ly(0.01).toFixed(1);
  parts.push(`<line class="ft-guide" x1="${M.left}" x2="${W - M.right}" y1="${yp}" y2="${yp}"/>`);
  parts.push(`<text class="ft-guide-label" x="${W - M.right - 3}" y="${(+yp - 4).toFixed(1)}" text-anchor="end">p99</text>`);
  const xp = lx(s.leafP99).toFixed(1);
  parts.push(`<line class="ft-guide" x1="${xp}" x2="${xp}" y1="${M.top}" y2="${H - M.bottom}"/>`);
  parts.push(`<text class="ft-axis" x="${(M.left + W - M.right) / 2}" y="${H - 6}" text-anchor="middle">latency t (log scale)</text>`);
  const ym = (M.top + H - M.bottom) / 2;
  parts.push(`<text class="ft-axis" x="11" y="${ym}" text-anchor="middle" transform="rotate(-90 11 ${ym})">fraction slower than t</text>`);
  parts.push(`<path class="ft-leaf" d="${survival((t) => cdf(alone, t))}"/>`);
  if (k > 1) parts.push(`<path class="ft-loaded" d="${survival((t) => predictedCdf(loaded, k, t))}"/>`);
  parts.push(`<path class="ft-pred" d="${survival((t) => predictedCdf(alone, k, t))}"/>`);
  parts.push(`<path class="ft-meas" d="${survival((t) => cdf(FANOUTS[k].root, t))}"/>`);
  const label = `Fan-out ${k}: fraction of requests slower than t for one leaf measured alone, the root predicted from independent leaves${k > 1 ? ", the root predicted from leaves measured at this fan-out" : ""}, and the root as measured. Root median ${us(s.meas!.p50)} measured, ${us(s.pred.p50)} predicted.`;
  const head =
    `<div class="ft-head"><b>k = ${k}</b> <span>slower than ${us(s.leafP99)}: ${pct(s.meas!.slow)} measured, ${pct(s.pred.slow)} independent</span></div>`;
  return `<div class="ft-panel">${head}<svg class="ft-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg></div>`;
}

export interface Props {
  k?: unknown;
}

export function render(_props: Props = {}): string {
  return [
    `<figure class="ft">`,
    `<div class="ft-legend" aria-hidden="true"><span class="ft-key ft-key-leaf">one leaf, alone</span><span class="ft-key ft-key-pred">root, F(t)<sup>k</sup> from the leaf alone</span><span class="ft-key ft-key-loaded">root, F(t)<sup>k</sup> from the leaf at that fan-out</span><span class="ft-key ft-key-meas">root, measured</span></div>`,
    `<div class="ft-grid-panels">${MEASURED.map(panel).join("")}</div>`,
    `<figcaption>Recorded data, replayed: 60,000 root requests per fan-out (three runs of 20,000) from a Go client to 64 redis-server processes on one 4-vCPU VM, each request a GET sent to k distinct servers at once. The predicted curves are F(t)<sup>k</sup>, computed at build time from the recorded leaf histograms; the measured curve is the root's own recorded latency. The vertical dotted line is one leaf's p99 measured alone (135 µs, from the pooled runs); each panel's heading gives the share of root requests slower than it. At k = 1 the two predictions coincide.</figcaption>`,
    `</figure>`,
  ].join("");
}
