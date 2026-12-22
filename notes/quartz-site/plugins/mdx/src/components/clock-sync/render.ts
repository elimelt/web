// Markup for the clock synchronization figure, a static figure. The build runs
// the simulation for four settings, the complete graph and the line at two
// resynchronization periods, and draws them as small multiples on shared
// scales: each clock's offset from the mean of the four, and the spread
// between the fastest and slowest clock against the paper's bound.

import { esc } from "../../shared/format";
import { NAMES, offsetSeries, PERIODS, run, type Params, type Run, type Topology } from "./model";

export interface Props {
  xi?: unknown;
  seed?: unknown;
}

/** Rows and columns of the small multiples. */
export const TOPOS: Topology[] = ["complete", "line"];
export const TAUS = [0.5, 2];
export const XI_US = 100;
export const SEED = 3;

export const W = 300;
export const H = 200;
const L = 46;
const R = 8;
const TOP = [10, 96];
const BOT = [116, 176];
const AXIS_Y = 192;

const TOPO_LABEL: Record<Topology, string> = { complete: "Complete graph, d = 1", ring: "Ring, d = 2", line: "Line, d = 3" };
const TOPO_WORD: Record<Topology, string> = { complete: "complete graph", ring: "ring", line: "line" };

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
  return x < 0 ? `−${Math.abs(x).toLocaleString("en-US")}` : x.toLocaleString("en-US");
};

/** The runs drawn, row by row. */
export function runs(xiUs = XI_US, seed = SEED): Run[] {
  return TOPOS.flatMap((topology) => TAUS.map((tau) => run({ topology, tau, xi: xiUs * 1e-6, seed } as Params)));
}

/** Shared scales: offsets after startup, and the largest bound. */
export function scales(rs: Run[]): { off: number; spread: number } {
  let maxOff = 0;
  for (const r of rs) {
    const ser = offsetSeries(r);
    ser.t.forEach((t, k) => {
      if (t >= r.start) for (const v of ser.v) maxOff = Math.max(maxOff, Math.abs(v[k]));
    });
  }
  return { off: niceCeil(maxOff * 1.05), spread: niceCeil(Math.max(...rs.map((r) => Math.max(r.spread, r.bound))) * 1.05) };
}

export function chart(r: Run, sc: { off: number; spread: number }): string {
  const HR = r.sched.horizon;
  const x = (t: number): number => L + (t / HR) * (W - L - R);
  const ser = offsetSeries(r);
  const yTop = (v: number): number => {
    const c = Math.max(-sc.off, Math.min(sc.off, v));
    return TOP[0] + ((sc.off - c) / (2 * sc.off)) * (TOP[1] - TOP[0]);
  };
  const yBot = (v: number): number => BOT[1] - (Math.min(sc.spread, Math.max(0, v)) / sc.spread) * (BOT[1] - BOT[0]);
  const out: string[] = [];
  out.push(`<rect class="csync-startup" x="${f1(x(0))}" y="${TOP[0]}" width="${f1(x(r.start) - x(0))}" height="${BOT[1] - TOP[0]}"/>`);
  for (const v of [-sc.off, 0, sc.off]) {
    const y = yTop(v);
    out.push(`<line class="${v === 0 ? "csync-zero" : "csync-grid"}" x1="${L}" x2="${W - R}" y1="${f1(y)}" y2="${f1(y)}"/>`);
    out.push(`<text class="csync-tick" x="${L - 4}" y="${f1(y + 4)}" text-anchor="end">${tickUs(v)}</text>`);
  }
  for (const v of [0, sc.spread]) {
    const y = yBot(v);
    out.push(`<line class="${v === 0 ? "csync-zero" : "csync-grid"}" x1="${L}" x2="${W - R}" y1="${f1(y)}" y2="${f1(y)}"/>`);
    out.push(`<text class="csync-tick" x="${L - 4}" y="${f1(y + 4)}" text-anchor="end">${tickUs(v)}</text>`);
  }
  for (let k = 0; k <= PERIODS; k += PERIODS / 2) {
    const t = k * r.params.tau;
    out.push(`<line class="csync-grid" x1="${f1(x(t))}" x2="${f1(x(t))}" y1="${BOT[1]}" y2="${BOT[1] + 4}"/>`);
    out.push(`<text class="csync-tick" x="${f1(x(t))}" y="${AXIS_Y}" text-anchor="${k === 0 ? "start" : k === PERIODS ? "end" : "middle"}">${secs(t)}</text>`);
  }
  ser.v.forEach((vals, i) => {
    const pts = ser.t.map((t, k) => `${f1(x(t))},${f1(yTop(vals[k]))}`).join(" ");
    out.push(`<polyline class="csync-clock csync-p${i}" points="${pts}"/>`);
  });
  out.push(`<polyline class="csync-spread" points="${ser.t.map((t, k) => `${f1(x(t))},${f1(yBot(ser.spread[k]))}`).join(" ")}"/>`);
  const yb = yBot(r.bound);
  out.push(`<line class="csync-bound" x1="${L}" x2="${W - R}" y1="${f1(yb)}" y2="${f1(yb)}"/>`);
  const label =
    `Simulated clocks of four processes on a ${TOPO_WORD[r.params.topology]} over ${secs(HR)}, ` +
    `resynchronized every ${secs(r.params.tau)} with delay jitter up to ${us(r.params.xi)}. ` +
    `After a startup of ${secs(r.start)} the largest spread is ${us(r.spread)}; the bound d(2κτ + ξ) is ${us(r.bound)}.`;
  return `<svg class="csync-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${out.join("")}</svg>`;
}

function panel(r: Run, sc: { off: number; spread: number }): string {
  return (
    `<div class="csync-panel" data-topology="${r.params.topology}" data-tau="${r.params.tau}">` +
    `<p class="csync-ptitle">${TOPO_LABEL[r.params.topology]}, τ = ${secs(r.params.tau)}</p>` +
    chart(r, sc) +
    `<p class="csync-pnote">Largest spread <b>${us(r.spread)}</b>, bound d(2κτ + ξ) = ${us(r.bound)}</p>` +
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

export const caption = (xiUs: number, seed: number): string =>
  `Simulation of Lamport's rules IR1′ and IR2′ with four processes whose clocks run at fixed rates spread over ±90 ppm (κ = 100 ppm) and start up to 1 ms apart; the same seed (${seed}) in every panel. Every τ seconds each process sends its clock reading to each neighbour; a message takes 20 µs (the known minimum μ) plus a uniform random delay below ξ = ${xiUs} µs, and the receiver sets its clock to max(C, Tₘ + μ). Each run lasts ${PERIODS} periods. Upper half: each clock's offset from the mean of the four. Lower half: the spread, fastest minus slowest, with the bound dashed. All panels share both scales (µs). The shaded startup lasts d(τ + μ + ξ), the exact form of the paper's τd; values during it are clipped to the scale.`;

export function render(props: Props = {}): string {
  const xiUs = Number.isFinite(Number(props.xi)) && props.xi !== undefined ? Number(props.xi) : XI_US;
  const seed = Number.isInteger(Number(props.seed)) && props.seed !== undefined ? Number(props.seed) : SEED;
  const rs = runs(xiUs, seed);
  const sc = scales(rs);
  return (
    `<figure class="csync">` +
    `<ul class="csync-legend">${legend()}</ul>` +
    `<div class="csync-panels">${rs.map((r) => panel(r, sc)).join("")}</div>` +
    `<figcaption>${esc(caption(xiUs, seed))}</figcaption></figure>`
  );
}
