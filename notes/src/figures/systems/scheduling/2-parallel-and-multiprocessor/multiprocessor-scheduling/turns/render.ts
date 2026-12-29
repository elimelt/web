// Two CPUs as lanes over 24 ms, the lower one free to slide, and under them the
// time both programs take beside the ten recorded runs.

import { block } from "../lanes.ts";
import { TICKS, TURN, steady } from "./model.ts";
import runs from "./runs.json" with { type: "json" };

export const WINDOW = 24 * TICKS;
export const START = TURN; // the CPUs always run different programs
export type Step = "1ms" | "10ms";
export const STEPS: Record<Step, number> = { "1ms": TICKS, "10ms": 10 * TICKS };

const NAME = ["A", "B"];
const f = (x: number): string => String(Math.round(x * 100) / 100);

export function laneHtml(cpu: number, step: Step, shift: number): string {
  const mine = steady(STEPS[step], shift, WINDOW).blocks.filter((b) => b.cpu === cpu);
  const blocks = mine.map((b) => block(`mpt-${b.kind} mpt-p${b.prog}`, b.from, b.to, WINDOW));
  // One letter per turn, where the turn is long enough to hold it.
  const names: string[] = [];
  let from = 0;
  mine.forEach((b, i) => {
    if (mine[i + 1]?.prog === b.prog) return;
    if (b.to - from >= TICKS) names.push(block("mpt-name", from, b.to, WINDOW, NAME[b.prog]));
    from = b.to;
  });
  return blocks.join("") + names.join("");
}

export const ratio = (step: Step, shift: number): number => steady(STEPS[step], shift, WINDOW).ratio;

const LOW = 0.95;
const HIGH = 2.1;
/** A ratio's place on the scale, in percent. */
export const at = (r: number): string => f(((Math.min(Math.max(r, LOW), HIGH) - LOW) / (HIGH - LOW)) * 100);

export const times = (r: number): string => `${(Math.round(r * 100) / 100).toFixed(2)}×`;
export const says = (shift: number): string => (shift ? `CPU 2 switches ${f(shift / TICKS)} ms after CPU 1` : "both CPUs switch together");

export const dots = (step: Step): string =>
  (["pinned", "free"] as const)
    .map((how) => `<div class="mpt-row mpt-${how}">${runs[step][how].map((r) => `<i style="left:${at(r)}%"></i>`).join("")}</div>`)
    .join("");

const grid = [1, 1.25, 1.5, 1.75, 2].map((r) => `<span class="mpt-tick" style="left:${at(r)}%">${r}×</span>`).join("");

export function render(): string {
  const r = ratio("1ms", START);
  const lane = (cpu: number) => `<div class="mpt-line"><b>CPU ${cpu + 1}</b><div class="mpt-lane" data-part="lane-${cpu}" aria-hidden="true">${laneHtml(cpu, "1ms", START)}</div></div>`;
  return `<p class="mpt-key"><span><i class="mpt-solid"></i> a step of work</span> <span><i class="mpt-hollow-box"></i> spinning, nothing done</span> <span class="mpt-span">24 ms</span></p>
${lane(0)}${lane(1)}
<label class="mpt-slide"><input type="range" name="shift" min="0" max="${2 * TURN}" step="4" value="${START}" aria-label="How long after CPU 1 does CPU 2 switch" aria-valuetext="${says(START)}" disabled><span data-part="says">${says(START)}</span></label>
<div class="mpt-steps" role="radiogroup" aria-label="Work between barriers"><span>Work between barriers:</span> <label><input type="radio" name="step" value="1ms" checked disabled> 1 ms</label> <label><input type="radio" name="step" value="10ms" disabled> 10 ms</label></div>
<p class="mpt-head">Together they take <output name="ratio">${times(r)}</output> as long as one after the other</p>
<div class="mpt-scale" role="img" aria-label="A scale from 1 to 2 times, with the schedule as drawn, five recorded runs with pinned threads and five with threads free to move.">${grid}<i class="mpt-mark" data-part="mark" style="left:${at(r)}%"></i><div data-part="dots">${dots("1ms")}</div></div>
<p class="mpt-key mpt-foot"><span><i class="mpt-arrow"></i> as drawn</span> <span><i class="mpt-dot"></i> recorded, threads pinned</span> <span><i class="mpt-dot mpt-hollow"></i> recorded, threads free to move</span></p>`;
}
