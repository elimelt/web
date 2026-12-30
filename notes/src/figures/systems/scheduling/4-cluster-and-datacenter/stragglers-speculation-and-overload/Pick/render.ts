// The five tasks as buttons. Before a press a row shows what the master is
// told; after it, how long both runs would still take.

import { TASKS, fresh, left, stageEnd, wins, type Running } from "./model.ts";

const MOST_GB = 40;
const MOST_MIN = 48;
const pct = (x: number, of: number): string => `${((100 * x) / of).toFixed(1)}%`;

const runs = (t: Running): string => {
  const [l, n] = [left(t), fresh(t)];
  const bar = (cls: string, m: number, words: string) =>
    `<span class="pk-run"><span>${words}</span><span class="pk-track"><i class="${cls}" style="width:${pct(m, MOST_MIN)}"></i><b>${Math.round(m)} min</b></span></span>`;
  return bar("pk-first", l, "first run") + bar(wins(t) ? "pk-won" : "pk-lost", n, "a copy");
};

export const verdict = (name?: string): string => {
  if (!name) return "One machine is idle. Which task would you copy onto it?";
  const t = TASKS.find((x) => x.name === name)!;
  const ends = `The five are done in <strong>${stageEnd(name)} minutes</strong>`;
  if (!wins(t)) return `The copy of ${name} finishes after the first run and is thrown away. ${ends}, as they would without it.`;
  return stageEnd(name) < stageEnd()
    ? `${name} is done ${left(t) - fresh(t)} minutes sooner. ${ends} instead of ${stageEnd()}.`
    : `${name} is done ${left(t) - fresh(t)} minutes sooner, but D still takes ${left(TASKS[3])}. ${ends}, as they would without it.`;
};

export function render(): string {
  const rows = TASKS.map(
    (t) => `<li><button type="button" name="pick" value="${t.name}" aria-pressed="false" disabled>
<span class="pk-name">${t.name}</span>
<span class="pk-told"><span class="pk-size" style="width:${pct(t.gb, MOST_GB)}"><i style="width:${pct(t.done, t.gb)}"></i></span>
<span>${t.done} of ${t.gb} GB read in ${t.minutes} min</span></span>
<span class="pk-runs">${runs(t)}</span></button></li>`,
  ).join("");
  return `<p data-part="verdict" class="pk-verdict" aria-live="polite">${verdict()}</p><ul>${rows}</ul>
<p class="pk-foot">A normal machine reads 1 GB a minute.</p>`;
}
