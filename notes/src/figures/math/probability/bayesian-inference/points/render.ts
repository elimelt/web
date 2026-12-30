// Five random points on a line: one is the rate, the other four are visitors, who
// sign up if their point is below it. A sixth point has six gaps to fall into.

export const RATE = 34;
export const VISITORS = [15, 46, 68, 85];

export function render(): string {
  const all = [...VISITORS, RATE].sort((a, b) => a - b);
  const edges = [0, ...all, 100];
  const dots = VISITORS.map((x) => `<i class="bq-dot${x < RATE ? " bq-yes" : ""}" style="left:${x}%"></i>`).join("");
  const gaps = edges.slice(1).map((to, i) => `<span class="${to <= RATE ? "bq-yes" : ""}" style="left:${edges[i]}%;width:${to - edges[i]}%">${i + 1}</span>`).join("");
  return `<div class="bq-line" role="img" aria-label="Five points on a line from 0 to 100%. The second from the left is the rate. The one below it is a visitor who signs up, the three above it are visitors who leave."><i class="bq-rate" style="left:${RATE}%"></i><b style="left:${RATE}%">the rate</b>${dots}</div>
<div class="bq-ends" aria-hidden="true"><span>0</span><span>100%</span></div>
<div class="bq-gaps" role="img" aria-label="The five points leave six gaps, and two of them are below the rate.">${gaps}</div>
<p class="bq-key"><span><i class="bq-dot bq-yes"></i>signs up</span> <span><i class="bq-dot"></i>leaves</span> <span><i class="bq-gap"></i>gaps in which the next visitor signs up</span></p>`;
}
