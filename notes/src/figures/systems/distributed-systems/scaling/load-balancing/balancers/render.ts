// Markup for the still plot of mean time against the number of balancers that
// share the traffic, from the same simulated runs as the ages figure.

import data from "../ages/data.json" with { type: "json" };

const W = 350;
const LEFT = 24;
const PLOT = 214; // width of the plot; the names of the lines stand right of it
const TALL = 190;
const MOST = 25;
const x = (n: number) => LEFT + (Math.log(n) / Math.log(100)) * PLOT;
const y = (v: number) => 6 + (1 - v / MOST) * TALL;

type Kind = keyof typeof data.shared;
const LINES: { kind: Kind; css: string; name: string }[] = [
  { kind: "own-100", css: "bl-all", name: "report + own, all" },
  { kind: "own-2", css: "bl-two", name: "report + own, two" },
  { kind: "inflight-100", css: "bl-own", name: "own only, all" },
];

export function render(): string {
  const right = LEFT + PLOT;
  const grid = [0, 5, 10, 15, 20, 25].map((v) => `<path d="M${LEFT} ${y(v).toFixed(1)}h${PLOT}"/><text x="${LEFT - 5}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`).join("");
  const under = data.balancers.map((n) => `<text x="${x(n).toFixed(1)}" y="${TALL + 20}" text-anchor="middle">${n}</text>`).join("");
  const blind = y(data.means[0][0][0]).toFixed(1);
  const lines = LINES.map(({ kind, css, name }) => {
    const at = data.balancers.map((n, i) => [x(n).toFixed(1), y(data.shared[kind][i][0]).toFixed(1)]);
    const end = Number(at.at(-1)![1]);
    return `<g class="${css}"><path d="M${at.map((p) => p.join(" ")).join("L")}"/>${at.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="2.8"/>`).join("")}<text x="${right + 8}" y="${(end + 4).toFixed(1)}">${name}</text></g>`;
  }).join("");
  return `<p class="bl-title">Mean time from arrival to answer, in service times</p>
<svg viewBox="0 0 ${W} ${TALL + 38}" role="img" aria-label="Mean time against the number of balancers sharing the traffic. Comparing all servers climbs from 3 to 23, comparing two from 4 to 5, comparing all by own requests alone from 1 to 7, and a random server gives 10.">
<g class="bl-grid">${grid}</g>${under}<text x="${LEFT + PLOT / 2}" y="${TALL + 35}" text-anchor="middle">balancers sharing the traffic</text>
<path class="bl-blind" d="M${LEFT} ${blind}h${PLOT}"/><text x="${right + 8}" y="${Number(blind) + 4}">random server</text>${lines}</svg>`;
}
