// The off-policy evaluation figure, static. At build time it draws 200
// simulated logs of 1,000 rows at three exploration rates (none, 0.05 and
// uniform) and evaluates all five estimators on every log. Each cell is one
// estimator at one rate: a tick per log, the mean and one standard deviation,
// the true value and the logging policy's value. A tick's color says whether
// its log contains a row where the logger explored onto the candidate's
// choice in a context where the two classifiers disagree.

import { esc, num } from "../../shared/format";
import { mulberry32 } from "../../shared/random";
import data from "../../../../../../content/ml/recommender-systems/bias-and-marketplace-effects-experiments/ope-digits.json";
import { DEFAULTS, EPS_STEPS, loadProblem, N_STEPS, NAMES, REPS, seedFor, SHOWN_EPS, simulate, type Data, type Name, type Sim } from "./model";

export const XMIN = 0;
export const XMAX = 1.6;

export const LABELS: Record<Name, string> = { naive: "Naive", ips: "IPS", snips: "SNIPS", dm: "DM", dr: "DR" };
const LONG: Record<Name, string> = {
  naive: "naive mean of logged rewards",
  ips: "IPS",
  snips: "SNIPS",
  dm: "direct method",
  dr: "doubly robust",
};
const NOTE: Record<number, string> = { 0: "no exploration", 1: "uniform logging" };

const xpos = (v: number) => ((Math.min(XMAX, Math.max(XMIN, v)) - XMIN) / (XMAX - XMIN)) * 1000;
const f3 = (v: number) => num(v, 3);
const grouped = (n: number) => n.toLocaleString("en-US");
export const epsText = (e: number) => (e === 0 ? "0" : String(e));

export function strip(sim: Sim, k: Name): string {
  const vals = sim.values[k];
  const s = sim.stats[k];
  const line = (cls: string, x: number, y1: number, y2: number) =>
    `<line class="${cls}" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y1}" y2="${y2}"/>`;
  const parts: string[] = [line("ope-logv", xpos(sim.Vlog), 0, 40), line("ope-true", xpos(sim.V), 0, 40)];
  // One path per kind of log, a vertical segment per tick; logs without a
  // rare row first, so the rarer kind is drawn on top.
  for (const hit of [false, true]) {
    let d = "";
    vals.forEach((v, r) => {
      if ((sim.support[r] > 0) === hit && Number.isFinite(v) && v >= XMIN && v <= XMAX) d += `M${xpos(v).toFixed(1)} 9V31`;
    });
    if (d) parts.push(`<path class="ope-tick ${hit ? "ope-hit" : "ope-miss"}" d="${d}"/>`);
  }
  if (sim.reps > 1 && Number.isFinite(s.mean)) {
    parts.push(`<line class="ope-sd" x1="${xpos(s.mean - s.sd).toFixed(1)}" x2="${xpos(s.mean + s.sd).toFixed(1)}" y1="20" y2="20"/>`);
    if (s.mean >= XMIN && s.mean <= XMAX) parts.push(line("ope-mean", xpos(s.mean), 3, 37));
  }
  return `<svg class="ope-strip" viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true">${parts.join("")}</svg>`;
}

function overflow(sim: Sim, k: Name): string {
  let lo = 0;
  let hi = 0;
  for (const v of sim.values[k]) {
    if (v < XMIN) lo++;
    else if (v > XMAX) hi++;
  }
  const out: string[] = [];
  if (lo) out.push(`‹${lo}`);
  if (hi) out.push(`${hi}›`);
  return out.length ? ` <span class="ope-over" title="estimates beyond the axis">${out.join(" ")}</span>` : "";
}

/** Logs with no row where the logger chose the candidate's action in a disagreement context. */
export const unsupported = (sim: Sim): number => sim.support.reduce((c, x) => c + (x === 0 ? 1 : 0), 0);

function cell(sim: Sim, k: Name): string {
  const s = sim.stats[k];
  const label = `${LONG[k]} at exploration rate ${epsText(sim.eps)}: mean ${f3(s.mean)}, standard deviation ${f3(s.sd)}, RMSE ${f3(s.rmse)}. True value ${f3(sim.V)}.`;
  return `<div class="ope-cell" role="img" aria-label="${esc(label)}">${strip(sim, k)}<span class="ope-num">RMSE ${f3(s.rmse)}${overflow(sim, k)}</span></div>`;
}

export function grid(sims: Sim[]): string {
  const out: string[] = [`<span></span>`];
  for (const sim of sims) {
    const note = NOTE[sim.eps] ?? "";
    out.push(`<span class="ope-col"><strong>ε = ${epsText(sim.eps)}</strong>${note ? ` <span>${note}</span>` : ""}<span class="ope-miss-count">${unsupported(sim)} of ${sim.reps} logs without a rare row</span></span>`);
  }
  for (const k of NAMES) {
    out.push(`<span class="ope-name">${LABELS[k]}</span>`);
    for (const sim of sims) out.push(cell(sim, k));
  }
  out.push(`<span></span>`);
  for (let c = 0; c < sims.length; c++) out.push(`<span class="ope-ticks" aria-hidden="true"><span>0</span><span>0.8</span><span>1.6</span></span>`);
  return `<div class="ope-grid" style="--cols:${sims.length}">${out.join("")}</div>`;
}

export function simulations(): Sim[] {
  const P = loadProblem(data as Data);
  const ni = DEFAULTS.nIndex;
  return SHOWN_EPS.map((ei) => simulate(P, EPS_STEPS[ei], N_STEPS[ni], REPS, mulberry32(seedFor(ei, ni, DEFAULTS.seed))));
}

export interface Props {
  [key: string]: unknown;
}

export function render(_props: Props = {}): string {
  const sims = simulations();
  const n = grouped(sims[0].n);
  const key = (svg: string, text: string) => `<span class="ope-key"><svg viewBox="0 0 22 14">${svg}</svg>${text}</span>`;
  return [
    `<figure class="ope">`,
    grid(sims),
    `<p class="ope-axis-title">estimated value of the candidate policy</p>`,
    `<div class="ope-legend" aria-hidden="true">`,
    key(`<line class="ope-tick ope-hit" x1="7" x2="7" y1="1" y2="13"/><line class="ope-tick ope-hit" x1="11" x2="11" y1="1" y2="13"/><line class="ope-tick ope-hit" x1="14" x2="14" y1="1" y2="13"/>`, "a log with at least one rare row"),
    key(`<line class="ope-tick ope-miss" x1="7" x2="7" y1="1" y2="13"/><line class="ope-tick ope-miss" x1="11" x2="11" y1="1" y2="13"/><line class="ope-tick ope-miss" x1="14" x2="14" y1="1" y2="13"/>`, "a log with none"),
    key(`<line class="ope-sd" x1="2" x2="20" y1="7" y2="7"/><line class="ope-mean" x1="11" x2="11" y1="0" y2="14"/>`, "mean ± 1 SD"),
    key(`<line class="ope-true" x1="11" x2="11" y1="0" y2="14"/>`, "true value"),
    key(`<line class="ope-logv" x1="11" x2="11" y1="0" y2="14"/>`, "logging policy's value"),
    `</div>`,
    `<figcaption>Simulation on real data. Each log draws ${n} contexts from 899 held-out images of scikit-learn's digits set and logs one action per row with the ε-greedy production policy (a 4-feature classifier, 79.8% accurate); reward is 1 when the action is the image's label. Every estimator then values the greedy candidate policy (a 16-feature classifier) from that log alone; the true value is its accuracy, 0.943. DM and DR share a per-action ridge regression on 8 image features, cross-fitted on two folds. A rare row is one where the logger explored onto the candidate's choice in a context where the two classifiers disagree; IPS gives it weight 10/ε. Each column is ${REPS} seeded logs drawn at build time, so its numbers differ slightly from the text, which averages 1,000 logs. Numbers after an RMSE count estimates off the axis: ‹k below 0, k› above 1.6.</figcaption>`,
    `</figure>`,
  ].join("");
}
