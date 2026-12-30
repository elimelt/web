// Still: a dot for each configuration, stacked in bins of one percent.
import { BINS, FROM, GAINS, TO } from "./model.ts";

export function render(): string {
  const n = TO - FROM;
  const at = (g: number) => `${+((100 * (g - FROM)) / n).toFixed(2)}%`;
  const bins = BINS.map((count) => `<span>${"<i></i>".repeat(count)}</span>`).join("");
  const ticks = [0, 5, 10, 15].map((g) => `<span style="left:${at(g)}">${g ? `${g}%` : "same"}</span>`).join("");
  return `<p class="tp-top">One dot per configuration: its time in the second pass relative to the first</p>
<div class="tp-plot" role="img" aria-label="${GAINS.length} dots, all on the faster side, from ${GAINS[0].toFixed(0)}% to ${GAINS.at(-1)!.toFixed(0)}%"><div class="tp-bins" style="grid-template-columns:repeat(${n},1fr)">${bins}</div><div class="tp-zero" style="left:${at(0)}"></div>
<span class="tp-side tp-left" style="right:calc(100% - ${at(0)})">slower</span><span class="tp-side tp-right" style="left:${at(0)}">faster in the second pass</span></div>
<div class="tp-ticks" aria-hidden="true">${ticks}</div>`;
}
