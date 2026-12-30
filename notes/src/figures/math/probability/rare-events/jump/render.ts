// Markup: every day is a strip as long as it took, cut into its jobs, with the longest job in orange.

import { LIMIT, days, total, type Law } from "./model.ts";

export const START = 1;
/** Minutes across the drawing. A longer day runs off its right edge. */
export const WIDE = 240;

export function strip(day: readonly number[]): { odd: string; even: string; longest: string; label: string; total: string } {
  const big = day.indexOf(Math.max(...day));
  const d = { odd: "", even: "", longest: "" };
  let at = 0;
  day.forEach((x, i) => {
    const from = Math.min(at, WIDE);
    const to = Math.min((at += x), WIDE);
    if (to > from) d[i === big ? "longest" : i % 2 ? "odd" : "even"] += `M${from.toFixed(2)} 0H${to.toFixed(2)}V1H${from.toFixed(2)}Z`;
  });
  return { ...d, label: day[big] < 10 ? day[big].toFixed(1) : day[big].toFixed(0), total: total(day).toFixed(0) };
}

const LAWS: [Law, string, string][] = [
  ["exponential", "Exponential jobs", "150 minutes or more: one day in 170,000"],
  ["heavy", "Heavy-tailed jobs", "150 minutes or more: one day in 590"],
];

export function rows(law: Law, round: number): string {
  return days(law, round)
    .map((day, i) => {
      const s = strip(day);
      return `<div class="rj-row${i === 0 ? " rj-usual" : ""}"><svg viewBox="0 0 ${WIDE} 1" preserveAspectRatio="none" role="img" aria-label="${i === 0 ? "An ordinary day" : "An overloaded day"}: ${s.total} minutes, longest job ${s.label}"><path class="rj-even" d="${s.even}"/><path class="rj-odd" d="${s.odd}"/><path class="rj-longest" d="${s.longest}"/></svg><b aria-hidden="true">${s.label}</b></div>`;
    })
    .join("");
}

const pct = (x: number): number => (x / WIDE) * 100;

export function render(): string {
  const ticks = [0, 50, 100, 150, 200].map((x) => `<span style="left:${pct(x)}%">${x}${x === 200 ? " min" : ""}</span>`).join("");
  return `${LAWS.map(
    ([law, name, odds]) => `<div class="rj-law"><p class="rj-name"><span><b>${name}</b> <small>${odds}</small></span><small class="rj-head">longest</small></p>
<div class="rj-days" data-part="${law}">${rows(law, START)}</div><div class="rj-limit" aria-hidden="true"><i style="left:${pct(LIMIT)}%"></i></div></div>`,
  ).join("\n")}
<div class="rj-ticks" aria-hidden="true"><div>${ticks}</div></div>
<div class="rj-foot"><p>In each group, the pale strip on top is an ordinary day and the four below are overloaded ones. A strip is 100 jobs end to end, with the longest in <span class="rj-orange">orange</span>, cut off at ${WIDE} minutes.</p><button type="button" name="again" disabled>Other days</button></div>`;
}
