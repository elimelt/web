// Markup for the transfer-time figure, a static figure: a 3 x 3 grid of
// panels, link rate by round-trip time, each a log-log chart of time to the
// last byte against message size with the measured medians, the packet-level
// model's curves and the bandwidth-delay product. Everything is computed at
// build time from the model and the recorded runs; no script loads.

import { esc, num } from "../../shared/format";
import {
  IW,
  RATES,
  RTTS,
  MSS,
  bdpBytes,
  floorMs,
  idleMs,
  restartWindow,
  windowFor,
  measured,
  modelMs,
  segmentArrivals,
  sizeLabel,
  type Cc,
  type Mode,
  type Path,
  type Point,
} from "./model";

export const W = 240;
export const H = 180;
export const M = { left: 50, right: 8, top: 8, bottom: 24 };
const X0 = Math.log10(512);
const X1 = Math.log10(128 << 20);
const Y0 = Math.log10(0.5);
const Y1 = Math.log10(20000);
const plotW = W - M.left - M.right;
const plotH = H - M.top - M.bottom;
export const sx = (n: number) => M.left + ((Math.log10(n) - X0) / (X1 - X0)) * plotW;
export const sy = (ms: number) => M.top + (1 - (Math.log10(Math.max(ms, 1e-6)) - Y0) / (Y1 - Y0)) * plotH;
const f1 = (v: number) => v.toFixed(1);

export const MODES: { mode: Mode; cls: string; label: string }[] = [
  { mode: "fresh", cls: "xfer-blue", label: "new connection" },
  { mode: "idle", cls: "xfer-orange", label: "open, after 1 s idle" },
  { mode: "warm", cls: "xfer-green", label: "open, window already grown" },
  { mode: "udp", cls: "xfer-gray", label: "UDP burst, one way" },
];

/** Milliseconds as a tick label. */
export function msLabel(ms: number): string {
  if (ms >= 1000) return `${num(ms / 1000, ms >= 10000 ? 0 : 1)} s`;
  if (ms >= 10) return `${num(ms, 0)} ms`;
  return `${num(ms, ms >= 1 ? 1 : 2)} ms`;
}

/** Starting windows for the open-connection curves: the measured window, and the window after the idle restart. */
export function windows(p: Path, cc: Cc): { warm: number; idle: number } {
  const w = windowFor(p, cc);
  if (!w) return { warm: 1e9, idle: 1e9 };
  return { warm: w.cwnd, idle: restartWindow(w.cwnd, w.rto_ms, idleMs(p), cc) };
}

/** Model curves sampled densely across the size axis. */
export function curves(p: Path, cc: Cc) {
  const ns: number[] = [];
  // A quarter-octave step: smooth at panel size, and half the markup of an eighth.
  for (let e = Math.log2(1024); e <= Math.log2(64 << 20) + 1e-9; e += 0.25) ns.push(Math.round(2 ** e));
  const segs = Math.ceil(ns[ns.length - 1] / MSS);
  const w = windows(p, cc);
  const fresh = segmentArrivals(p, IW, "fresh", segs);
  const open = segmentArrivals(p, w.warm, "open", segs);
  const restart = segmentArrivals(p, w.idle, "open", segs);
  return {
    ns,
    floor: ns.map((n) => floorMs(p, n)),
    fresh: ns.map((n) => modelMs(p, n, IW, "fresh", fresh)),
    warm: ns.map((n) => modelMs(p, n, w.warm, "open", open)),
    // BBR keeps its window across idle time, so its idle curve is the warm one.
    idle: w.idle !== w.warm ? ns.map((n) => modelMs(p, n, w.idle, "open", restart)) : null,
  };
}

function line(ns: number[], ms: number[], cls: string): string {
  const d = ns.map((n, i) => `${i ? "L" : "M"}${f1(sx(n))} ${f1(sy(ms[i]))}`).join("");
  return `<path class="${cls}" d="${d}"/>`;
}

function dots(pts: Point[], cls: string): string {
  const out = [`<g class="xfer-series ${cls}">`];
  for (const q of pts) {
    const x = f1(sx(q.n));
    if (q.max / q.min > 1.02) out.push(`<line class="xfer-whisker" x1="${x}" x2="${x}" y1="${f1(sy(q.min))}" y2="${f1(sy(q.max))}"/>`);
    out.push(`<circle cx="${x}" cy="${f1(sy(q.med))}" r="2.6"/>`);
  }
  out.push(`</g>`);
  return out.join("");
}

/** Tick positions: sizes and times every few decades, so a small panel stays legible. */
export const X_TICKS = [1 << 10, 1 << 18, 1 << 26];
export const Y_TICKS = [1, 100, 10000];

/** One panel: the chart for one link rate and round-trip time. */
export function chart(rate: number, rtt: number, cc: Cc): string {
  const p: Path = { rateMbit: rate, rttMs: rtt };
  const out: string[] = [];
  for (let e = Math.ceil(Y0); e <= Math.floor(Y1); e++) {
    const y = f1(sy(10 ** e));
    out.push(`<line class="xfer-grid" x1="${M.left}" x2="${W - M.right}" y1="${y}" y2="${y}"/>`);
  }
  for (const ms of Y_TICKS) out.push(`<text class="xfer-tick" x="${M.left - 4}" y="${(sy(ms) + 4).toFixed(1)}" text-anchor="end">${msLabel(ms)}</text>`);
  for (let k = 10; k <= 26; k += 4) {
    const x = f1(sx(2 ** k));
    out.push(`<line class="xfer-grid" x1="${x}" x2="${x}" y1="${M.top}" y2="${H - M.bottom}"/>`);
  }
  X_TICKS.forEach((n, i) => {
    const anchor = i === 0 ? "start" : i === X_TICKS.length - 1 ? "end" : "middle";
    const x = i === 0 ? sx(n) - 4 : i === X_TICKS.length - 1 ? sx(n) + 4 : sx(n);
    out.push(`<text class="xfer-tick" x="${f1(x)}" y="${H - M.bottom + 15}" text-anchor="${anchor}">${sizeLabel(n)}</text>`);
  });
  // The bandwidth-delay product: below it the round trips dominate, above it L/R does.
  const bdp = bdpBytes(p);
  const xb = sx(bdp);
  out.push(`<line class="xfer-bdp" x1="${f1(xb)}" x2="${f1(xb)}" y1="${M.top}" y2="${H - M.bottom}"/>`);
  const right = xb > W - M.right - 70;
  out.push(`<text class="xfer-label" x="${f1(right ? xb - 3 : xb + 3)}" y="${M.top + 11}" text-anchor="${right ? "end" : "start"}">BDP ${sizeLabel(Math.round(bdp))}</text>`);
  const c = curves(p, cc);
  out.push(line(c.ns, c.floor, "xfer-curve xfer-floor"));
  out.push(line(c.ns, c.warm, "xfer-curve xfer-green-line"));
  if (c.idle) out.push(line(c.ns, c.idle, "xfer-curve xfer-orange-line"));
  out.push(line(c.ns, c.fresh, "xfer-curve xfer-blue-line"));
  for (const m of [...MODES].reverse()) out.push(dots(measured(p, m.mode, cc), m.cls));
  return `<svg viewBox="0 0 ${W} ${H}" class="xfer-chart" role="img" aria-label="${esc(describe(rate, rtt, cc))}">${out.join("")}</svg>`;
}

/** A text equivalent of one panel: the measured new-connection times. */
export function describe(rate: number, rtt: number, cc: Cc): string {
  const p: Path = { rateMbit: rate, rttMs: rtt };
  const fresh = measured(p, "fresh", cc).map((q) => `${sizeLabel(q.n)} ${msLabel(q.med)}`);
  return `Time to the last byte against message size, log-log, at ${rate} Mbit/s and a ${rtt} ms round trip (BDP ${sizeLabel(Math.round(bdpBytes(p)))}). Measured on a new connection: ${fresh.join(", ")}.`;
}

const rateLabel = (r: number) => (r >= 1000 ? `${r / 1000} Gbit/s` : `${r} Mbit/s`);

export function panel(rate: number, rtt: number, cc: Cc): string {
  return `<div class="xfer-panel"><div class="xfer-ptitle"><b>${rateLabel(rate)}</b>, ${rtt} ms round trip</div>${chart(rate, rtt, cc)}</div>`;
}

export function legend(cc: Cc): string {
  return `<div class="xfer-legend" aria-hidden="true">${MODES.map(
    (m) => `<span class="${m.cls}-key">● ${esc(m.label)}</span>`,
  ).join("")}<span class="xfer-key-line">lines: model${cc === "bbr" ? " (BBR keeps its window when idle)" : ""}; dashed gray: one-way floor d + L/R; dotted: BDP</span></div>`;
}

// ---------- figure ----------

export interface Props {
  cc?: unknown;
}

export function render(props: Props = {}): string {
  const cc: Cc = props.cc === "bbr" ? "bbr" : "cubic";
  const panels = RATES.flatMap((rate) => RTTS.map((rtt) => panel(rate, rtt, cc))).join("");
  return `<figure class="xfer" data-cc="${cc}">
${legend(cc)}
<div class="xfer-grid3">${panels}</div>
<figcaption>Rows: link rate; columns: round-trip time. Each panel plots the time to the last byte (log scale) against message size from 1 KiB to 64 MiB (log scale), with the same axes in every panel. Dots: median of 5 runs on the Linux TCP stack with ${cc === "bbr" ? "BBR" : "CUBIC"} as the sender's congestion controller, across a user-space emulated link; whiskers min to max; sizes that would take more than 4 s were not run. Lines: the packet-level slow-start model in the text, computed at build time; open connections start from the window measured on the connection. The model omits the 4 MiB send-buffer limit that slows large transfers at 1 Gbit/s and 100 ms.</figcaption>
</figure>`;
}
