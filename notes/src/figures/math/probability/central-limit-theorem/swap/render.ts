// The sum of four parts while they are exchanged, one at a time, for normal ones
// of the same mean and variance. Every curve is worked out exactly.

import { bars, density, sumOf, reduce, type Sum } from "../draw/model.ts";
import { outline } from "../draw/render.ts";

export const PARTS = 4;
/** Low four times out of five, high once: lopsided, and far from normal alone. */
export const PART = [4, 1];
const SPAN = 3.6;
const HIGH = 0.52;
const W = 200;
const H = 120;
const px = (v: number): string => (((v + SPAN) / (2 * SPAN)) * W).toFixed(1);
const py = (v: number): string => (H - (v / HIGH) * H).toFixed(1);

/** Density at v, in standard deviations of the total, with k of the parts normal and the others as drawn. */
export function mixed(k: number): (v: number) => number {
  const one = reduce(PART);
  const mean = one.reduce((s, p, i) => s + p * i, 0);
  const sd = Math.sqrt(one.reduce((s, p, i) => s + p * (i - mean) ** 2, 0));
  const rest: Sum = k < PARTS ? sumOf(PART, PARTS - k)! : { chance: [1], mean: 0, sd: 0 };
  const width = Math.sqrt(k / PARTS);
  const places = rest.chance.map((_, j) => (j - rest.mean) / (sd * Math.sqrt(PARTS)));
  return (v) => rest.chance.reduce((s, p, j) => s + (p * density((v - places[j]) / width)) / width, 0);
}

/** The average of sin S with k of the parts normal. A normal part of variance v only shrinks a sine, by e^(-v/2). */
export function averageSine(k: number): number {
  if (k === PARTS) return 0;
  const { chance, mean, sd } = sumOf(PART, PARTS - k)!;
  const unit = Math.sqrt((PARTS - k) / PARTS) / sd;
  return Math.exp(-k / PARTS / 2) * chance.reduce((s, p, j) => s + p * Math.sin((j - mean) * unit), 0);
}

const NAMES = ["None replaced", "One replaced", "Two", "Three", "All four"];
const signed = (v: number): string => (v < -0.0005 ? `\u2212${(-v).toFixed(3)}` : "0");

const line = (f: (v: number) => number): string => Array.from({ length: 145 }, (_, i) => -SPAN + i * 0.05).map((v, i) => `${i ? "L" : "M"}${px(v)} ${py(f(v))}`).join("");

export function render(): string {
  const stages = Array.from({ length: PARTS + 1 }, (_, k) => {
    const chips = Array.from({ length: PARTS }, (_, i) => `<i class="${i < k ? "cs-normal" : "cs-part"}"></i>`).join("");
    const shape = k ? `${line(mixed(k))}L${W} ${H}L0 ${H}Z` : outline(bars(sumOf(PART, PARTS)!));
    const name = `The sum of ${PARTS} parts, ${k} of them normal, against the normal curve`;
    return `<li><div class="cs-head"><p class="cs-name">${NAMES[k]}</p><p class="cs-chips" aria-hidden="true">${chips}</p></div><svg viewBox="0 0 ${W} ${H + 1}" role="img" aria-label="${name}"><path class="cs-sum" d="${shape}"/><path class="cs-curve" d="${line(density)}"/></svg><p class="cs-sine"><span>average of sin <i>S</i></span> ${signed(averageSine(k))}</p></li>`;
  }).join("");
  return `<ol>${stages}</ol>
<p class="cs-key"><span><i class="cs-part"></i>a part with a low value of probability 4/5 and a high one of probability 1/5</span> <span><i class="cs-normal"></i>a normal part of the same mean and variance</span> <span><i class="cs-line"></i>the normal curve</span></p>`;
}
