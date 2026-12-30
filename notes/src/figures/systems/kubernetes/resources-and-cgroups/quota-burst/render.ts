// Markup of the burst: four CPUs on a time line, and under them, on the same
// line, how long 90 real bursts took at the same setting.

import { CPUS, LIMITS, START, THREADS, WORK, finish, keyOf, limitOf, quantile, simulate, type Setting } from "./model.ts";
import measured from "./measured.json" with { type: "json" };

/** The time line's end; the slowest real burst took 209.5 ms. */
const END = 220;
const pct = (t: number): string => `${((100 * t) / END).toFixed(2)}%`;
const ms = (t: number): string => `${Number(t.toFixed(1))} ms`;
export const walls = (s: Setting): number[] => (measured as Record<string, number[]>)[keyOf(s)];

export function plotHtml(s: Setting): string {
  const limit = limitOf(s);
  const runs = simulate(s.threads, WORK, limit);
  const rows = Array.from({ length: CPUS }, (_, i) => {
    let at = 0;
    const bars = (runs[i] ?? []).map(({ from, to }) => {
      const label = from - at > 40 && i === 0 ? "<b>waits</b>" : "";
      const wait = from - at > 1e-6 ? `<i class="qb-wait" style="left:${pct(at)};width:${pct(from - at)}">${label}</i>` : "";
      at = to;
      return `${wait}<i class="qb-run" style="left:${pct(from)};width:${pct(to - from)}"></i>`;
    });
    return `<div class="qb-row"><span>CPU ${i}</span><div>${bars.join("") || "<em>idle</em>"}</div></div>`;
  }).join("");
  const refills = Number.isFinite(limit.quota) ? Array.from({ length: Math.floor((END - 1) / limit.period) + 1 }, (_, i) => `<i style="left:${pct(i * limit.period)}"></i>`).join("") : "";
  const dots = walls(s)
    .map((w, i) => `<i style="left:${pct(w)};top:${((i * 37) % 90) + 5}%"></i>`)
    .join("");
  const mark = limit.period === 100 && refills ? " refill" : "";
  const axis = [0, 100, 200].map((t) => `<b class="${mark.trim()}" style="${t < 200 ? `left:${pct(t)}` : `right:${pct(END - t)}`}">${t ? `${t} ms` : "0"}${mark && t < 200 ? `,${mark}` : ""}</b>`).join("");
  const end = finish(runs);
  const summary = `Drawn: ${s.threads} ${s.threads === 1 ? "thread" : "threads"} of ${WORK} ms each, limit ${s.limit}, done after ${ms(end)}. Measured: ${sentence(s)}`;
  return `<div class="qb-plot${s.kernel === "short" ? " qb-short" : ""}" role="img" aria-label="${summary}"><div class="qb-refills" aria-hidden="true">${refills}</div>${rows}
<div class="qb-row qb-real"><span>90 timed bursts</span><div>${dots}</div></div>
<div class="qb-row qb-axis"><span></span><div>${axis}</div></div></div>`;
}

export function fileHtml(s: Setting): string {
  const { quota, period } = limitOf(s);
  const max = Number.isFinite(quota) ? `${quota * 1000} ${period * 1000}` : "max 100000";
  return `<code>cpu.max = ${max}</code>${s.kernel === "burst" ? " <code>cpu.max.burst = 100000</code>" : ""}`;
}

function sentence(s: Setting): string {
  const w = walls(s);
  return `half took more than ${Math.round(quantile(w, 0.5))} ms, one in ten more than ${Math.round(quantile(w, 0.9))} ms.`;
}

export function wordsHtml(s: Setting): string {
  const { quota, period, burst } = limitOf(s);
  const need = s.threads * WORK;
  const needs = `${s.threads > 1 ? `${s.threads} × ${WORK} = ` : ""}${need} ms of CPU needed`;
  const allowed = !Number.isFinite(quota) ? "no quota" : `a quota of ${quota} ms every ${period} ms${burst ? `, and up to ${burst} ms carried over` : ""}`;
  return `<b>${needs}, ${allowed}.</b> Each dot is one measured burst, placed at its duration: ${sentence(s)}`;
}

export function render(): string {
  const group = (name: string, title: string, values: readonly (string | number)[], on: string): string =>
    `<fieldset disabled><legend>${title}</legend>${values.map((v) => `<label><input type="radio" name="qb-${name}" value="${v}"${String(v) === on ? " checked" : ""}><span>${v}</span></label>`).join("")}</fieldset>`;
  return `<div class="qb-set">${group("threads", "Threads, 30 ms of CPU each", THREADS, String(START.threads))}${group("limit", "CPU limit", LIMITS, START.limit)}<p data-part="file">${fileHtml(START)}</p></div>
<div data-part="plot">${plotHtml(START)}</div>
<p class="qb-words" data-part="words" aria-live="polite">${wordsHtml(START)}</p>`;
}
