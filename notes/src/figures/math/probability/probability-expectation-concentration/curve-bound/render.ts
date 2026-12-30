// Markup for the curve over the step: the curve on top, where its average
// comes from below that, and the bound on a scale of powers of ten.

import { count } from "#lib/format.ts";
import { ALERT, EXACT, LAST, RANGE, average, chance, logF, type Curve, type Family } from "./model.ts";

/** Top of the upper drawing, and the tallest share the lower one has room for. */
const TOP = 2;
export const PEAK = 0.075;
/** The scale of bounds, in powers of ten. */
const LOW = -11;
const HIGH = 5;

const FAMILIES: Family[] = ["line", "parabola", "exponential"];
export const START: Curve = { family: "exponential", value: RANGE.exponential.start };

const pct = (x: number): number => (x / LAST) * 100;
const onScale = (p: number): number => ((Math.log10(p) - LOW) / (HIGH - LOW)) * 100;
/** A probability as HTML, or as words for a screen reader. */
export function power(p: number, spoken = false): string {
  if (p >= 10) return count(Math.round(p));
  if (p >= 0.001) return `${Number(p.toPrecision(2))}`;
  const [m, e] = p.toExponential(1).split("e-");
  return spoken ? `${m} times 10 to the minus ${e}` : `${m} × 10<sup>−${e}</sup>`;
}

export function formula({ family, value }: Curve): string {
  if (family === "line") return value === 1 ? "x / 100" : value === 0 ? "1" : `1 + ${value.toFixed(2)} (x − 100) / 100`;
  if (family === "parabola") return `((x − ${value}) / ${ALERT - value})²`;
  return `e<sup>${value.toFixed(2)} (x − 100)</sup>`;
}

function curvePath(c: Curve): string {
  // Tenths of a count, so that steep curves stay smooth. Cut a little above the drawing.
  let d = "";
  let inside = false;
  for (let i = 0; i <= LAST * 10; i++) {
    const x = i / 10;
    const y = Math.exp(logF(c, x));
    if (y > TOP * 1.2) {
      inside = false;
      continue;
    }
    d += `${inside ? "L" : "M"}${x} ${(100 - (y / TOP) * 100).toFixed(2)}`;
    inside = true;
  }
  return d;
}

/** One column per count, as an outline. */
function columns(height: (x: number) => number): string {
  let d = "M0 100";
  for (let x = 0; x <= LAST; x++) {
    const y = height(x) / PEAK;
    d += `V${(100 - y * 100).toFixed(2)}H${x + 1}`;
  }
  return `${d}V100Z`;
}

export interface View {
  curve: string;
  hump: string;
  mean: number;
  bound: number;
  meanText: string;
  boundText: string;
  boundSpoken: string;
  verdict: string;
  formula: string;
}

export function view(c: Curve): View {
  const a = average(c);
  return {
    curve: curvePath(c),
    hump: columns((x) => a.share[x]),
    mean: pct(a.mean + 0.5),
    bound: onScale(a.bound),
    meanText: a.mean.toFixed(0),
    boundText: power(a.bound),
    boundSpoken: power(a.bound, true),
    verdict: a.bound >= 1 ? "Above 1, so it gives no information." : `${count(Number((a.bound / EXACT).toPrecision(2)))} times the exact value`,
    formula: formula(c),
  };
}

const plot = (what: string, name: string, paths: string, labels: string): string =>
  `<div class="cb-plot cb-${what}" role="img" aria-label="${name}"><svg viewBox="0 0 ${LAST} 100" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>${labels}<i class="cb-alert" style="left:${pct(ALERT)}%"></i></div>`;

export function render(): string {
  const v = view(START);
  const { min, max, step } = RANGE[START.family];
  const radios = FAMILIES.map((f) => `<label><input type="radio" name="family" value="${f}"${f === START.family ? " checked" : ""} disabled><span>${f}</span></label>`).join("");
  const ticks = [0, 50, 100, 150, 200].map((x) => `<span style="left:${pct(x)}%">${x}${x === 200 ? " failures" : ""}</span>`).join("");
  const powers = ([[-10, "10<sup>−10</sup>"], [-5, "10<sup>−5</sup>"], [0, "1"], [5, "10<sup>5</sup>"]] as [number, string][]).map(([e, t]) => `<span style="left:${onScale(10 ** e)}%">${t}</span>`).join("");
  return `<div class="cb-controls"><fieldset><legend>Curve</legend>${radios}</fieldset>
<label class="cb-steep">Steepness <input type="range" name="steep" min="${min}" max="${max}" step="${step}" value="${START.value}" aria-valuetext="bound ${v.boundSpoken}" disabled></label></div>
<div class="cb-stage">
${plot("top", "The step from 0 to 1 at 100 failures, with the chosen curve above it", `<path class="cb-step" fill="none" stroke="currentColor" d="M0 100H${ALERT}V50H${LAST}"/><path class="cb-curve" fill="none" stroke="currentColor" data-part="curve" d="${v.curve}"/>`, `<b class="cb-one">1</b><span class="cb-label cb-right">the step</span><output class="cb-label cb-formula" name="formula">${v.formula}</output>`)}
${plot("low", "The probability of each number of failures, and each number's share of the curve's average", `<path class="cb-chance" fill="currentColor" fill-opacity="0.38" d="${columns(chance)}"/><path class="cb-hump" data-part="hump" fill="currentColor" fill-opacity="0.45" d="${v.hump}"/>`, "")}
<div class="cb-ticks" aria-hidden="true"><i data-part="mean" style="left:${v.mean}%"></i>${ticks}</div>
<p class="cb-under cb-key"><span><i class="cb-gray"></i>probability of each number of failures</span> <span><i class="cb-green"></i>that probability × the curve, scaled to the same area</span> <span><i class="cb-balance"></i>mean of the green shape, <output name="meanText">${v.meanText}</output></span></p>
</div>
<p class="cb-result" aria-live="polite"><span>Probability of 100 or more: at most</span> <output name="bound">${v.boundText}</output> <span data-part="verdict">${v.verdict}</span></p>
<div class="cb-scale" aria-hidden="true"><i class="cb-void" style="left:${onScale(1)}%"></i><i class="cb-gap" data-part="gap" style="left:${onScale(EXACT)}%;width:${v.bound - onScale(EXACT)}%"></i><i class="cb-true" style="left:${onScale(EXACT)}%"></i><i class="cb-mark" data-part="mark" style="left:${v.bound}%"></i></div>
<div class="cb-ticks cb-powers" aria-hidden="true">${powers}<span style="left:${(onScale(1) + 100) / 2}%">no information</span></div>
<p class="cb-under"><i class="cb-true"></i> exact value, ${power(EXACT)}</p>`;
}

export const TRUE_AT = onScale(EXACT);
