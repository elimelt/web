// Markup for the plot of mean time against the number of balancers that share
// the traffic, from runs of the same model as the ages figure.

import data from "../ages/data.json" with { type: "json" };

export const REPORTS = data.reports;
export const BALANCERS = data.balancers;
export const START = REPORTS.indexOf(10);

const W = 350;
const LEFT = 24;
const PLOT = 214; // width of the plot; the names of the lines stand right of it
const TALL = 200;
const MOST = 62;
const GAP = 13; // least distance between two names
const x = (n: number) => LEFT + (Math.log(n) / Math.log(100)) * PLOT;
const y = (v: number) => 6 + (1 - Math.log(v) / Math.log(MOST)) * TALL;

const mid = (rows: number[][]) => rows.map((r) => r[0]);
const RANDOM = data.means[0][0][0];
export const own = mid(data.alone["inflight-100"]);
export const turn = mid(data.alone.turn);
export const two = (report: number) => mid(data.added["own-2"][report]);
export const all = (report: number) => mid(data.added["own-100"][report]);

/** Moves names apart, keeping their order, so that none covers another. */
export function apart(at: number[], gap = GAP): number[] {
  const order = at.map((_, i) => i).sort((a, b) => at[a] - at[b]);
  const groups: { items: number[]; sum: number }[] = [];
  const top = (g: (typeof groups)[0]) => g.sum / g.items.length - ((g.items.length - 1) * gap) / 2;
  for (const i of order) {
    let g = { items: [i], sum: at[i] };
    for (let last = groups.at(-1); last && top(last) + last.items.length * gap > top(g); last = groups.at(-1)) {
      groups.pop();
      g = { items: [...last.items, ...g.items], sum: last.sum + g.sum };
    }
    groups.push(g);
  }
  const to = [...at];
  for (const g of groups) g.items.forEach((i, k) => (to[i] = top(g) + k * gap));
  return to;
}

export function plot(report: number): string {
  const lines = [
    { css: "bl-blind", name: "random server", v: BALANCERS.map(() => RANDOM) },
    { css: "bl-turn", name: "round robin", v: turn },
    { css: "bl-all", name: "report + own, all", v: all(report) },
    { css: "bl-two", name: "report + own, two", v: two(report) },
    { css: "bl-own", name: "own count, all", v: own },
  ];
  const names = apart(lines.map((l) => y(l.v.at(-1)!)));
  const right = LEFT + PLOT;
  const grid = [1, 2, 5, 10, 20, 50].map((v) => `<path d="M${LEFT} ${y(v).toFixed(1)}h${PLOT}"/><text x="${LEFT - 5}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`).join("");
  const under = BALANCERS.map((n) => `<text x="${x(n).toFixed(1)}" y="${TALL + 21}" text-anchor="middle">${n}</text>`).join("");
  const drawn = lines.map(({ css, name, v }, i) => {
    const at = v.map((t, k) => [x(BALANCERS[k]).toFixed(1), y(t).toFixed(1)]);
    const dots = css === "bl-blind" ? "" : at.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="2.8"/>`).join("");
    return `<g class="${css}"><path d="M${at.map((p) => p.join(" ")).join("L")}"/>${dots}<text x="${right + 8}" y="${(names[i] + 4).toFixed(1)}">${name}</text></g>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${TALL + 42}" role="img" aria-label="Mean time against the number of balancers sharing the traffic, for five ways to choose a server, with reports every ${REPORTS[report]} service times">
<g class="bl-grid">${grid}</g>${under}<text x="${LEFT + PLOT / 2}" y="${TALL + 36}" text-anchor="middle">balancers sharing the traffic</text>${drawn}</svg>`;
}

/** Number of balancers at which report + own, comparing two, gets below the own count; null if it never does. */
export function pays(report: number): number | null {
  const less = two(report).map((v, i) => Math.log(v / own[i]));
  const i = less.findIndex((d) => d < 0);
  if (i < 1) return i < 0 ? null : 1;
  const part = less[i - 1] / (less[i - 1] - less[i]);
  return Math.exp(Math.log(BALANCERS[i - 1]) + part * Math.log(BALANCERS[i] / BALANCERS[i - 1]));
}

const about = (n: number): number => (n < 10 ? Math.round(n) : n < 50 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10);

export function verdict(report: number): string {
  const n = pays(report);
  if (n === null) return "Up to 100 balancers, own counts give the <b>lowest mean time</b>.";
  return `From about <b>${about(n)} balancers</b>, reports with two servers compared are better than own counts.`;
}

export const every = (report: number): string => `${REPORTS[report]} service time${REPORTS[report] === 1 ? "" : "s"}`;

export function render(): string {
  return `<p class="bl-title">Mean time from arrival to answer, in service times (log scale)</p>
<div data-part="plot">${plot(START)}</div>
<label><span>Servers report every</span><input type="range" name="report" min="0" max="${REPORTS.length - 1}" value="${START}" aria-valuetext="${every(START)}" disabled><output data-part="every">${every(START)}</output></label>
<p class="bl-verdict" data-part="verdict" aria-live="polite">${verdict(START)}</p>`;
}
