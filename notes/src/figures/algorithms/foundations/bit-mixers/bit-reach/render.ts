// Five squares, one for each step: a row for the input bit that is flipped, a
// column for each output bit, both with bit 63 first, as a number is written.

import { ALL, BITS, LEVELS, STEPS, level, reach, spread } from "./model.ts";

const NAMES = ["x ^= x >> 30", "x *= 0xbf58…e5b9", "x ^= x >> 27", "x *= 0x94d0…11eb", "x ^= x >> 31"];

/** One path for each level, a stroke one cell high for each run of equal cells. */
export function paths(share: Float64Array): string[] {
  const d = Array.from({ length: LEVELS }, () => "");
  for (let row = 0; row < BITS; row++) {
    const at = (col: number) => level(share[(BITS - 1 - row) * BITS + (BITS - 1 - col)]);
    for (let col = 0; col < BITS; ) {
      const v = at(col);
      const from = col;
      while (col < BITS && at(col) === v) col++;
      if (v) d[v] += `M${from} ${row}h${col - from}`;
    }
  }
  return d.slice(1);
}

export const amount = (share: Float64Array): string => {
  const n = spread(share);
  return `${n.toFixed(1)} bits change`;
};

export function summary(on: readonly boolean[], last: Float64Array): string {
  const half = last.filter((p) => level(p) === 3).length;
  const none = last.filter((p) => level(p) === 0).length;
  const all = on.every(Boolean) ? "With all five steps" : on.some(Boolean) ? `Without ${on.filter((x) => !x).length} of the five steps` : "With no step left";
  if (half === BITS * BITS) return `${all}, every input bit flips every output bit about half the time.`;
  return `${all}, ${Math.round((half / BITS ** 2) * 100)}% of the 4,096 pairs of bits are near one half, and in ${Math.round((none / BITS ** 2) * 100)}% the output bit never changes.`;
}

export function render(): string {
  const shares = reach();
  const panels = STEPS.map(
    (_, k) => `<div class="bm-panel" data-panel="${k}">
<label><input type="checkbox" data-step="${k}" checked disabled><code>${NAMES[k]}</code></label>
<svg viewBox="0 -0.5 ${BITS} ${BITS}" role="img" aria-label="Shares after step ${k + 1}">${paths(shares[k]).map((d, i) => `<path class="bm-${i + 1}" d="${d}"/>`).join("")}</svg>
<p data-amount="${k}">${amount(shares[k])}</p>
</div>`,
  ).join("\n");
  const key = [["1", "less often"], ["3", "half the time"], ["4", "more often"], ["5", "always"]].map(([c, w]) => `<li><svg viewBox="0 -0.5 1 1" aria-hidden="true"><path class="bm-${c}" d="M0 0h1"/></svg>${w}</li>`).join("");
  return `<div class="bm-grid">
${panels}
<div class="bm-read"><p><b>Row:</b> the input bit flipped, 63 at the top.<br><b>Column:</b> an output bit, 63 on the left.</p><p>It changes</p><ul><li><svg viewBox="0 0 1 1" aria-hidden="true" class="bm-none"></svg>never</li>${key}</ul></div>
</div>
<p class="bm-sum" role="status" data-part="summary">${summary(ALL, shares[4])}</p>`;
}
