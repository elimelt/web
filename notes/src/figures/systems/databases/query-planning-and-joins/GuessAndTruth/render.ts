// Markup: two plots over one axis, how many customers pass the filter. Above,
// the planner's cost, read at the guess. Below, recorded time, read at the truth.

import { count } from "#lib/format.ts";
import { COST, MS, NAME, OPENING, at, run, xOf, type Method, type Point, type Price, type State } from "./model.ts";

interface Panel { lo: number; hi: number }
/** Fixed for every state, so a line that moves has really moved. */
const COST_AXIS: Panel = { lo: 15_000, hi: 1_300_000 };
const MS_AXIS: Panel = { lo: 20, hi: 13_000 };

const COST_MARKS: [number, string][] = [[1_000_000, "1,000,000"], [100_000, "100,000"]];
const MS_MARKS: [number, string][] = [[10_000, "10 s"], [1000, "1 s"], [100, "100 ms"]];

const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
const y = (v: number, p: Panel) => 1 - Math.log(v / p.lo) / Math.log(p.hi / p.lo);

/** Three figures at most: these are medians of runs that differ by a third. */
export const about = (ms: number): string => {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)} s`;
  const unit = ms >= 100 ? 10 : 1;
  return `${Math.round(ms / unit) * unit} ms`;
};

const path = (points: Point[], m: Method, p: Panel) => points.map((q) => `${(xOf(q.k) * 100).toFixed(2)},${(y(q[m], p) * 100).toFixed(2)}`).join(" ");

/** Both curves with their names, and a faint line at a few round values. */
function plot(points: Point[], p: Panel, marks: [number, string][]): string {
  const tag = (m: Method, k: number) => `<span class="gt-tag gt-${m}" style="left:${pct(xOf(k))};top:${pct(y(at(points, m, k), p))}">${NAME[m]}</span>`;
  const grid = marks.map(([v, words]) => `<span class="gt-mark" style="top:${pct(y(v, p))}">${words}</span>`).join("");
  return `${grid}<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${(["loop", "hash"] as Method[]).map((m) => `<polyline class="gt-${m}" points="${path(points, m, p)}"/>`).join("")}</svg>${tag("loop", 330_000)}${tag("hash", 330_000)}`;
}

const dots = (points: Point[], k: number, p: Panel, pick: Method) =>
  (["loop", "hash"] as Method[]).map((m) => `<i class="gt-dot gt-${m}${m === pick ? " gt-picked" : ""}" style="left:${pct(xOf(k))};top:${pct(y(at(points, m, k), p))}"></i>`).join("");

/** Everything that changes, by the part it goes into. */
export function parts(s: State): Record<string, string> {
  const o = run(s);
  const cost = COST[s.price];
  const other: Method = o.pick === "loop" ? "hash" : "loop";
  const verdict = o.pick === o.best ? `The ${NAME[other]} would have taken ${about(o.other)}.` : `The ${NAME[other]} would have taken <b>${about(o.other)}</b>.`;
  return {
    cost: plot(cost, COST_AXIS, COST_MARKS) + dots(cost, s.guess, COST_AXIS, o.pick),
    ms: plot(MS, MS_AXIS, MS_MARKS) + dots(MS, s.truth, MS_AXIS, o.pick),
    guess: count(s.guess),
    truth: count(s.truth),
    pick: `The planner picks the <b class="gt-${o.pick}">${NAME[o.pick]}</b>.`,
    paid: `It takes <b>${about(o.ms)}</b>. ${verdict}`,
  };
}

const slider = (name: string, k: number, label: string) =>
  `<input type="range" name="${name}-input" min="0" max="1000" value="${Math.round(xOf(k) * 1000)}" aria-label="${label}" aria-valuetext="${count(k)} customers" disabled>`;

const TICKS = [100, 1000, 10_000, 100_000, 1_000_000];

export function render(): string {
  const s = OPENING;
  const p = parts(s);
  const price = (v: Price, words: string) => `<label><input type="radio" name="price" value="${v}"${v === s.price ? " checked" : ""} disabled><span>${words}</span></label>`;
  return `<div class="gt-head"><span>What the planner expects each join to cost</span></div>
<div class="gt-box gt-top"><div class="gt-plot" data-part="cost">${p.cost}</div>${slider("guess", s.guess, "Customers the planner guesses")}</div>
<p class="gt-line"><span class="gt-guess">Guessed: <b data-part="guess">${p.guess}</b> customers.</span> <span data-part="pick">${p.pick}</span></p>
<div class="gt-head gt-second"><span>How long each join took</span></div>
<div class="gt-box"><div class="gt-plot" data-part="ms">${p.ms}</div>${slider("truth", s.truth, "Customers there really are")}
<div class="gt-ticks" aria-hidden="true">${TICKS.map((t) => `<span style="left:${pct(xOf(t))}">${count(t)}</span>`).join("")}</div></div>
<p class="gt-axis">customers that pass the filter</p>
<p class="gt-line gt-paid"><span>Really: <b data-part="truth">${p.truth}</b> customers.</span> <span data-part="paid" aria-live="polite">${p.paid}</span></p>
<fieldset class="gt-price"><legend>Price of a random page</legend>${price("4", "4, the default")}${price("1.1", "1.1")}</fieldset>`;
}
