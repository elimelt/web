// A histogram over FP16's range. The bars move with the loss scale; the outline stays at a scale of 1.

import { count } from "#lib/format.ts";
import { COUNTS, FATES, FIRST, MOST, START, TOTAL, fate, split, type Fate } from "./model.ts";

const LEFT = -46;
const RIGHT = 22;
const BIN = 5;
const FLOOR = 116;
const HIGH = 92;
const top = Math.max(...COUNTS);
const x = (e: number): number => 10 + (e - LEFT) * BIN;
const tall = (n: number): number => (HIGH * n) / top;
const shown = COUNTS.map((n, i) => [FIRST + i, n] as const);

export function bars(k: number): string {
  return shown
    .map(([e, n]) => [e + k, n] as const)
    .filter(([e, n]) => n > 0 && e >= LEFT && e < RIGHT)
    .map(([e, n]) => {
      const h = Math.max(tall(n), 0.8);
      return `<rect class="mp-${fate(e)}" x="${x(e) + 0.4}" y="${(FLOOR - h).toFixed(1)}" width="${BIN - 0.8}" height="${h.toFixed(1)}"/>`;
    })
    .join("");
}

function outline(): string {
  const line = shown.filter(([e]) => e >= LEFT && e < 0).map(([e, n]) => `V${(FLOOR - tall(n)).toFixed(1)}H${x(e + 1)}`);
  return `M${x(LEFT)} ${FLOOR}${line.join("")}V${FLOOR}`;
}

export function share(n: number): string {
  if (n === 0) return "0";
  const p = (100 * n) / TOTAL;
  return p < 0.1 ? "under 0.1%" : p > 99.9 ? "over 99.9%" : `${p.toFixed(1)}%`;
}

const NAMES: Record<Fate, string> = { zero: "become 0", short: "keep fewer than 11 bits", full: "keep 11 bits", over: "overflow" };

export function key(k: number): string {
  const sums = split(k);
  return FATES.map((f) => `<li class="mp-${f}"><b>${share(sums[f])}</b> ${NAMES[f]}</li>`).join("");
}

export const verdict = (k: number): string =>
  split(k).over ? `${count(split(k).over)} of ${count(TOTAL)} gradients overflow, so this step is skipped and the scale halved.` : `None of the ${count(TOTAL)} gradients overflows.`;

const mark = (e: number, power: number, anchor = "middle"): string =>
  `<text x="${x(e)}" y="132" text-anchor="${anchor}">2<tspan class="mp-up" dy="-4">${String(power).replace("-", "\u2212")}</tspan></text>`;

export function render(): string {
  const zones = `<path class="mp-zone" d="M${x(-24)} 14H${x(16)}V${FLOOR}H${x(-24)}Z"/><path class="mp-edge" d="M${x(-14)} 14V${FLOOR}"/>`;
  return `<label class="mp-slider"><span>Loss scale <output name="scale">${count(2 ** START)}</output></span><input type="range" name="power" min="0" max="${MOST}" step="1" value="${START}" aria-label="Loss scale" aria-valuetext="${count(2 ** START)}" disabled></label>
<svg viewBox="0 0 360 138" role="img" aria-label="Histogram of the gradients of one training step by size. Scaling the loss moves it to the right, into the range of FP16.">${zones}<text class="mp-name" x="${x(1)}" y="10" text-anchor="middle">range of FP16</text><g data-part="bars">${bars(START)}</g><path class="mp-ghost" d="${outline()}"/><path class="mp-floor" d="M${x(LEFT)} ${FLOOR}H${x(RIGHT)}"/>${mark(-40, -40)}${mark(-24, -24)}${mark(-14, -14)}${mark(0, 0)}${mark(16, 16)}</svg>
<ul class="mp-key" data-part="key">${key(START)}</ul>
<p class="mp-say" data-part="say" role="status">${verdict(START)}</p>
<p class="mp-note">Gradients of activations and weights from one step of the character model, by size. The outline shows them without scaling. Left of 2<sup>−14</sup>, FP16's numbers are <a href="/math/floating-point#special-values">subnormal</a> and have fewer digits.</p>`;
}
