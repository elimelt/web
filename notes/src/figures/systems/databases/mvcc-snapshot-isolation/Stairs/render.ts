import { NOW, states, steps } from "./model.ts";

const pct = (x: number) => `${((100 * x) / NOW).toFixed(2)}%`;

export function stairsHtml(idle: number): string {
  const s = states(idle);
  const bars = steps.map(({ from, to }, i) => `<i class="st-${s[i]}" style="top:${i * 11}px;left:${pct(from)};width:${pct((to ?? NOW) - from)}"></i>`).join("");
  return `${bars}<b class="st-idle" style="left:${pct(idle)}"></b><b class="st-now"></b>`;
}

export function countHtml(idle: number): string {
  const s = states(idle);
  const n = (k: string) => s.filter((x) => x === k).length;
  return `<span><i class="st-seen"></i><b>${n("seen")}</b> visible to a snapshot</span> <span><i class="st-held"></i><b>${n("held")}</b> visible to neither, kept</span> <span><i class="st-gone"></i><b>${n("gone")}</b> removable</span>`;
}

export const render = (idle: number): string => `
<p class="st-count" data-part="count" aria-live="polite">${countHtml(idle)}</p>
<div class="st-ends"><span data-part="label" style="--at:${idle / NOW}">idle transaction’s snapshot</span><span>now</span></div>
<div class="st-plot" data-part="plot" aria-hidden="true">${stairsHtml(idle)}</div>
<input type="range" name="idle" min="0" max="1" step="0.005" value="${idle / NOW}" aria-label="When the idle transaction took its snapshot">
<p class="st-axis"><span>0</span><span>217,072 updates to the table</span></p>`;
