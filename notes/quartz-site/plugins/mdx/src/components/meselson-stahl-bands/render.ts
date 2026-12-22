// Markup for the Meselson-Stahl band figure. The build renders the protocol
// editor with the starting protocol and the three predicted tubes; the client
// redraws the tubes and the verdict from these functions after every edit.

import { esc } from "../../shared/format";
import {
  DEFAULT,
  MAX_GENERATIONS,
  distinctOutcomes,
  predict,
  type Hypothesis,
  type Prediction,
  type Protocol,
} from "./model";

export const NAMES: Record<Hypothesis, string> = {
  conservative: "Conservative",
  semiconservative: "Semiconservative",
  dispersive: "Dispersive",
};

export const cloneProtocol = (p: Protocol): Protocol => ({ steps: p.steps.map((s) => ({ ...s })), heat: p.heat });

// ---- Tube geometry. Lighter DNA floats higher in the gradient.
const TW = 100;
const TH = 250;
const Y_LIGHT = 70;
const Y_HEAVY = 190;
const yOf = (h: number) => Y_LIGHT + h * (Y_HEAVY - Y_LIGHT);
const pct = (x: number) => (x >= 0.995 ? "100%" : x < 0.01 ? "<1%" : `${Math.round(x * 100)}%`);
const fracName = (h: number) => (h === 0 ? "light" : h === 1 ? "heavy" : h === 0.5 ? "hybrid" : `${Math.round(h * 100)}% ¹⁵N`);

function tube(p: Prediction): string {
  const parts: string[] = [
    `<path class="meselson-stahl-bands-glass" d="M12 18 L12 214 Q12 236 32 236 Q52 236 52 214 L52 18"/>`,
  ];
  for (const b of p.bands) {
    if (b.share < 0.001) continue;
    const y = yOf(b.h);
    const o = Math.min(1, 0.2 + 0.8 * Math.sqrt(b.share));
    parts.push(`<rect class="meselson-stahl-bands-band" x="13" y="${y - 3}" width="38" height="6" rx="2" style="opacity:${o.toFixed(3)}"/>`);
  }
  for (const b of p.seen) {
    parts.push(`<text class="meselson-stahl-bands-pct" x="56" y="${yOf(b.h)}" dominant-baseline="central">${pct(b.share)}</text>`);
  }
  const desc = p.seen.length
    ? p.seen.map((b) => `${pct(b.share)} at the ${fracName(Math.round(b.h * 100) / 100)} position`).join(", ")
    : "no visible band";
  return `<svg class="meselson-stahl-bands-tube" viewBox="0 0 ${TW} ${TH}" role="img" aria-label="${esc(`${NAMES[p.hyp]} prediction: ${desc}.`)}">${parts.join("")}</svg>`;
}

function axis(heat: boolean): string {
  const marks: Array<[number, string]> = [
    [0, "¹⁴N"],
    [0.5, heat ? "half" : "hybrid"],
    [1, "¹⁵N"],
  ];
  const parts = marks.map(
    ([h, t]) =>
      `<line class="meselson-stahl-bands-tick" x1="50" x2="60" y1="${yOf(h)}" y2="${yOf(h)}"/><text class="meselson-stahl-bands-axis" x="46" y="${yOf(h)}" text-anchor="end" dominant-baseline="central">${t}</text>`,
  );
  parts.push(`<text class="meselson-stahl-bands-axis meselson-stahl-bands-dir" x="46" y="30" text-anchor="end">lighter</text>`);
  parts.push(`<text class="meselson-stahl-bands-axis meselson-stahl-bands-dir" x="46" y="228" text-anchor="end">denser</text>`);
  return `<svg class="meselson-stahl-bands-axissvg" viewBox="0 0 60 ${TH}" aria-hidden="true">${parts.join("")}</svg>`;
}

const list = (hs: Hypothesis[]) => hs.map((h) => NAMES[h].toLowerCase()).join(" and ");

export function tubes(protocol: Protocol, preds: Prediction[] = predict(protocol)): string {
  const cols = preds
    .map((p) => {
      const ex = p.excludes.length ? `If seen, excludes ${list(p.excludes)}.` : "If seen, excludes nothing.";
      return `<div class="meselson-stahl-bands-col"><p class="meselson-stahl-bands-name">${NAMES[p.hyp]}</p>${tube(p)}<p class="meselson-stahl-bands-ex" data-excl="${p.excludes.length}">${ex}</p></div>`;
    })
    .join("");
  return `<div class="meselson-stahl-bands-col meselson-stahl-bands-axiscol"><p class="meselson-stahl-bands-name">&nbsp;</p>${axis(protocol.heat)}</div>${cols}`;
}

export function verdict(protocol: Protocol, preds: Prediction[] = predict(protocol)): string {
  const total = protocol.steps.reduce((a, s) => a + s.generations, 0);
  const n = distinctOutcomes(preds);
  const labeled = protocol.steps.some((s) => s.medium === "15N");
  if (!labeled) return "Nothing is ever labeled heavy, so all three hypotheses predict one light band and the experiment excludes nothing.";
  if (n === 3) return `<strong>Crucial.</strong> The three hypotheses predict three different tubes after ${total} generations, so whichever appears names one hypothesis and excludes the other two.`;
  if (n === 2) {
    const pairs = preds.filter((p) => p.excludes.length < 2).map((p) => NAMES[p.hyp].toLowerCase());
    return `<strong>Partly decisive.</strong> Two different tubes are possible: ${pairs.join(" and ")} predict the same one, so that outcome would leave both standing.`;
  }
  return "<strong>Not decisive.</strong> All three hypotheses predict the same tube, so no outcome excludes anything.";
}

function stepRow(i: number, medium: string, gens: number): string {
  const n = i + 1;
  return `<li class="meselson-stahl-bands-step" data-step="${i}">
<span class="meselson-stahl-bands-stepno">${n}.</span> Grow in
<select name="medium" aria-label="Step ${n} medium" disabled><option value="15N"${medium === "15N" ? " selected" : ""}>¹⁵N (heavy)</option><option value="14N"${medium === "14N" ? " selected" : ""}>¹⁴N (light)</option></select>
for <span class="meselson-stahl-bands-gens"><button type="button" name="less" aria-label="One generation fewer in step ${n}" disabled>−</button><input type="number" name="gens" min="1" max="${MAX_GENERATIONS}" value="${gens}" aria-label="Step ${n} generations" disabled><button type="button" name="more" aria-label="One generation more in step ${n}" disabled>+</button></span> <span class="meselson-stahl-bands-plural">generation${gens === 1 ? "" : "s"}</span>
<button type="button" name="remove" class="meselson-stahl-bands-remove" aria-label="Remove step ${n}" disabled>Remove</button>
</li>`;
}

export function editor(protocol: Protocol): string {
  return protocol.steps.map((s, i) => stepRow(i, s.medium, s.generations)).join("");
}

export function render(): string {
  const protocol = cloneProtocol(DEFAULT);
  const preds = predict(protocol);
  return `<figure class="meselson-stahl-bands">
<form class="meselson-stahl-bands-form">
<p class="meselson-stahl-bands-lead">Start from bacteria grown on ordinary ¹⁴N, then:</p>
<ol class="meselson-stahl-bands-steps" data-part="steps">${editor(protocol)}</ol>
<div class="meselson-stahl-bands-after">
<button type="button" name="add" disabled>Add a step</button>
<label class="meselson-stahl-bands-heat"><input type="checkbox" name="heat" disabled${protocol.heat ? " checked" : ""}> Heat the DNA to separate the strands, then spin</label>
</div>
</form>
<div class="meselson-stahl-bands-grid" data-part="tubes">${tubes(protocol, preds)}</div>
<p class="meselson-stahl-bands-verdict" data-part="verdict" aria-live="polite">${verdict(protocol, preds)}</p>
<figcaption>Each tube is the band pattern its hypothesis predicts for the protocol, computed by following every strand of the population through each generation (a model, not data). Bands are placed by their ¹⁵N fraction. Two tubes count as the same outcome when their visible bands (at least 2% of the DNA) sit within a tenth of the light-to-heavy spacing of each other and hold amounts within 10 percentage points.</figcaption>
</figure>`;
}

