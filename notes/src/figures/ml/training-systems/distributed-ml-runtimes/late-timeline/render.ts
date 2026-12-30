// Markup for the time line: one lane per worker, one block per gradient with
// the number of updates it arrived late, and the gaps where a worker waits.

import { BOUNDS, STALL, START, WINDOW, WORKERS, picture, type Gradient, type Picture, type State } from "./model.ts";

export const keyOf = (g: { worker: number; step: number }): string => `${g.worker}:${g.step}`;
const pct = (t: number): string => `${((t / WINDOW) * 100).toFixed(2)}%`;
const times = (n: number): string => `${n} time${n === 1 ? "" : "s"}`;

/** Gaps shorter than this would be a dot or two of the dashed line. */
const DRAWN_GAP = 0.35;
/** Gaps shorter than this are only the spread of ordinary steps. */
const NAMED_GAP = 1.6;

function block(s: State, g: Gradient, focus: string, live: boolean): string {
  const key = keyOf(g);
  const long = s.stretch[key] ?? 1;
  const cut = g.end > WINDOW;
  const what = cut ? "not finished in this window" : g.late ? `${g.late} update${g.late === 1 ? "" : "s"} late` : "up to date";
  const label = `Worker ${g.worker + 1}, gradient ${g.step + 1}${long > 1 ? `, takes ${long} times as long` : ""}: ${what}`;
  const tint = g.late ? ` style="left:${pct(g.start)};width:${pct(Math.min(g.end, WINDOW) - g.start)};--late:${Math.min(0.14 + g.late * 0.07, 0.8).toFixed(2)}"` : ` style="left:${pct(g.start)};width:${pct(Math.min(g.end, WINDOW) - g.start)}"`;
  return `<button type="button" class="lt-g${g.late ? " lt-late" : ""}${long > 1 ? " lt-long" : ""}${cut ? " lt-cut" : ""}" data-key="${key}" aria-label="${label}" aria-pressed="${long > 1}"${live ? ` tabindex="${key === focus ? 0 : -1}"` : " disabled"}${tint}>${cut ? "" : g.late}</button>`;
}

export function lanesHtml(s: State, p: Picture, focus = "1:2", live = false): string {
  const held = p.shown.some((g) => keyOf(g) === focus) ? focus : keyOf(p.shown[0]);
  return Array.from({ length: WORKERS }, (_, w) => {
    const gaps = p.waits
      .filter((x) => x.worker === w && x.to - x.from > DRAWN_GAP)
      .map((x) => `<span class="lt-wait" style="left:${pct(x.from)};width:${pct(x.to - x.from)}">${x.to - x.from > NAMED_GAP ? "waits" : ""}</span>`);
    const blocks = p.shown.filter((g) => g.worker === w).map((g) => block(s, g, held, live));
    return `<div class="lt-row"><span class="lt-name">${w + 1}</span><div class="lt-lane">${gaps.join("")}${blocks.join("")}</div></div>`;
  }).join("");
}

export function scoreHtml(p: Picture): string {
  const waited = Math.round(p.waited * 100);
  return `<b>${p.arrived}</b> gradients applied. Workers waited <b>${waited}%</b> of the time. ${p.latest ? `The largest delay was <b>${p.latest}</b> updates.` : "No gradient was late."}`;
}

const boundName = (b: number): string => (b === 0 ? "0" : Number.isFinite(b) ? `${b}` : "no limit");
export const boundLabel = (b: number): string => (Number.isFinite(b) ? `at most ${times(b)}` : "no limit");

export function render(s: State = START): string {
  const p = picture(s);
  const choices = BOUNDS.map((b) => `<label><input type="radio" name="lt-bound" value="${Number.isFinite(b) ? b : "none"}"${b === s.bound ? " checked" : ""} disabled><span>${boundName(b)}</span></label>`).join("");
  return `<div class="lt-top"><fieldset class="lt-bounds"><legend>Steps a worker may get ahead of the slowest</legend>${choices}</fieldset><label class="lt-slow"><input type="checkbox" name="slow" disabled> worker 4 always takes twice as long</label></div>
<div class="lt-lanes" data-part="lanes">${lanesHtml(s, p)}</div>
<div class="lt-axis" aria-hidden="true"><span>worker</span><span>time</span></div>
<p class="lt-score" data-part="score" aria-live="polite">${scoreHtml(p)}</p>
<p class="lt-key">A simulation with made-up step lengths. The number in a block is how many updates late its gradient arrived; blocks cut off at the end have none. Drag a block to stretch it, or press it to switch between its normal length and ${STALL} times that. A thick lower edge marks a stretched block.</p>`;
}
