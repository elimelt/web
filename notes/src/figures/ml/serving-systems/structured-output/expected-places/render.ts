// The places as stacked squares along P(L), and a cut the reader can move.

import { count } from "#lib/format.ts";
import data from "../../../../../../content/ml/serving-systems/structured-output/places.json" with { type: "json" };
import { BINS, BOTH, EXACT, FILTER, NEITHER, bins, edge, split, type Side } from "./model.ts";

export const B = bins(data);
const TALL = Math.max(...B.map((b) => b.reduce((s, x) => s + x, 0)));
/** Bottom to top: the places where only one of the two is right are what the figure is about. */
const ORDER: [number[], string][] = [[[EXACT], "ep-exact"], [[FILTER], "ep-filter"], [[BOTH, NEITHER], "ep-same"]];
/** A line to read the height of the columns by. */
const MARK = 40;
export const START = 30;

const pc = (x: number): string => `${Math.round(x * 100)}`;
export const probability = (p: number): string => (p >= 0.095 ? `${Math.round(p * 100)}%` : `${Number((p * 100).toPrecision(p >= 0.0095 ? 2 : 1))}%`);

function barsSvg(): string {
  const out = B.map((b, i) => {
    let y = TALL;
    return ORDER.map(([kinds, cls]) => {
      const n = kinds.reduce((s, k) => s + b[k], 0);
      if (!n) return "";
      y -= n;
      return `<rect class="${cls}" x="${i + 0.06}" y="${y}" width="0.88" height="${n}"/>`;
    }).join("");
  }).join("");
  return `<svg viewBox="0 0 ${BINS} ${TALL}" preserveAspectRatio="none" aria-hidden="true">${out}</svg>`;
}

function side(s: Side, where: string): string {
  if (!s.places) return `<span class="ep-where">${where}</span> no places`;
  const bar = (x: number, cls: string, name: string) => `<span class="ep-row"><span>${name}</span><span class="ep-track"><i class="${cls}" style="width:${(x * 100).toFixed(1)}%"></i></span><b>${pc(x)}%</b></span>`;
  return `<span class="ep-where">${where}: ${count(s.places)} places</span>${bar(s.filter, "ep-filter", "filter")}${bar(s.exact, "ep-exact", "exact")}`;
}

export function sidesHtml(cut: number): string {
  const [left, right] = split(B, cut);
  const p = probability(edge(cut));
  return `<p>${side(left, `Below ${p}`)}</p><p>${side(right, `From ${p}`)}</p>`;
}

export function render(): string {
  const ticks = [-5, -4, -3, -2, -1, 0].map((e) => `<span style="left:${((e + 5) / 5) * 100}%">${["0.001%", "0.01%", "0.1%", "1%", "10%", "100%"][e + 5]}</span>`).join("");
  return `<p class="ep-key"><span>The author’s word is the most likely under</span> <span><i class="ep-exact"></i>exact conditioning only</span> <span><i class="ep-filter"></i>the filter only</span> <span><i class="ep-same"></i>both or neither</span></p>
<div class="ep-plot">${barsSvg()}<span class="ep-mark" style="bottom:${((MARK / TALL) * 100).toFixed(2)}%">${MARK} places</span><span class="ep-cut" data-part="line" style="left:${(START / BINS) * 100}%"></span></div>
<input type="range" name="cut" min="0" max="${BINS}" value="${START}" aria-label="Where to divide the places" disabled>
<p class="ep-axis">${ticks}</p>
<p class="ep-name">P(L), the probability of the eighteen names together without a filter</p>
<div class="ep-sides" data-part="sides">${sidesHtml(START)}</div>`;
}
