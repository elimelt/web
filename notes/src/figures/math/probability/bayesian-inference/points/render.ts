// Three throws of five points that leave the same record, version B's: one point is
// the rate, one visitor's point is below it and three are above. The six gaps have
// other widths in each throw, and the sixth point can fall into any of them.

export interface Throw {
  rate: number;
  visitors: [number, number, number, number];
}

export const THROWS: Throw[] = [
  { rate: 34, visitors: [15, 46, 68, 85] },
  { rate: 13, visitors: [8, 27, 56, 91] },
  { rate: 53, visitors: [21, 63, 72, 94] },
];

function line({ rate, visitors }: Throw, first: boolean): string {
  const edges = [0, ...[...visitors, rate].sort((a, b) => a - b), 100];
  const dots = visitors.map((x) => `<i class="bq-dot${x < rate ? " bq-yes" : ""}" style="left:${x}%"></i>`).join("");
  const gaps = edges.slice(1).map((to, i) => `<span class="${to <= rate ? "bq-yes" : ""}" style="left:${edges[i]}%;width:${to - edges[i]}%">${i + 1}</span>`).join("");
  return `<div class="bq-throw"><div class="bq-gaps">${gaps}</div><i class="bq-rate" style="left:${rate}%"></i>${first ? `<b style="left:${rate}%">the rate</b>` : ""}${dots}</div>`;
}

export function render(): string {
  return `<div role="img" aria-label="Three lines from 0 to 100%, each with five points thrown on it. In all three, the second point from the left is the rate, one visitor who signs up lies below it, and three visitors who leave lie above it. The five points leave six gaps, two of them below the rate. The widths of the gaps differ from line to line.">${THROWS.map((t, i) => line(t, i === 0)).join("\n")}</div>
<div class="bq-ends" aria-hidden="true"><span>0</span><span>100%</span></div>
<p class="bq-key"><span><i class="bq-dot bq-yes"></i>signs up</span> <span><i class="bq-dot"></i>leaves</span> <span><i class="bq-gap"></i>gaps in which the next visitor signs up</span></p>`;
}
