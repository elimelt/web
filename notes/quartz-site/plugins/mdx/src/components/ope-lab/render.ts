// Markup for the off-policy evaluation figure, shared by the build (render)
// and the browser (client.ts). Pure functions of a Sim; the build renders the
// default setting in full, with the controls disabled until the script runs.

import { esc, num } from "../../shared/format";
import { mulberry32 } from "../../shared/random";
import data from "../../../../../../content/ml/recommender-systems/bias-and-marketplace-effects-experiments/ope-digits.json";
import { DEFAULTS, EPS_STEPS, loadProblem, N_STEPS, NAMES, REPS, seedFor, simulate, type Data, type Name, type Sim } from "./model";

export const XMIN = 0;
export const XMAX = 1.6;
const TICKS = [0, 0.4, 0.8, 1.2, 1.6];

export const LABELS: Record<Name, string> = { naive: "Naive", ips: "IPS", snips: "SNIPS", dm: "DM", dr: "DR" };
const LONG: Record<Name, string> = {
  naive: "naive mean of logged rewards",
  ips: "IPS",
  snips: "SNIPS",
  dm: "direct method",
  dr: "doubly robust",
};

const xpos = (v: number) => ((Math.min(XMAX, Math.max(XMIN, v)) - XMIN) / (XMAX - XMIN)) * 1000;
const f3 = (v: number) => num(v, 3);
const signed = (v: number) => (Math.abs(v) < 0.0005 ? num(0, 3) : v > 0 ? `+${num(v, 3)}` : num(v, 3));
const grouped = (n: number) => n.toLocaleString("en-US");

export const epsText = (e: number) => (e === 0 ? "0" : String(e));

function strip(sim: Sim, k: Name): string {
  const vals = sim.values[k];
  const s = sim.stats[k];
  const parts: string[] = [];
  const line = (cls: string, x: number, y1: number, y2: number) =>
    `<line class="${cls}" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y1}" y2="${y2}"/>`;
  parts.push(line("ope-logv", xpos(sim.Vlog), 0, 40));
  parts.push(line("ope-true", xpos(sim.V), 0, 40));
  for (const v of vals) if (Number.isFinite(v) && v >= XMIN && v <= XMAX) parts.push(line("ope-tick", xpos(v), 9, 31));
  if (sim.reps > 1 && Number.isFinite(s.mean)) {
    const lo = xpos(s.mean - s.sd);
    const hi = xpos(s.mean + s.sd);
    parts.push(`<line class="ope-sd" x1="${lo.toFixed(1)}" x2="${hi.toFixed(1)}" y1="20" y2="20"/>`);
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
  return out.join(" ");
}

export function plot(sim: Sim): string {
  const rows = NAMES.map(
    (k) =>
      `<div class="ope-row"><span class="ope-name">${LABELS[k]}</span>${strip(sim, k)}<span class="ope-over" title="estimates beyond the axis">${overflow(sim, k)}</span></div>`,
  );
  const ticks = TICKS.map((t) => {
    const cls = t === XMIN ? " ope-first" : t === XMAX ? " ope-last" : "";
    return `<span class="ope-tl${cls}" style="left:${(((t - XMIN) / (XMAX - XMIN)) * 100).toFixed(2)}%">${num(t, 1)}</span>`;
  });
  rows.push(`<div class="ope-row ope-axis"><span></span><div class="ope-ticks">${ticks.join("")}</div><span></span></div>`);
  rows.push(`<p class="ope-axis-title">estimated value of the candidate policy</p>`);
  return rows.join("");
}

export function plotLabel(sim: Sim): string {
  const s = NAMES.map((k) => `${LONG[k]} mean ${f3(sim.stats[k].mean)}, standard deviation ${f3(sim.stats[k].sd)}`);
  return `Estimates from ${sim.reps} simulated logs of ${grouped(sim.n)} rows with exploration rate ${epsText(sim.eps)}. True value ${f3(sim.V)}. ${s.join("; ")}.`;
}

export function table(sim: Sim): string {
  const rows = NAMES.map((k) => {
    const s = sim.stats[k];
    return `<tr><th scope="row">${LABELS[k]}</th><td>${signed(s.bias)}</td><td>${f3(s.sd)}</td><td>${f3(s.rmse)}</td></tr>`;
  });
  return `<thead><tr><th scope="col">Estimator</th><th scope="col">Bias</th><th scope="col">SD</th><th scope="col">RMSE</th></tr></thead><tbody>${rows.join("")}</tbody>`;
}

export function readout(sim: Sim, total: number): string {
  const parts = [
    `True value <strong>${f3(sim.V)}</strong>`,
    `logging policy ${f3(sim.Vlog)}`,
    `mean effective sample size ${grouped(Math.round(sim.neffMean))} of ${grouped(sim.n)}`,
    `largest weight ${grouped(Math.round(sim.maxw))}`,
    sim.reps < total ? `${sim.reps} of ${total} logs` : `${total} logs`,
  ];
  return parts.join(" · ");
}

export function sliderText(name: "eps" | "n", index: number): string {
  return name === "eps" ? `ε = ${epsText(EPS_STEPS[index])}` : `n = ${grouped(N_STEPS[index])} rows`;
}

export interface Props {
  eps?: number;
  n?: number;
}

export function render(props: Props = {}): string {
  const ei = Math.max(0, EPS_STEPS.indexOf(props.eps ?? EPS_STEPS[DEFAULTS.epsIndex]));
  const ni = Math.max(0, N_STEPS.indexOf(props.n ?? N_STEPS[DEFAULTS.nIndex]));
  const P = loadProblem(data as Data);
  const sim = simulate(P, EPS_STEPS[ei], N_STEPS[ni], REPS, mulberry32(seedFor(ei, ni, DEFAULTS.seed)));
  const slider = (name: "eps" | "n", label: string, index: number, max: number, out: string) =>
    `<label class="ope-slider"><span>${label} <output name="${name}-out">${out}</output></span>` +
    `<input type="range" name="${name}" min="0" max="${max}" step="1" value="${index}" aria-valuetext="${esc(sliderText(name, index))}" disabled></label>`;
  return [
    `<figure class="ope" data-eps="${ei}" data-n="${ni}">`,
    `<div class="ope-controls">`,
    slider("eps", "Exploration rate ε", ei, EPS_STEPS.length - 1, epsText(EPS_STEPS[ei])),
    slider("n", "Rows per log", ni, N_STEPS.length - 1, grouped(N_STEPS[ni])),
    `<button type="button" name="rerun" disabled>New logs</button>`,
    `</div>`,
    `<p class="ope-readout" data-part="readout" aria-live="polite">${readout(sim, REPS)}</p>`,
    `<div class="ope-plot" data-part="plot" role="img" aria-label="${esc(plotLabel(sim))}">${plot(sim)}</div>`,
    `<div class="ope-legend" aria-hidden="true">`,
    `<span class="ope-key"><svg viewBox="0 0 14 14"><line class="ope-tick" x1="3" x2="3" y1="1" y2="13"/><line class="ope-tick" x1="7" x2="7" y1="1" y2="13"/><line class="ope-tick" x1="9" x2="9" y1="1" y2="13"/><line class="ope-tick" x1="9" x2="9" y1="1" y2="13"/></svg>simulated logs, one tick each</span>`,
    `<span class="ope-key"><svg viewBox="0 0 22 14"><line class="ope-sd" x1="2" x2="20" y1="7" y2="7"/><line class="ope-mean" x1="11" x2="11" y1="0" y2="14"/></svg>mean ± 1 SD</span>`,
    `<span class="ope-key"><svg viewBox="0 0 12 14"><line class="ope-true" x1="6" x2="6" y1="0" y2="14"/></svg>true value</span>`,
    `<span class="ope-key"><svg viewBox="0 0 12 14"><line class="ope-logv" x1="6" x2="6" y1="0" y2="14"/></svg>logging policy's value</span>`,
    `</div>`,
    `<table class="ope-table" data-part="table">${table(sim)}</table>`,
    `<figcaption>Simulation on real data. Each log draws contexts from 899 held-out images of scikit-learn's digits set and logs one action per row with the ε-greedy production policy (a 4-feature classifier, 79.8% accurate); reward is 1 when the action is the image's label. Every estimator then values the greedy candidate policy (a 16-feature classifier) from that log alone; the true value is its accuracy, 0.943. DM and DR share a per-action ridge regression on 8 image features, cross-fitted on two folds. Your browser draws and scores ${REPS} logs per setting; numbers differ slightly from the text, which averages 1,000 logs. Numbers right of a strip count estimates off the axis: ‹k below 0, k› above 1.6.</figcaption>`,
    `</figure>`,
  ].join("");
}
