// Mean NDCG@10 on each of the 15 test splits, one row a model and loss.

import data from "./data.json" with { type: "json" };

export const LEFT = 0.52;
export const RIGHT = 0.86;
const GROUPS: [string, string][] = [
  ["no model", ""],
  ["linear", "Linear model"],
  ["trees", "Boosted trees"],
];

export const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
export const spread = (xs: number[]): number => Math.sqrt(xs.reduce((a, b) => a + (b - mean(xs)) ** 2, 0) / (xs.length - 1));
const at = (v: number): string => `${((100 * (v - LEFT)) / (RIGHT - LEFT)).toFixed(2)}%`;

export function render(): string {
  const ticks = [0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85];
  const lines = ticks.map((v) => `<i class="ls-line" style="left:${at(v)}"></i>`).join("");
  const rows = GROUPS.map(([model, title]) => {
    const of = data.filter((d) => d.model === model);
    return `${title ? `<p class="ls-model">${title}</p>` : ""}${of
      .map((d) => {
        const dots = d.ndcg10.map((v) => `<i class="ls-dot" style="left:${at(v)}"></i>`).join("");
        return `<div class="ls-row ls-${d.kind}"><span class="ls-loss">${d.loss}</span><span class="ls-strip" aria-hidden="true">${lines}${dots}<i class="ls-mean" style="left:${at(mean(d.ndcg10))}"></i></span><span class="ls-num"><b>${mean(d.ndcg10).toFixed(3)}</b> ± ${spread(d.ndcg10).toFixed(3)}</span></div>`;
      })
      .join("")}`;
  }).join("");
  const axis = `<div class="ls-row ls-axis" aria-hidden="true"><span class="ls-loss"></span><span class="ls-strip">${ticks.map((v) => `<span style="left:${at(v)}">${v.toFixed(2).replace(/^0/, "")}</span>`).join("")}</span><span class="ls-num"></span></div>`;
  return `<div class="ls-row ls-head"><span class="ls-loss"></span><span class="ls-strip-name">NDCG@10, one dot a test split</span><span class="ls-num">mean ± sd</span></div>${rows}${axis}`;
}
