// Markup: every day is a strip as long as it took, cut into its jobs, with the longest job in orange.

import { CAPS, LIMIT, ODDS, days, stopped, total, type Law } from "./model.ts";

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

const LAWS: [Law, string][] = [
  ["exponential", "Exponential jobs"],
  ["heavy", "Heavy-tailed jobs"],
];

export const odds = (law: Law, cap: number): string => `150 minutes or more: one day in ${ODDS[law][CAPS.indexOf(cap)]}`;

export function rows(law: Law, round: number, cap = 0): string {
  return days(law, round)
    .map((day, i) => {
      const s = strip(stopped(day, cap));
      return `<div class="rj-row${i === 0 ? " rj-usual" : ""}"><svg viewBox="0 0 ${WIDE} 1" preserveAspectRatio="none" role="img" aria-label="${i === 0 ? "An ordinary day" : "An overloaded day"}: ${s.total} minutes, longest job ${s.label}"><path class="rj-even" d="${s.even}"/><path class="rj-odd" d="${s.odd}"/><path class="rj-longest" d="${s.longest}"/></svg><b aria-hidden="true">${s.label}</b></div>`;
    })
    .join("");
}

const pct = (x: number): number => (x / WIDE) * 100;

export function render(): string {
  const ticks = [0, 50, 100, 150, 200].map((x) => `<span style="left:${pct(x)}%">${x}${x === 200 ? " min" : ""}</span>`).join("");
  const caps = CAPS.map((c) => `<label><input type="radio" name="cap" value="${c}"${c ? "" : " checked"} disabled>${c ? `${c} min` : "none"}</label>`).join("");
  return `<fieldset class="rj-caps"><legend>Time limit for each job</legend>${caps}</fieldset>
${LAWS.map(
    ([law, name]) => `<div class="rj-law"><p class="rj-name"><span><b>${name}</b> <small data-part="${law}-odds">${odds(law, 0)}</small></span><small class="rj-head">longest</small></p>
<div class="rj-days" data-part="${law}">${rows(law, START)}</div><div class="rj-limit" aria-hidden="true"><i style="left:${pct(LIMIT)}%"></i></div></div>`,
  ).join("\n")}
<div class="rj-ticks" aria-hidden="true"><div>${ticks}</div></div>
<div class="rj-foot"><p>In each group, the pale strip on top is an ordinary day and the four below are days that took 150 minutes or more without a time limit. A strip is 100 jobs end to end, with the longest in <span class="rj-orange">orange</span>. The drawing ends at ${WIDE} minutes.</p><button type="button" name="again" disabled>Draw other days</button></div>`;
}
