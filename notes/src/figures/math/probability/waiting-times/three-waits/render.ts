// A still: the share of waits not over yet, on a logarithmic scale, for three
// waits measured by waits.py. Time is in multiples of each wait's own mean.

import data from "../../../../../../content/math/probability/waiting-times-experiments/waits.json" with { type: "json" };

/** Right edge in means, and how many powers of ten the height covers. */
export const FAR = 6;
export const DECADES = 3;
export const x = (means: number): number => (means / FAR) * 100;
export const y = (share: number): number => (-Math.log10(share) / DECADES) * 100;

export function path(curve: number[][]): string {
  const inside = curve.filter(([t]) => t <= FAR);
  return inside.map(([t, s], i) => `${i ? "L" : "M"}${x(t).toFixed(2)} ${y(s).toFixed(2)}`).join("");
}

const curves = [
  { key: "repeat", cls: "blue", name: "two hashes that begin alike", at: [2.85, 0.0032] },
  { key: "zeros", cls: "ink", name: "a hash with ten zero bits", at: [3.2, 0.0045] },
  { key: "commits", cls: "orange", name: "the next commit to CPython", at: [3.15, 0.125] },
] as const;

export function render(): string {
  const lines = curves.map((c) => `<path class="tw-${c.cls}" fill="none" stroke="currentColor" d="${path(data[c.key].curve)}"/>`).join("");
  const names = curves.map((c) => `<span class="tw-name tw-${c.key} tw-${c.cls}" style="left:${x(c.at[0])}%;top:${y(c.at[1])}%">${c.name}</span>`).join("");
  const rows = [[1, "all"], [0.1, "10%"], [0.01, "1%"], [0.001, "0.1%"]].map(([s, t]) => `<i class="tw-row" style="top:${y(Number(s))}%"></i><span class="tw-tick" style="top:${y(Number(s))}%">${t}</span>`).join("");
  const ticks = [0, 1, 2, 3, 4, 5, 6].map((t) => `<span style="left:${x(t)}%">${t}</span>`).join("");
  return `<p class="tw-title">Waits that aren't over yet</p>
<div class="tw-plot" role="img" aria-label="Share of waits still going against time, on a logarithmic scale. Waiting for a hash with ten zero bits gives a straight line. Waiting for two hashes that begin alike bends downward. Gaps between commits bend upward.">${rows}
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="tw-law" fill="none" stroke="currentColor" d="M0 0L100 ${y(Math.exp(-FAR)).toFixed(2)}"/>${lines}</svg>${names}</div>
<div class="tw-axis" aria-hidden="true">${ticks}</div>
<p class="tw-under">time waited, in multiples of that wait's own mean</p>`;
}
