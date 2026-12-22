// Markup for the lock throughput charts, static figures. Every point comes
// from the recorded benchmark summary, and the build draws the whole chart
// with a legend; no script loads.

import { esc } from "../../shared/format";
import { CORES, LABELS, PRESETS, presetKey, point, value, type Preset } from "./model";

export interface Props {
  preset?: unknown;
}

export const W = 640;
export const H = 280;
// Room for "100M" and the rotated axis title side by side, and for the tick
// labels above the axis title, at the phone font size (20 units).
export const M = { left: 82, right: 16, top: 12, bottom: 44 };
/** Where the rotated y-axis title sits. */
const Y_TITLE_X = 16;

const log = Math.log10;

/** Compact count: 1.2M, 340k, 18M. */
export function short(v: number): string {
  const fmt = (x: number) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(0) : x.toFixed(1).replace(/\.0$/, ""));
  if (v >= 1e9) return `${fmt(v / 1e9)}G`;
  if (v >= 1e6) return `${fmt(v / 1e6)}M`;
  if (v >= 1e3) return `${fmt(v / 1e3)}k`;
  return v.toFixed(0);
}

export interface Scales {
  x: (t: number) => number;
  y: (v: number) => number;
  yTicks: number[];
}

export function scales(p: Preset): Scales {
  // Thread counts are evenly spaced, so the counts up to the cores get half
  // the width rather than a fifth of it.
  const span = Math.max(1, p.threads.length - 1);
  const x = (t: number) => {
    const i = p.threads.indexOf(t);
    if (i < 0) throw new Error(`no thread count ${t} in this chart`);
    return M.left + 10 + (i / span) * (W - M.left - M.right - 20);
  };
  const plotH = H - M.top - M.bottom;
  if (p.metric === "share") {
    // From a tenth or more below the lowest share up to 1 (perfectly fair).
    const lowest = Math.min(...p.locks.flatMap((l) => p.threads.map((t) => point(l, t).share)));
    const lo = Math.max(0, Math.floor((lowest - 0.05) * 10) / 10);
    const yTicks: number[] = [];
    for (let i = Math.round(lo * 10); i <= 10; i++) yTicks.push(i / 10);
    return { x, y: (v) => M.top + ((1 - v) / (1 - lo)) * plotH, yTicks };
  }
  const vals = p.locks.flatMap((l) => p.threads.flatMap((t) => [point(l, t).min, point(l, t).max]));
  const lo = Math.floor(log(Math.max(1, Math.min(...vals))));
  const hi = Math.ceil(log(Math.max(...vals)));
  const y = (v: number) => M.top + (1 - (log(Math.max(v, 1)) - lo) / Math.max(1, hi - lo)) * plotH;
  const yTicks: number[] = [];
  for (let e = lo; e <= hi; e++) yTicks.push(10 ** e);
  return { x, y, yTicks };
}

export function chart(key: string): string {
  const p = PRESETS[key];
  const { x, y, yTicks } = scales(p);
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="ls-chart" role="img" aria-label="${esc(p.metric === "share" ? "Slowest thread's share against thread count" : "Lock acquisitions per second against thread count")}">`,
  ];
  const tmax = p.threads[p.threads.length - 1];
  if (tmax > CORES) {
    const x0 = (x(CORES) + x(p.threads[p.threads.indexOf(CORES) + 1])) / 2;
    out.push(`<rect class="ls-over" x="${x0.toFixed(1)}" y="${M.top}" width="${(W - M.right - x0).toFixed(1)}" height="${H - M.top - M.bottom}"/>`);
    out.push(`<text class="ls-note" x="${(x0 + 6).toFixed(1)}" y="${M.top + 14}">more threads than cores</text>`);
  }
  for (const v of yTicks) {
    const yy = y(v).toFixed(1);
    out.push(`<line class="ls-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    const label = p.metric === "share" ? v.toFixed(1) : short(v);
    out.push(`<text class="ls-tick" x="${M.left - 6}" y="${(+yy + 4).toFixed(1)}" text-anchor="end">${label}</text>`);
  }
  for (const t of p.threads) {
    out.push(`<text class="ls-tick" x="${x(t).toFixed(1)}" y="${H - M.bottom + 17}" text-anchor="middle">${t}</text>`);
  }
  out.push(`<text class="ls-axis" x="${(M.left + W - M.right) / 2}" y="${H - 5}" text-anchor="middle">threads</text>`);
  const yLabel = p.metric === "share" ? "slowest thread's share" : "acquisitions per second";
  const ym = (M.top + H - M.bottom) / 2;
  out.push(`<text class="ls-axis" x="${Y_TITLE_X}" y="${ym}" text-anchor="middle" transform="rotate(-90 ${Y_TITLE_X} ${ym})">${yLabel}</text>`);
  for (const lock of p.locks) {
    const pts = p.threads.map((t) => `${x(t).toFixed(1)},${y(value(point(lock, t), p.metric)).toFixed(1)}`).join(" ");
    out.push(`<g class="ls-series ls-${lock}">`);
    if (p.metric === "throughput") {
      for (const t of p.threads) {
        const q = point(lock, t);
        out.push(`<line class="ls-whisker" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${y(q.min).toFixed(1)}" y2="${y(q.max).toFixed(1)}"/>`);
      }
    }
    out.push(`<polyline points="${pts}"/>`);
    for (const t of p.threads) {
      out.push(`<circle cx="${x(t).toFixed(1)}" cy="${y(value(point(lock, t), p.metric)).toFixed(1)}" r="3"/>`);
    }
    out.push(`</g>`);
  }
  out.push(`</svg>`);
  return out.join("");
}

/** One legend entry per lock, in the order the preset lists them. */
export function legend(key: string): string {
  const rows = PRESETS[key].locks
    .map((lock) => `<li><span class="ls-swatch ls-${lock}"></span><span class="ls-name">${esc(LABELS[lock])}</span></li>`)
    .join("");
  return `<ul class="ls-legend">${rows}</ul>`;
}

/** The chart's text equivalent: each lock's median at every thread count. */
function summary(key: string): string {
  const p = PRESETS[key];
  return p.locks
    .map((lock) => `${LABELS[lock]}: ${p.threads.map((t) => `${t} → ${p.metric === "share" ? point(lock, t).share.toFixed(2) : short(point(lock, t).median)}`).join(", ")}`)
    .join(". ");
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const p = PRESETS[key];
  return `<figure class="ls" data-preset="${key}">
<div class="ls-plot" role="group" aria-label="${esc(summary(key))}">${chart(key)}</div>
${legend(key)}
<figcaption>${esc(p.caption)}</figcaption>
</figure>`;
}
