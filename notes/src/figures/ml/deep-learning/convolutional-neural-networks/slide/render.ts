// Markup for the moving digit: the image, three first maps before and after
// pooling, the sixteen second maps, and the ten scores.

import { picture } from "../pixels.ts";
import { DIGITS, MAPS1, MAPS2, N, run, type Pass } from "./model.ts";

/** First maps shown: the lower edges of strokes, strokes like /, upright strokes. */
export const SHOWN = [5, 3, 7];
export const START = 9;

const slice = (x: Float32Array, n: number, k: number) => x.subarray(k * n * n, (k + 1) * n * n);
const top = (x: Float32Array) => x.reduce((a, b) => Math.max(a, b), 0);

// One strength scale per map, whatever digit is shown and wherever it is.
const passes = DIGITS.map((d) => run(d.image));
const strongest = (pick: (p: Pass) => Float32Array, n: number, maps: number) =>
  Array.from({ length: maps }, (_, k) => Math.max(...passes.map((p) => top(slice(pick(p), n, k)))));
const TOP1 = strongest((p) => p.map1, N, MAPS1);
const TOP2 = strongest((p) => p.pool2, 7, MAPS2);

export const parts = (p: Pass): Record<"image" | "first" | "pooled" | "second" | "scores", string> => ({
  image: picture(p.image, N, 1, `class="cs-ink" aria-hidden="true"`),
  first: SHOWN.map((k) => picture(slice(p.map1, N, k), N, TOP1[k], `aria-hidden="true"`)).join(""),
  pooled: SHOWN.map((k) => picture(slice(p.pool1, 14, k), 14, TOP1[k], `aria-hidden="true"`)).join(""),
  second: Array.from({ length: MAPS2 }, (_, k) => picture(slice(p.pool2, 7, k), 7, TOP2[k], `aria-hidden="true"`)).join(""),
  scores: p.probs
    .map((v, d) => `<span class="cs-score${d === p.answer ? " cs-top" : ""}"><b>${d}</b><i><u style="width:${(100 * v).toFixed(1)}%"></u></i><small>${v >= 0.005 ? `${Math.round(100 * v)}%` : ""}</small></span>`)
    .join(""),
});

/** Where the digit is, in words. */
export function place(dy: number, dx: number): string {
  const say = (n: number, neg: string, pos: string) => (n ? `${Math.abs(n)} ${n < 0 ? neg : pos}` : "");
  return [say(dx, "left", "right"), say(dy, "up", "down")].filter(Boolean).join(", ") || "in the middle";
}

export function render(): string {
  const pass = run(DIGITS[START].image);
  const p = parts(pass);
  const pick = DIGITS.map((d) => `<button type="button" name="digit" value="${d.label}" aria-label="Use the ${d.label}" aria-pressed="${d.label === START}" disabled>${picture(d.image, N, 1, `aria-hidden="true"`)}</button>`).join("");
  return `<div class="cs-row"><div class="cs-stage cs-in"><p class="cs-name">Image <small>28 × 28</small></p>
<div class="cs-pad" data-part="pad" role="application" aria-label="The digit. Move it with the arrow keys.">${`<div data-part="image">${p.image}</div>`}<span class="cs-grip" data-part="grip" aria-hidden="true">drag it</span></div>
<p class="cs-place"><output name="place">${place(0, 0)}</output></p></div>
<div class="cs-stage cs-first"><p class="cs-name">First maps <small>28 × 28, 3 of 8</small></p><div class="cs-three" data-part="first">${p.first}</div></div>
<div class="cs-stage cs-pooled"><p class="cs-name">Pooled <small>14 × 14</small></p><div class="cs-three" data-part="pooled">${p.pooled}</div></div>
<div class="cs-stage cs-second"><p class="cs-name">Second maps, pooled <small>7 × 7, all 16</small></p><div class="cs-sixteen" data-part="second">${p.second}</div></div>
<div class="cs-stage cs-out"><p class="cs-name">Answer <output class="cs-answer" name="answer" aria-live="polite">${pass.answer}</output></p><div class="cs-scores" data-part="scores">${p.scores}</div></div></div>
<div class="cs-pick"><span>${pick}</span><button type="button" name="draw" aria-pressed="false" disabled>Draw your own</button></div>`;
}
