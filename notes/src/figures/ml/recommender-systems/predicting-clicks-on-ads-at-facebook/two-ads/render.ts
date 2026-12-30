// Markup for the two ads: each on its own line of odds, with the true rate
// under the line and what the auction is given above it.

import { count } from "#lib/format.ts";
import { ADS, FIXES, KEEP, START, auction, type Fix, type Outcome } from "./model.ts";

const logit = (p: number): number => Math.log(p / (1 - p));
const LEFT = logit(0.0015);
const RIGHT = logit(0.985);
/** Place on the axis, in percent of its width. */
export const at = (p: number): number => ((logit(p) - LEFT) / (RIGHT - LEFT)) * 100;
const TICKS = [0.01, 0.1, 0.5, 0.9];

export const percent = (p: number): string => {
  const x = p * 100;
  return `${Number(x < 0.995 ? x.toFixed(2) : x < 9.95 ? x.toFixed(1) : x.toFixed(0))}%`;
};
/** One more digit where the product is shown, so that it can be checked by hand. */
const finer = (p: number): string => (p < 0.0995 ? `${Number((p * 100).toFixed(2))}%` : `${(p * 100).toFixed(1)}%`);
const cents = (x: number): string => `$${x < 0.0995 ? x.toFixed(3) : x.toFixed(2)}`;
const factor = (x: number): string => `${Number(x.toFixed(x < 9.95 ? 1 : 0))}`;
export const kept = (n: number): string => (n === 1 ? "all" : `1 in ${count(n)}`);

const left = (p: number): string => `left:${at(p).toFixed(2)}%`;
const between = (a: number, b: number): string => `left:${Math.min(at(a), at(b)).toFixed(2)}%;width:${Math.abs(at(a) - at(b)).toFixed(2)}%`;

export function lanesHtml(o: Outcome, fix: Fix, keep: number): string {
  return ADS.map((ad, i) => {
    const { rate } = ad;
    const model = o.model[i];
    const used = o.used[i];
    const fixed = fix !== "none";
    const won = i === o.winner;
    const right = i === o.best;
    // Labels are left out where they would run into each other.
    const far = at(model) - at(rate) > 18;
    const roomy = at(model) - Math.max(at(rate), fixed ? at(used) : 0) > 28;
    const apart = at(model) - at(used) > 22;
    const verdict = won ? `<b class="${right ? "ta-good" : "ta-bad"}">${right ? "wins" : "wins, wrongly"}</b>` : "";
    return `<div class="ta-lane${won ? " ta-won" : ""}">
<p class="ta-head"><span><b>${ad.name}</b>, bids $${ad.bid} a click</span><span class="ta-sum">$${ad.bid} × ${finer(used)} = ${cents(o.score[i])} ${verdict}</span></p>
<div class="ta-track" role="img" aria-label="${ad.name}: true click rate ${percent(rate)}, the model predicts ${percent(model)}, the auction receives ${percent(used)}">
<i class="ta-line"></i>${TICKS.map((t) => `<i class="ta-tick" style="${left(t)}"></i>`).join("")}
<i class="ta-step" style="${between(rate, model)}"></i>${far ? `<span class="ta-by" style="left:${((at(rate) + at(model)) / 2).toFixed(2)}%">rate × ${factor(model / rate)}</span>` : ""}${roomy ? `<span class="ta-by ta-odds" style="left:${((at(rate) + at(model)) / 2).toFixed(2)}%">odds × ${count(keep)}</span>` : ""}
<i class="ta-true" style="${left(rate)}"></i><span class="ta-below" style="${left(rate)}">${percent(rate)}</span>
${fixed ? `<i class="ta-model" style="${left(model)}"></i>${apart ? `<span class="ta-above ta-was" style="${left(model)}">${percent(model)}</span>` : ""}` : ""}
<i class="ta-used" style="${left(used)}"></i><span class="ta-above" style="${left(used)}">${percent(used)}</span>
</div></div>`;
  }).join("");
}

export const axisHtml = (): string => TICKS.map((t) => `<span style="${left(t)}">${percent(t)}</span>`).join("");

export function metricsHtml(o: Outcome): string {
  const row = (name: string, value: string, note: string) => `<div><dt>${name}</dt><dd>${value} <small>${note}</small></dd></div>`;
  return [
    row("AUC", o.auc.toFixed(2), "1 is perfect order"),
    row("Calibration", o.calibration.toFixed(o.calibration < 9.95 ? 2 : 1), "1 is right on average"),
    row("Normalised entropy", o.ne.toFixed(o.ne < 9.95 ? 3 : 1), "lower is better"),
  ].join("");
}

export const fixLabel = (fix: Fix, keep: number, o: Outcome): string =>
  fix === "none" ? "no correction" : fix === "average" ? `divide both by ${Number(o.inflation.toFixed(1))}` : `multiply the odds by 1/${count(keep)}`;

export function render(): string {
  const keep = KEEP[START];
  const o = auction(keep, "none");
  const radios = FIXES.map(
    (f, i) => `<label><input type="radio" name="fix" value="${f}"${i ? "" : " checked"} disabled> <span data-part="label-${f}">${fixLabel(f, keep, o)}</span></label>`,
  ).join("");
  return `<div class="ta-controls">
<label class="ta-slider"><span>Non-clicks kept for training <output name="kept">${kept(keep)}</output></span><input type="range" name="keep" min="0" max="${KEEP.length - 1}" step="1" value="${START}" aria-label="Non-clicks kept for training" aria-valuetext="${kept(keep)}" disabled></label>
<fieldset class="ta-fix"><legend>Before the auction</legend>${radios}</fieldset></div>
<p class="ta-key"><span><i class="ta-true"></i>true rate</span> <span><i class="ta-used"></i>given to the auction</span> <span data-part="was" hidden><i class="ta-model"></i>model’s prediction</span></p>
<div data-part="lanes" aria-live="off">${lanesHtml(o, "none", keep)}</div>
<div class="ta-axis" aria-hidden="true">${axisHtml()}</div>
<p class="ta-scale">Click rate, on a logarithmic scale of its odds (clicks per non-click)</p>
<dl class="ta-metrics" data-part="metrics">${metricsHtml(o)}</dl>`;
}
