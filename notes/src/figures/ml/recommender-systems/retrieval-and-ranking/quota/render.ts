// Chart: next books shown in the top ten, by how many of the 200 places
// go to a second source. quota.json averages the three runs of pipeline.py. In
// the browser the reader first says what ten places are worth (client.ts).

import data from "./quota.json" with { type: "json" };

const W = 360;
const L = 28;
const R = 10;
const TOP = 12;
const BOTTOM = 172;
const MAX = 25;
/** What the reader may guess for ten places, in readers of 100. */
export const GUESSES = [16, 19, 22];
const f = (x: number): string => String(Math.round(x * 100) / 100);
const x = (q: number): number => L + (q / 200) * (W - L - R);
const y = (v: number): number => BOTTOM - (v / MAX) * (BOTTOM - TOP);

export function render(): string {
  const line = (name: "recent" | "pop") => {
    const pts = data.places.map((q, i) => [x(q), y(data[name][i] * 100)]);
    return `<g class="rq-${name}"><path d="${pts.map(([a, b], i) => `${i ? "L" : "M"}${f(a)} ${f(b)}`).join("")}"/>${pts.map(([a, b], i) => `<circle${name === "recent" && data.places[i] !== 0 && data.places[i] !== 50 ? ' class="rq-later"' : ""} cx="${f(a)}" cy="${f(b)}" r="2.6"/>`).join("")}</g>`;
  };
  const grid = [0, 5, 10, 15, 20, 25]
    .map((v) => `<line x1="${L}" x2="${W - R}" y1="${f(y(v))}" y2="${f(y(v))}"/><text x="${L - 5}" y="${f(y(v) + 2.6)}" text-anchor="end">${v}${v === 25 ? "%" : ""}</text>`)
    .join("");
  const ticks = [0, 50, 100, 150, 200].map((q) => `<text x="${f(x(q))}" y="${BOTTOM + 12}" text-anchor="middle">${q}</text>`).join("");
  const at = (name: "recent" | "pop", q: number) => y(data[name][data.places.indexOf(q)] * 100);
  const first = Math.round(data.pop[0] * 1000) / 10;
  const guesses = GUESSES.map((g) => `<circle class="rq-guess" data-g="${g}" cx="${f(x(10))}" cy="${f(y(g))}" r="4.2"/>`).join("");
  return `<p class="rq-title">Readers shown their next book</p>
<p class="rq-ask" aria-live="polite" data-ten="${Math.round(data.recent[1] * 100)}">Fifty places take it from 15 to 22. And ten places? Guess, and the line appears. ${GUESSES.map((g) => `<button type="button" value="${g}">${g}</button>`).join(" ")}</p>
<svg viewBox="0 0 ${W} ${BOTTOM + 18}" role="img" aria-label="With no second source ${first}% of readers are shown their next book. Giving 25 of 200 places to books like the last few raises that to ${(data.recent[2] * 100).toFixed(0)}%; bestsellers only lower it">
<g class="rq-grid">${grid}${ticks}</g>${line("pop")}${line("recent")}${guesses}
<text class="rq-name rq-nr" x="${f(x(50) - 3)}" y="${f(at("recent", 50) - 7)}">like the last few books</text>
<text class="rq-name rq-np" x="${f(x(112))}" y="${f(at("pop", 100) - 9)}">bestsellers</text></svg>
<p class="rq-axis">places, of 200, taken from long-term taste and given to a second source</p>`;
}
