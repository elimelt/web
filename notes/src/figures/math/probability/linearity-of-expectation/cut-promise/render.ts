// A still: the average final cut, after each note placed, if the rest were
// tossed. Twelve runs that toss every note, and one that picks a side.

import data from "../../../../../../content/math/probability/linearity-of-expectation-experiments/promise.json" with { type: "json" };

export { data };
/** Of a million tossed cuts of the same graph, from graph.txt. */
export const MOST = 777;
export const LOW = 610;
export const HIGH = 910;
const last = data.greedy.length - 1;

export const X = (placed: number): number => (placed / last) * 100;
export const Y = (cut: number): number => ((HIGH - cut) / (HIGH - LOW)) * 100;
const line = (twice: number[]): string => twice.map((v, k) => `${k ? "L" : "M"}${X(k).toFixed(2)} ${Y(v / 2).toFixed(2)}`).join("");

export function render(): string {
  const end = data.greedy[last] / 2, half = data.links / 2;
  const rule = (at: number, cls: string, text: string) => `<i class="cp-rule" style="top:${Y(at)}%"></i><span class="${cls}" style="top:${Y(at)}%">${text}</span>`;
  return `<p class="cp-title">Links across, on average, if every note still to come is tossed</p>
<div class="cp-plot" role="img" aria-label="All lines start at ${half} links. Twelve tossed runs wander and end between ${Math.min(...data.tossed.map((t) => t[last])) / 2} and ${Math.max(...data.tossed.map((t) => t[last])) / 2}. The run that picks the better side never goes down and ends at ${end}.">
${rule(half, "cp-under", `half, ${half}`)}${rule(MOST, "cp-over", `best of a million tossed cuts, ${MOST}`)}
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${data.tossed.map((t) => `<path class="cp-tossed" d="${line(t)}"/>`).join("")}<path class="cp-chosen" d="${line(data.greedy)}"/></svg>
<b class="cp-end" style="top:${Y(end)}%">${end}</b><span class="cp-name cp-green" style="right:42%;top:${Y(860)}%">better side each time</span><span class="cp-name" style="right:0;top:${Y(634)}%">twelve runs, every note tossed</span>
</div>
<div class="cp-axis"><span>0</span><span>notes placed</span><span>${last}</span></div>`;
}
