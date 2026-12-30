// Markup for the two halves of the figure: the servers over time, and the mean
// time a request spends, against the number of servers compared.

import data from "./data.json" with { type: "json" };
import { ROWS, SPAN, look } from "./window.ts";

export const COMPARE = data.compare;
export const AGES = data.ages;
export const START = { compare: COMPARE.indexOf(100), age: AGES.indexOf(10) };
export interface State { compare: number; age: number }

const W = 350;
const LEFT = 26;
const RIGHT = W - 6;

// ---- the servers

/** Lower ends of the steps of the scale. */
export const STEPS = [1, 2, 4, 8, 16, 32];
const step = (held: number) => STEPS.findLastIndex((s) => held >= s);
const ROW = 3.6;
const TOP = 16;

export function servers(s: State): string {
  const { pieces, copies } = look({ n: data.n, load: data.load, d: COMPARE[s.compare], age: AGES[s.age] });
  const x = (t: number) => LEFT + (t / SPAN) * (RIGHT - LEFT);
  const lines = STEPS.map(() => [] as string[]);
  for (const p of pieces) lines[step(p.held)].push(`M${x(p.from).toFixed(1)} ${(TOP + (p.row + 0.5) * ROW).toFixed(1)}h${Math.max(0.1, x(p.to) - x(p.from)).toFixed(1)}`);
  const bottom = TOP + ROWS * ROW;
  const ticks = [0, 20, 40, 60].map((t) => `<text x="${x(t).toFixed(1)}" y="${bottom + 13}" text-anchor="${t === 60 ? "end" : t ? "middle" : "start"}">${t === 60 ? "60 service times" : t}</text>`).join("");
  // Copies closer together than this would only draw a comb.
  const marks = AGES[s.age] >= 5 && COMPARE[s.compare] > 1 ? copies.map((t) => `<path d="M${x(t).toFixed(1)} ${TOP - 5}V${bottom}"/>`).join("") : "";
  return `<svg viewBox="0 0 ${W} ${bottom + 17}" role="img" aria-label="Requests held by ${ROWS} of the ${data.n} servers over ${SPAN} service times">
<g class="ag-held">${lines.map((d, i) => `<path class="ag-h${i}" d="${d.join("")}"/>`).join("")}</g>
<g class="ag-copies">${marks}</g>
<text x="${LEFT}" y="8">${boardText(s)}</text>
<text transform="translate(12 ${TOP + (ROWS * ROW) / 2}) rotate(-90)" text-anchor="middle">${ROWS} of the servers, one a row</text>${ticks}</svg>`;
}

const boardText = (s: State): string => {
  const age = AGES[s.age];
  if (COMPARE[s.compare] === 1) return "No counts are used";
  if (!age) return "Counts always current";
  return age >= 5 ? "Counts copied at each line" : `Counts copied every ${age === 1 ? "service time" : `${age} service times`}`;
};

// ---- the curves

const TALL = 186;
const FOOT = 34;
const LOW = 1;
const HIGH = 440;
const END = 58; // room for the names of the curves
const cx = (i: number) => LEFT + 6 + (Math.log(COMPARE[i]) / Math.log(100)) * (RIGHT - LEFT - END - 12);
const cy = (v: number) => 8 + (1 - Math.log(v / LOW) / Math.log(HIGH / LOW)) * (TALL - 8);

export const mean = (s: State): number => data.means[s.age][s.compare][0];
export const least = (age: number): number => {
  const row = data.means[age].map((m) => m[0]);
  return row.indexOf(Math.min(...row));
};
/** Within what five runs can tell from the lowest point. */
export const lowest = (s: State): boolean => mean(s) <= 1.007 * data.means[s.age][least(s.age)][0];

/** Number of servers to compare whose curve point lies nearest to a place in the drawing. */
export const nearest = (x: number): number => COMPARE.reduce((best, _, i) => (Math.abs(cx(i) - x) < Math.abs(cx(best) - x) ? i : best), 0);
export const WIDTH = W;

export function curves(s: State): string {
  const line = (age: number) => data.means[age].map((m, i) => `${i ? "L" : "M"}${cx(i).toFixed(1)} ${cy(m[0]).toFixed(1)}`).join("");
  const grid = [1, 10, 100].map((v) => `<path d="M${LEFT} ${cy(v).toFixed(1)}H${RIGHT - END}"/><text x="${LEFT - 4}" y="${(cy(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`).join("");
  const under = COMPARE.map((d, i) => ([1, 2, 3, 5, 10, 20, 50, 100].includes(d) ? `<text x="${cx(i).toFixed(1)}" y="${TALL + 14}" text-anchor="middle">${d}</text>` : "")).join("");
  const end = COMPARE.length - 1;
  const names = AGES.map((a, i) => (i === s.age ? "" : `<text class="ag-age" x="${cx(end) + 9}" y="${(cy(data.means[i][end][0]) + 4).toFixed(1)}">${a || "current"}</text>`)).join("");
  const here = data.means[s.age][s.compare][0];
  return `<svg viewBox="0 0 ${W} ${TALL + FOOT}" role="img" aria-label="Mean time a request spends, against how many servers are compared, one curve for each time between copies of the counts">
<g class="ag-grid">${grid}</g>${under}
<text x="${(LEFT + RIGHT - END) / 2}" y="${TALL + 29}" text-anchor="middle">servers compared for each request</text>
<g class="ag-others">${AGES.map((_, i) => (i === s.age ? "" : `<path d="${line(i)}"/>`)).join("")}</g>${names}
<path class="ag-line" d="${line(s.age)}"/>
<text class="ag-now" x="${cx(end) + 9}" y="${(cy(data.means[s.age][end][0]) + 4).toFixed(1)}">${AGES[s.age] ? `every ${AGES[s.age]}` : "current"}</text>
<circle class="ag-dot" cx="${cx(s.compare).toFixed(1)}" cy="${cy(here).toFixed(1)}" r="5"/></svg>`;
}

const plain = (v: number): string => (v < 20 ? v.toFixed(1) : String(Math.round(v)));

export function verdict(s: State): string {
  const v = mean(s);
  const blind = data.means[0][0][0];
  const beside = COMPARE[s.compare] === 1 ? "" : `, against ${plain(blind)} for a random server`;
  const best = lowest(s) ? ` <span class="ag-best">No other number gives a lower mean.</span>` : "";
  return `<b>${plain(v)}</b> service times on average${beside}.${best}`;
}

export const compareText = (i: number): string => (COMPARE[i] === 1 ? "1 (no choice)" : COMPARE[i] === data.n ? "all 100" : String(COMPARE[i]));
export const ageText = (i: number): string => (AGES[i] ? `${AGES[i]} service time${AGES[i] === 1 ? "" : "s"}` : "always current");

export function render(): string {
  const key = `<span><i class="ag-none"></i>none</span>` + STEPS.map((s, i) => `<span><svg class="ag-chip" viewBox="0 0 10 10" aria-hidden="true"><path class="ag-h${i}" d="M0 5h10"/></svg>${i === 0 ? "1 request" : i === STEPS.length - 1 ? `${s} or more` : i === 1 ? "2 to 3" : `${s} to ${STEPS[i + 1] - 1}`}</span>`).join("");
  return `<div class="ag-two"><div class="ag-left"><p class="ag-title">Requests held by each server</p><div data-part="servers">${servers(START)}</div><p class="ag-key">${key}</p></div>
<div class="ag-right"><p class="ag-title">Mean time from arrival to answer, in service times (log scale)</p><div data-part="curves" class="ag-curves">${curves(START)}</div>
<label><span>Servers compared</span><input type="range" name="compare" min="0" max="${COMPARE.length - 1}" value="${START.compare}" aria-valuetext="${compareText(START.compare)}" disabled><output data-part="compare-out">${compareText(START.compare)}</output></label>
<label><span>Counts copied every</span><input type="range" name="age" min="0" max="${AGES.length - 1}" value="${START.age}" aria-valuetext="${ageText(START.age)}" disabled><output data-part="age-out">${ageText(START.age)}</output></label></div></div>
<p class="ag-verdict" data-part="verdict" aria-live="polite">${verdict(START)}</p>`;
}
