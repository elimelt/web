// Markup: the map of 576 squares, the controls, and the number of pairs on a line.

import { DEVIATION, EXPECTED, HITS, MOST, SIDE, SQUARES, TARGETS, counts, flagged, pairs, raid, type Hit } from "./model.ts";

export const START = { seed: 2, percent: 8 };
/** The line of pairs runs between these. */
const LOW = 180;
const HIGH = 660;
/** So many further maps are drawn at the same share. */
const MAPS = 200;

const on = (n: number): number => ((Math.min(HIGH, Math.max(LOW, n)) - LOW) / (HIGH - LOW)) * 100;
const path = (hits: readonly Hit[]): string => hits.map((h) => `M${(h.x * 20).toFixed(1)} ${(h.y * 20).toFixed(1)}h0`).join("");

export interface View {
  free: string;
  aimed: string;
  share: string;
  pairs: string;
  verdict: string;
  at: number;
}

export const others = (percent: number): string => `Of ${MAPS} more maps at this share, ${flagged(percent, MAPS)} lie above the blue range.`;

export function view(seed: number, percent: number): View {
  const hits = raid(seed, percent);
  const n = pairs(counts(hits));
  const aimed = hits.filter((h) => h.aimed);
  const z = (n - EXPECTED) / DEVIATION;
  const far = Math.abs(z);
  return {
    free: path(hits.filter((h) => !h.aimed)),
    aimed: path(aimed),
    share: `${percent}% aimed, ${aimed.length} of ${HITS}`,
    pairs: `${n}`,
    verdict: `${far.toFixed(1)} standard deviations ${z < 0 ? "below" : "above"} the mean for random hits${far > 2 ? "" : ", inside the blue range"}`,
    at: on(n),
  };
}

const grid = (() => {
  let d = "";
  for (let i = 1; i < SIDE; i++) d += `M${i * 20} 0V${SIDE * 20}M0 ${i * 20}H${SIDE * 20}`;
  return d;
})();

export function render(): string {
  const v = view(START.seed, START.percent);
  const low = on(EXPECTED - 2 * DEVIATION);
  const high = on(EXPECTED + 2 * DEVIATION);
  return `<div class="pa-map"><svg viewBox="0 0 ${SIDE * 20} ${SIDE * 20}" role="img" aria-label="${HITS} hits on ${SQUARES} squares"><path class="pa-grid" d="${grid}"/><path class="pa-free" data-part="free" d="${v.free}"/><path class="pa-aimed" data-part="aimed" d="${v.aimed}"/></svg></div>
<div class="pa-panel">
<label class="pa-share"><output data-part="share">${v.share}</output><input type="range" name="percent" min="0" max="${MOST}" step="1" value="${START.percent}" aria-valuetext="${v.share}" disabled></label>
<p class="pa-tools"><label><input type="checkbox" name="color" checked disabled> Color the aimed hits</label> <button type="button" name="again" disabled>New map</button></p>
<p class="pa-result" aria-live="polite"><b><output data-part="pairs">${v.pairs}</output> pairs</b> share a square, <span data-part="verdict">${v.verdict}</span></p>
<div class="pa-line" aria-hidden="true"><i class="pa-band" style="left:${low}%;width:${high - low}%"></i><i class="pa-mark" data-part="mark" style="left:${v.at}%"></i></div>
<div class="pa-ticks" aria-hidden="true"><span style="left:${(low + high) / 2}%">random hits ± 2 sd</span>${[400, 600].map((n) => `<span style="left:${on(n)}%">${n}${n === 600 ? " pairs" : ""}</span>`).join("")}</div>
<p class="pa-others" data-part="others">${others(START.percent)}</p>
<p class="pa-note">Aimed hits go to one of ${TARGETS} squares, all others anywhere.</p>
</div>`;
}
