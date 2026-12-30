// The share of 54 days lost at each setting tried, and the first day drawn out.
// Opens at the setting that loses least, with the total loss drawn.

import { COSTS, EVERY, expected, expectedParts, failures, replay, shares, young, type Shares } from "./model.ts";

export const FAILS = failures(4);
export const START = { step: EVERY.indexOf(19), cost: 1 };
const ROW = 240; // minutes in a row of the strip
const ROWS = 6;
const pct = (x: number): string => `${(100 * x).toFixed(x < 0.0995 ? 1 : 0)}%`;

export const span = (m: number): string => (m === 60 ? "1 hour" : m % 60 ? `${m} minutes` : `${m / 60} hours`);
export const costText = (c: number): string => (c < 1 ? "5 seconds" : c === 1 ? "1 minute" : `${c} minutes`);
const at = (step: number): string => ((100 * step) / (EVERY.length - 1)).toFixed(2);

/** Where an interval between two settings falls on the slider's scale. */
export function place(every: number): number {
  const i = Math.max(1, EVERY.findIndex((e) => e >= every));
  return i - 1 + Math.log(every / EVERY[i - 1]) / Math.log(EVERY[i] / EVERY[i - 1]);
}

export function dotsHtml(tried: number[], step: number, cost: number): string {
  return [...new Set([...tried, step])]
    .map((k) => {
      const lost = 1 - shares(EVERY[k], COSTS[cost], FAILS).kept;
      const here = k === step;
      // The label stands on the side where the curve is lower than the dot. Next to
      // Young's line it goes right and higher, if the curve is still flat there.
      const past = k - place(young(COSTS[cost]));
      const rise = expected(EVERY[Math.min(k + 4, EVERY.length - 1)], COSTS[cost]) - expected(EVERY[k], COSTS[cost]);
      const cls = Math.abs(past) < 1 && rise < 0.06 ? "ts-right ts-high" : past > 0 ? "ts-left" : "ts-right";
      return `<i class="ts-dot${here ? " ts-here" : ""}" style="left:${at(k)}%;bottom:${(100 * lost).toFixed(2)}%">${here ? `<b class="${cls}">${pct(lost)} lost</b>` : ""}</i>`;
    })
    .join("");
}

function line(cls: string, loss: (every: number) => number): string {
  const points: string[] = [];
  for (let k = 0; k <= EVERY.length - 1; k += 0.25) {
    const i = Math.min(Math.floor(k), EVERY.length - 2);
    const every = EVERY[i] * (EVERY[i + 1] / EVERY[i]) ** (k - i);
    points.push(`${at(k)},${(100 - 100 * loss(every)).toFixed(2)}`);
  }
  return `<polyline class="${cls}" fill="none" points="${points.join(" ")}"/>`;
}

/** What saves and repeated work are expected to cost at every interval; with
    `sum`, also the two together and Young's interval. */
export function curveSvg(cost: number, sum: boolean): string {
  const c = COSTS[cost];
  const parts = line("ts-l-save", (e) => expectedParts(e, c).save) + line("ts-l-lost", (e) => expectedParts(e, c).lost);
  if (!sum) return parts;
  const x = at(place(young(c)));
  return `${parts}<line x1="${x}" x2="${x}" y1="0" y2="100"/>${line("ts-l-sum", (e) => expected(e, c))}`;
}

/** The mark at Young's interval: its words and its place in percent. */
export function youngText(cost: number): string {
  const best = young(COSTS[cost]);
  return `Young: ${best < 10 ? best.toFixed(1) : Math.round(best)} min`;
}
export const youngAt = (cost: number): string => at(place(young(COSTS[cost])));

export const SUM_ON = "hide the total";
export const SUM_OFF = "show the total";

/** Names on the two lines, each on the side away from the other curve. */
export function namesHtml(cost: number): string {
  // Below the falling line, where it leaves room.
  const under = 100 * expectedParts(EVERY[3], COSTS[cost]).save;
  const save = under > 12 ? `<span class="ts-n-save" style="bottom:${(under / 2 - 3).toFixed(1)}%">saving</span>` : "";
  return `${save}<span class="ts-n-lost">repeated work</span>`;
}

export function stripHtml(every: number, cost: number): string {
  const pieces = replay(every, cost, FAILS, ROW * ROWS);
  let html = "";
  for (let r = 0; r < ROWS; r++) {
    const from = r * ROW;
    const to = from + ROW;
    const x = (m: number) => ((100 * (m - from)) / ROW).toFixed(2);
    const parts = pieces
      .filter((p) => p.to > from && p.from < to)
      .map((p) => {
        const a = Math.max(p.from, from);
        const b = Math.min(p.to, to);
        return `<i class="ts-${p.kind}" style="left:${x(a)}%;width:${((100 * (b - a)) / ROW).toFixed(2)}%"></i>`;
      })
      .join("");
    const stops = FAILS.filter((f) => f >= from && f < to).map((f) => `<i class="ts-stop" style="left:${x(f)}%"></i>`).join("");
    html += `<div class="ts-row"><span>${r * 4} h</span><div>${parts}${stops}</div></div>`;
  }
  return html;
}

export function sharesHtml(s: Shares): string {
  return `<span><i class="ts-kept"></i>kept ${pct(s.kept)}</span><span><i class="ts-save"></i>saving ${pct(s.save)}</span><span><i class="ts-lost"></i>repeated work ${pct(s.lost)}</span><span><i class="ts-stop"></i>interruption</span>`;
}

const TICKS: [number, string][] = [[2, "2 min"], [10, "10 min"], [60, "1 h"], [240, "4 h"], [480, "8 h"]];

export function render(): string {
  const { step, cost } = START;
  const every = EVERY[step];
  const s = shares(every, COSTS[cost], FAILS);
  const ticks = TICKS.map(([m, t]) => `<span style="left:${at(EVERY.indexOf(m))}%">${t}</span>`).join("");
  const costs = COSTS.map((c, i) => `<label><input type="radio" name="training-saves-cost" value="${i}"${i === cost ? " checked" : ""} disabled> ${costText(c)}</label>`).join("");
  return `<fieldset class="ts-costs"><legend>A save stops the GPUs for</legend><div>${costs}</div></fieldset>
<p class="ts-set"><span>Save every <output data-part="every">${span(every)}</output></span><button type="button" data-part="all" disabled>${SUM_ON}</button></p>
<div class="ts-plot"><span class="ts-y" style="bottom:100%">100% of the time lost</span><span class="ts-y ts-half" style="bottom:50%">50%</span><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" data-part="curve">${curveSvg(cost, true)}</svg><div data-part="names" aria-hidden="true">${namesHtml(cost)}</div><div data-part="dots">${dotsHtml([], step, cost)}</div><em data-part="young" style="left:${youngAt(cost)}%">${youngText(cost)}</em></div>
<input class="ts-every" type="range" name="step" min="0" max="${EVERY.length - 1}" step="1" value="${step}" aria-label="Time between saves" aria-valuetext="${span(every)}" disabled>
<div class="ts-ticks" aria-hidden="true">${ticks}</div>
<p class="ts-shares" data-part="shares" aria-live="polite">${sharesHtml(s)}</p>
<div class="ts-strip" data-part="strip" aria-hidden="true">${stripHtml(every, COSTS[cost])}</div>
<p class="ts-note">Simulated with 419 interruptions at random moments in 54 days. The lines are expected values, and the dot is the simulated run. The strip shows its first day, four hours to a row. Restarts take no time.</p>`;
}
