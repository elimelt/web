// The share of 54 days lost at each setting tried, and the first day drawn out.

import { COSTS, EVERY, expected, failures, replay, shares, young, type Shares } from "./model.ts";

export const FAILS = failures(4);
export const START = { step: EVERY.indexOf(240), cost: 1 };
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
      // The label sits below a dot near the top, and inside the plot at its ends.
      const cls = `${lost > 0.8 ? " ts-under" : ""}${k > EVERY.length - 4 ? " ts-left" : k < 2 ? " ts-right" : ""}`;
      return `<i class="ts-dot${here ? " ts-here" : ""}" style="left:${at(k)}%;bottom:${(100 * lost).toFixed(2)}%">${here ? `<b class="${cls}">${pct(lost)} lost</b>` : ""}</i>`;
    })
    .join("");
}

/** The expected loss at every interval, and Young's interval on it. */
export function curveSvg(cost: number): string {
  const c = COSTS[cost];
  const points: string[] = [];
  for (let k = 0; k <= EVERY.length - 1; k += 0.25) {
    const i = Math.min(Math.floor(k), EVERY.length - 2);
    const every = EVERY[i] * (EVERY[i + 1] / EVERY[i]) ** (k - i);
    points.push(`${at(k)},${(100 - 100 * expected(every, c)).toFixed(2)}`);
  }
  const x = at(place(young(c)));
  return `<line x1="${x}" x2="${x}" y1="0" y2="100"/><polyline fill="none" stroke="gray" points="${points.join(" ")}"/>`;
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
  return `<span><i class="ts-kept"></i>kept ${pct(s.kept)}</span><span><i class="ts-save"></i>saving ${pct(s.save)}</span><span><i class="ts-lost"></i>lost, done again ${pct(s.lost)}</span><span><i class="ts-stop"></i>interruption</span>`;
}

const TICKS: [number, string][] = [[2, "2 min"], [10, "10 min"], [60, "1 h"], [240, "4 h"], [480, "8 h"]];

export function render(): string {
  const { step, cost } = START;
  const every = EVERY[step];
  const s = shares(every, COSTS[cost], FAILS);
  const ticks = TICKS.map(([m, t]) => `<span style="left:${at(EVERY.indexOf(m))}%">${t}</span>`).join("");
  const costs = COSTS.map((c, i) => `<label><input type="radio" name="training-saves-cost" value="${i}"${i === cost ? " checked" : ""} disabled> ${costText(c)}</label>`).join("");
  return `<fieldset class="ts-costs"><legend>A save stops the GPUs for</legend>${costs}</fieldset>
<p class="ts-set"><span>Save every <output data-part="every">${span(every)}</output></span><button type="button" data-part="all" disabled>show every setting</button></p>
<div class="ts-plot"><span class="ts-y" style="bottom:100%">all 54 days lost</span><span class="ts-y ts-half" style="bottom:50%">half</span><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" data-part="curve"></svg><div data-part="dots">${dotsHtml([], step, cost)}</div><em data-part="young" hidden></em></div>
<input class="ts-every" type="range" name="step" min="0" max="${EVERY.length - 1}" step="1" value="${step}" aria-label="Time between saves" aria-valuetext="${span(every)}" disabled>
<div class="ts-ticks" aria-hidden="true">${ticks}</div>
<p class="ts-shares" data-part="shares" aria-live="polite">${sharesHtml(s)}</p>
<div class="ts-strip" data-part="strip" aria-hidden="true">${stripHtml(every, COSTS[cost])}</div>
<p class="ts-note">A simulation: 419 interruptions at random moments in 54 days. The rows are its first day; the shares are of all 54. Restarting is taken to be instant.</p>`;
}
