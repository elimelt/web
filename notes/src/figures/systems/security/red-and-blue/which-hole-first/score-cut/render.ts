// Markup for the plot: the random thousand above the axis, the exploited ones
// below it, and a cut that runs through both.

import { count } from "#lib/format.ts";
import { PUBLISHED, SIZE, TOP, result, slots, type Group, type Rule } from "./model.ts";

export const START: Rule = { cut: 7, auto: false, total: false };

// One scale for both halves, in per cent of the group. The halves differ in height, not in scale.
export const ROOM: Record<Group, number> = { drawn: 15, exploited: 32 };

export function barsHtml(g: Group, r: Rule): string {
  const h = (n: number): string => `${((n / SIZE[g] / ROOM[g]) * 1e4).toFixed(2)}%`;
  // The picked part stands on the axis, the rest on top of it.
  const foot = g === "drawn" ? "bottom" : "top";
  return slots(g, r).map(({ picked, all }) => `<i><b style="${foot}:0;height:${h(picked)}"></b><s style="${foot}:${h(picked)};height:${h(all - picked)}"></s></i>`).join("");
}

export const cutWords = (cut: number): string => (cut === 0 ? "whatever its score" : `if its score is ${cut} or more`);

const round = (n: number): string => count(n >= 1000 ? Math.round(n / 1000) * 1000 : Math.round(n / 100) * 100);

export function words(r: Rule): { work: string; caught: string; odds: string } {
  const x = result(r);
  const share = x.ofHundred < 10 ? x.ofHundred.toFixed(1).replace(/\.0$/, "") : String(Math.round(x.ofHundred));
  const all = x.ofHundred === 100;
  return {
    work: all ? `Fix them all: ${count(PUBLISHED)} in the year` : `Fix ${share} of every 100: about ${round(x.fixes)} in the year`,
    caught: `${x.caught} of ${SIZE.exploited} caught, ${x.missed} missed`,
    odds: x.caught ? `One in ${Math.round(x.oneIn)} of these fixes closes a hole that is on the list.` : "None of these fixes closes a hole that is on the list.",
  };
}

export function render(): string {
  const w = words(START);
  const ticks = [0, 2, 4, 6, 8].map((n) => `<span style="left:${n * 10}%">${n}</span>`).join("");
  const box = (name: string, text: string): string => `<label><input type="checkbox" name="${name}" disabled><span>${text}</span></label>`;
  return `<p class="sc-rule">Fix it <output data-part="cut-words">${cutWords(START.cut)}</output></p>
<div class="sc-asks">${box("auto", "and an attack on it can be automated")}${box("total", "and it gives full control")}</div>
<p class="sc-head"><span>A random 1,000 of those published in 2026</span><b data-part="work">${w.work}</b></p>
<div class="sc-plot" style="--cut:${START.cut / 10}" data-part="plot">
<div class="sc-bars sc-up" data-part="drawn" aria-hidden="true">${barsHtml("drawn", START)}</div>
<div class="sc-axis"><em>none</em><div><input type="range" name="cut-range" min="0" max="${TOP}" step="0.5" value="${START.cut}" aria-label="Lowest score to fix" aria-valuetext="${cutWords(START.cut)}" disabled>${ticks}<span class="sc-last">10</span></div></div>
<div class="sc-bars sc-down" data-part="exploited" aria-hidden="true">${barsHtml("exploited", START)}</div>
<div class="sc-line" aria-hidden="true"></div>
</div>
<p class="sc-head sc-red"><span>All 291 of them on CISA's list of exploited ones</span><b data-part="caught">${w.caught}</b></p>
<p class="sc-foot" data-part="odds" role="status">${w.odds}</p>
<p class="sc-note">Bars: share of each group by CVSS base score, in steps of half a point, both on one scale. Solid: picked by the rule. None: the record has no score.</p>`;
}
