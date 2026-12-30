// What an observer who knows everyone else's record and starts at even odds believes after k answers. Upwards is toward the truth
// of "the employee earns over 100,000"; the height is the logarithm of the odds.

import { count } from "#lib/format.ts";
import { belief, binomial, median, millionBound, quantile, rightGuess } from "../model.ts";

export const LAST = 120;
export const TALL = 15;
export const START = { eps: 0.1, k: 100 };
/** The chance that a band leaves out on each side. */
const OUT = 0.05;

const x = (k: number): string => ((k / LAST) * 100).toFixed(2);
const y = (t: number): string => (50 - (Math.max(-TALL * 1.3, Math.min(TALL * 1.3, t)) / TALL) * 50).toFixed(2);

/** As many digits as the distance from certainty needs. */
export function percent(p: number): string {
  if (p > 0.99995) return "over 99.99%";
  if (p >= 0.9995) return `${(p * 100).toFixed(2)}%`;
  return p > 0.99 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`;
}

/** What the odds are multiplied by, to two digits. */
export function factor(t: number): string {
  const f = Math.exp(t);
  if (f > 1e9) return "over a billion";
  return f < 10 ? f.toFixed(2) : count(Number(f.toPrecision(2)));
}

export interface View {
  yes: string;
  no: string;
  yesMiddle: string;
  noMiddle: string;
  sum: string;
  million: string;
  at: string;
  halfFactor: string;
  mostFactor: string;
  allFactor: string;
  half: string;
  most: string;
  all: string;
  guess: string;
}

const line = (points: [number, number][]): string => points.map(([k, t], i) => `${i ? "L" : "M"}${x(k)} ${y(t)}`).join("");

export function view(eps: number, k: number): View {
  const p = belief(eps);
  const at = (n: number, chance: number) => quantile(binomial(n, p), eps, chance);
  const steps = [0, 1, ...Array.from({ length: LAST / 2 }, (_, i) => 2 * i + 2)];
  const rows = steps.map((n) => (n ? { n, lo: at(n, OUT), mid: at(n, 0.5), hi: at(n, 1 - OUT) } : { n, lo: 0, mid: 0, hi: 0 }));
  const band = (sign: number) => `${line(rows.map((r) => [r.n, sign * r.hi]))}${line([...rows].reverse().map((r) => [r.n, sign * r.lo] as [number, number])).replace("M", "L")}Z`;
  const middle = (sign: number) => line(rows.map((r) => [r.n, sign * r.mid]));
  const both = (f: (n: number) => number) => line(steps.map((n) => [n, f(n)])) + line(steps.map((n) => [n, -f(n)]));
  return {
    yes: band(1),
    no: band(-1),
    yesMiddle: middle(1),
    noMiddle: middle(-1),
    sum: both((n) => n * eps),
    million: both((n) => millionBound(n, eps)),
    at: x(k),
    halfFactor: factor(median(k, eps)),
    mostFactor: factor(millionBound(k, eps)),
    allFactor: factor(k * eps),
    half: percent(belief(median(k, eps))),
    most: percent(belief(millionBound(k, eps))),
    all: percent(belief(k * eps)),
    guess: percent(rightGuess(k, eps)),
  };
}

const TICKS: [number, string][] = [
  [Math.log(999999), "99.9999%"],
  [Math.log(999), "99.9%"],
  [Math.log(9), "90%"],
  [0, "50%"],
  [-Math.log(9), "10%"],
  [-Math.log(999), "0.1%"],
  [-Math.log(999999), "0.0001%"],
];

export function render(): string {
  const v = view(START.eps, START.k);
  const grid = TICKS.map(([t]) => `<path class="ef-grid" d="M0 ${y(t)}H100"/>`).join("");
  const names = TICKS.map(([t, s]) => `<span style="top:${y(t)}%">${s}</span>`).join("");
  const counts = [0, 50, 100].map((k) => `<span style="left:${x(k)}%">${k}${k === 100 ? " answers" : ""}</span>`).join("");
  const row = (kind: string, label: string, name: "half" | "most" | "all") => `<tr><th scope="row"><i class="ef-${kind}"></i>${label}</th><td><output name="${name}Factor">${v[`${name}Factor`]}</output></td><td><output name="${name}">${v[name]}</output></td></tr>`;
  return `<div class="ef-controls"><label><span>ε of each answer</span><input type="range" name="eps" min="0.05" max="1" step="0.05" value="${START.eps}" disabled><output name="epsText">${START.eps.toFixed(2)}</output></label>
<label><span>answers</span><input type="range" name="k" min="1" max="${LAST}" step="1" value="${START.k}" disabled><output name="kText">${START.k}</output></label></div>
<p class="ef-title">The observer's probability that the employee earns over 100,000, starting from 50%. The scale is the logarithm of the odds.</p>
<div class="ef-body"><div class="ef-names" aria-hidden="true">${names}</div>
<div class="ef-plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Range of beliefs against the number of answers, over the chances of the noise: a band for an employee who earns over 100,000, a mirrored band for one who doesn't, and two limits outside them">${grid}
<path class="ef-no" data-part="no" d="${v.no}"/><path class="ef-yes" data-part="yes" d="${v.yes}"/>
<path class="ef-no-mid" data-part="noMiddle" d="${v.noMiddle}"/><path class="ef-yes-mid" data-part="yesMiddle" d="${v.yesMiddle}"/>
<path class="ef-sum" data-part="sum" d="${v.sum}"/><path class="ef-million" data-part="million" d="${v.million}"/></svg><i class="ef-at" data-part="at" style="left:${v.at}%"></i></div></div>
<div class="ef-counts" aria-hidden="true">${counts}</div>
<p class="ef-key"><span><i class="ef-yes"></i>90% of the sets of answers, if the employee does</span> <span><i class="ef-no"></i>the same, if they don't</span> <span>(smoothed between the steps)</span></p>
<table class="ef-result" aria-live="polite"><thead><tr><th scope="col">If the employee does, <output name="kAgain">${START.k}</output> answers reach at most</th><th scope="col">odds<br>multiplied by</th><th scope="col">belief</th></tr></thead><tbody>${row("yes-mid", "in at least half", "half")}${row("million", "in all but one in a million", "most")}${row("sum", "always", "all")}</tbody></table>
<p class="ef-guess">An observer who decides by the answers is right <output name="guess">${v.guess}</output> of the time.</p>`;
}
