// A still: the average final cut, after each note placed, if the rest were
// placed by coin tosses. The scale is in links, and doesn't start at 0. Twelve
// runs that toss for every note, and one that picks a side.

import data from "../../../../../../content/math/probability/linearity-of-expectation-experiments/promise.json" with { type: "json" };

export { data };
/** Of a million tossed cuts of the same graph, from graph.txt. */
export const MOST = 777;
/** The best split any search found, from graph.txt. */
export const BEST = 973;
export const LOW = 610;
export const HIGH = 990;
const last = data.greedy.length - 1;

export const X = (placed: number): number => (placed / last) * 100;
export const Y = (cut: number): number => ((HIGH - cut) / (HIGH - LOW)) * 100;
const line = (twice: number[]): string => twice.map((v, k) => `${k ? "L" : "M"}${X(k).toFixed(2)} ${Y(v / 2).toFixed(2)}`).join("");

export function render(): string {
  const end = data.greedy[last] / 2, half = data.links / 2;
  const rule = (at: number, cls: string, text: string) => `<i class="cp-rule" style="top:${Y(at)}%"></i><span class="${cls}" style="top:${Y(at)}%">${text}</span>`;
  const share = (cut: number) => `${Math.round((cut / data.links) * 100)}%`;
  const ticks = [0.45, 0.5, 0.55, 0.6, 0.65, 0.7].map((f) => `<span class="cp-tick" style="top:${Y(f * data.links).toFixed(2)}%">${Math.round(f * 100)}%</span>`).join("");
  return `<p class="cp-title">Share of the ${data.links.toLocaleString("en-US")} links that run between the groups, on average, if each remaining note is placed by a coin toss</p>
<div class="cp-plot" role="img" aria-label="All lines start at ${half} links. Twelve runs that place every note by a coin toss end between ${Math.min(...data.tossed.map((t) => t[last])) / 2} and ${Math.max(...data.tossed.map((t) => t[last])) / 2}. The run that picks the better side each time never goes down, and ends at ${end}.">
${ticks}${rule(half, "cp-under", `half, ${half}`)}${rule(MOST, "cp-over", `best of a million random splits, ${MOST}`)}${rule(BEST, "cp-over", `best split found, ${BEST}`)}
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${data.tossed.map((t) => `<path class="cp-tossed" d="${line(t)}"/>`).join("")}<path class="cp-chosen" d="${line(data.greedy)}"/></svg>
<b class="cp-end" style="top:${Y(end)}%">${end}, ${share(end)}</b><span class="cp-name cp-green" style="right:42%;top:${Y(860)}%">better side each time</span><span class="cp-name" style="right:0;top:${Y(634)}%">twelve runs, all by coin toss</span>
</div>
<div class="cp-axis"><span>0</span><span>notes placed</span><span>${last}</span></div>`;
}
