// Markup: every estimate on a scale of powers of ten, a column for each simulated rate,
// and below it which numbers of failures the chosen rate produces.

import { ESTIMATES, EXACT, LEVEL, RATES, RUNS, answer, chances, estimates, median, useful, type Estimate } from "./model.ts";

export const START = { percent: 10, round: 1 };
/** Powers of ten at the top and bottom of the scale. */
const TOP = -8;
const BOTTOM = -18;
/** Height, out of 100, at which the band for estimates of exactly 0 begins. */
const FLOOR = 88;
const FROM = 30;
const TO = 200;

export const column = (percent: number): number => ((RATES.indexOf(percent) + 0.5) / RATES.length) * 100;
const height = (v: number): number => (v === 0 ? 96 : Math.min(FLOOR, Math.max(0, ((TOP - Math.log10(v)) / (TOP - BOTTOM)) * FLOOR)));

/** Dots of one column, spread sideways by their order so that close ones can be told apart. */
export function dots(percent: number, list: readonly Estimate[]): string {
  const width = 100 / RATES.length;
  return list
    .map((e, i) => {
      const x = column(percent) + (((i * 7) % ESTIMATES) / ESTIMATES - 0.4875) * width * 0.6;
      return `<circle cx="${x.toFixed(2)}%" cy="${height(e.value).toFixed(2)}%" r="3"${e.holds ? "" : ' class="rt-misses"'}/>`;
    })
    .join("");
}

export function power(v: number): string {
  if (v === 0) return "0";
  const [m, e] = v.toExponential(1).split("e-");
  return `<span class="rt-power">${m} × 10<sup>−${e}</sup></span>`;
}

const shape = (values: readonly number[], tallest: number): string => {
  let d = "M0 100";
  for (let k = FROM; k <= TO; k++) d += `V${(100 - (values[k] / tallest) * 96).toFixed(2)}H${k - FROM + 1}`;
  return `${d}V100Z`;
};
const count = (k: number): number => ((k - FROM + 0.5) / (TO - FROM + 1)) * 100;

export interface View {
  percent: string;
  band: number;
  runs: string;
  hold: string;
  spread: string;
  useful: string;
  largest: string;
  spoken: string;
}

const few = (n: number): string => (n >= 10 ? Number(n.toPrecision(2)).toLocaleString("en-US") : n >= 1 ? n.toFixed(1) : n >= 0.1 ? n.toFixed(1) : n >= 0.001 ? n.toFixed(3) : "less than 0.001");

/** The largest weight's share of the total, in the middle one of the estimates that aren't 0. */
function largest(list: readonly Estimate[]): string {
  const shares = list.filter((e) => e.value > 0).map((e) => e.share);
  if (shares.length === 0) return "No run set off the alarm.";
  const percent = median(shares) * 100;
  const typical = shares.length < list.length ? "In a typical estimate that isn't 0" : "In a typical estimate";
  return `${typical}, the largest weight makes up <b>${percent < 1 ? percent.toFixed(1) : percent.toFixed(0)}%</b> of the total.`;
}

export function view(percent: number, list: readonly Estimate[]): View {
  const values = list.map((e) => e.value).sort((a, b) => a - b);
  const hold = list.filter((e) => e.holds).length;
  const low = values[0];
  const high = values[values.length - 1];
  return {
    percent: `${percent}%`,
    band: column(percent),
    runs: shape(chances(percent / 100), 0.062),
    hold: `${hold} of ${list.length}`,
    spread: high === 0 ? "are all 0" : `run from ${power(low)} to ${power(high)}`,
    useful: few(useful(percent / 100)),
    largest: largest(list),
    spoken: `${percent} percent, ${hold} of ${list.length} estimates right within their own error`,
  };
}

export function render(): string {
  const v = view(START.percent, estimates(START.percent, START.round));
  const scale = [-8, -10, -12, -14, -16, -18].map((e) => `<span style="top:${height(10 ** e)}%">10<sup>−${-e}</sup></span>`).join("");
  const line = (e: number, kind: string) => `<line class="${kind}" x2="100%" y1="${height(10 ** e).toFixed(2)}%" y2="${height(10 ** e).toFixed(2)}%"/>`;
  const lines = [-8, -10, -12, -14, -16, -18].map((e) => line(e, "rt-line")).join("");
  const groups = RATES.map((p) => `<g data-rate="${p}">${dots(p, estimates(p, START.round))}</g>`).join("");
  return `<p class="rt-title"><b>Each dot is an estimate from ${RUNS.toLocaleString("en-US")} runs</b>, ${ESTIMATES} at every rate. <span class="rt-key"><i class="rt-dot rt-blue"></i>its error bar contains the true value</span> <span class="rt-key"><i class="rt-dot rt-orange"></i>it does not</span></p>
<div class="rt-chart">
<div class="rt-scale" aria-hidden="true">${scale}<span style="top:96%">0</span></div>
<div class="rt-plot" role="img" aria-label="Estimates at simulated rates from 5 to 15 percent. They agree with the true value near 10 percent, and are 0 or far too low at both ends.">
<i class="rt-band" data-part="band" style="left:${v.band}%"></i>
<svg aria-hidden="true">${lines}${line(Math.log10(EXACT), "rt-true")}${groups}</svg>
<b class="rt-truth" style="top:${height(EXACT).toFixed(2)}%">true value</b>
<span class="rt-none">no run set off the alarm</span>
</div>
<div class="rt-rates" aria-hidden="true">${RATES.map((p) => `<span style="left:${column(p)}%">${p}${p === 5 || p === 15 ? "%" : ""}</span>`).join("")}</div>
<label class="rt-slide"><span>Failure rate in the simulation</span><input type="range" name="percent" min="${RATES[0]}" max="${RATES[RATES.length - 1]}" step="1" value="${START.percent}" aria-valuetext="${v.spoken}" disabled></label>
</div>
<div class="rt-said"><p aria-live="polite">At <output data-part="rate">${v.percent}</output> the estimates <span data-part="spread">${v.spread}</span>. The true value is inside the error bar, two standard errors each way, for <b data-part="hold">${v.hold}</b>. <span data-part="largest">${v.largest}</span></p><button type="button" name="again" disabled>New estimates</button></div>
<p class="rt-second"><b>Number of failures per run.</b> Estimates are accurate where the simulated runs overlap the false alarms.</p>
<div class="rt-counts" role="img" aria-label="How often the simulation gives each number of failures, beside the numbers that false alarms at the true rate have">
<svg viewBox="0 0 ${TO - FROM + 1} 100" preserveAspectRatio="none" aria-hidden="true"><path class="rt-runs" data-part="runs" d="${v.runs}"/><path class="rt-answer" d="${shape(answer, 0.56)}"/></svg>
<i class="rt-level" style="left:${count(LEVEL - 0.5)}%"></i>
</div>
<div class="rt-ticks" aria-hidden="true">${[50, 100, 150].map((k) => `<span style="left:${count(k)}%">${k}${k === 150 ? " failures" : ""}</span>`).join("")}</div>
<p class="rt-under"><span><i class="rt-box rt-blue"></i>runs of the simulation</span> <span><i class="rt-box rt-ink"></i>false alarms at the true rate, on a lower scale</span> <span class="rt-useful">99% of false alarms have 100 to 105 failures. So do <b data-part="useful">${v.useful}</b> of the ${RUNS.toLocaleString("en-US")} simulated runs.</span></p>`;
}
