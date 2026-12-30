// Markup of the full window: one lane per task with handles on what can be
// dragged, the load on a fixed scale, and the lowest load reached so far.

import { axisHtml, lanesHtml, at, type Lane } from "../shared/lanes.ts";
import { bound } from "../shared/schedule.ts";
import { LONGEST, MOST, MS, type View } from "./model.ts";

const ms = (x: number): string => (x / MS).toFixed(1);
const share = (u: number): string => `${(u * 100).toFixed(1)}%`;
const WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** The load scale runs from 60% to 100%. */
const along = (u: number): string => `${(((u - 0.6) / 0.4) * 100).toFixed(2)}%`;

const grip = (i: number, what: "c" | "t", x: number, now: number, max: number, live: boolean): string =>
  `<button type="button" class="fw-grip fw-${what}" data-task="${i}" data-what="${what}" style="left:${at(x, LONGEST)}" role="slider" aria-label="${what === "c" ? "Time needed by" : "Period of"} task ${i + 1}" aria-valuemin="0.1" aria-valuemax="${ms(max)}" aria-valuenow="${ms(now)}" aria-valuetext="${ms(now)} ms"${live ? "" : " disabled"}></button>`;

export function lanes(v: View, live: boolean): string {
  const n = v.tasks.length;
  const rows = v.tasks.map((x, i): Lane => {
    const mine = v.blocks.filter((b) => b.task === i);
    const first = mine.filter((b) => b.job === 0);
    const last = i === n - 1;
    return {
      name: `${ms(x.c)} of ${ms(x.t)} ms`,
      detail: last ? "all remaining time" : "",
      pieces: mine.map((b) => ({ start: b.start, end: b.end, look: b.deadline > v.end ? "wait" : "plain" })),
      marks: Array.from({ length: Math.ceil(v.end / x.t) - 1 }, (_, k) => (k + 1) * x.t),
      extra: n > MOST ? "" : (last ? "" : grip(i, "c", first[first.length - 1].end, x.c, x.t, live)) + (i ? grip(i, "t", x.t, x.t, LONGEST, live) : ""),
    };
  });
  const line = `<b class="fw-end" style="left:${at(v.end, LONGEST)}"></b>`;
  const ticks = [0, 10, 20, 30].map((t) => t * MS);
  return lanesHtml(rows, LONGEST, line) + axisHtml(ticks, LONGEST, (t) => (t ? String(t / MS) : "0 ms"));
}

export function readout(v: View, lowest: number): string {
  const n = WORDS[v.tasks.length];
  return `<div class="fw-load"><span><b>${share(v.load)}</b> load</span><span class="fw-waited"><span class="rt-swatch rt-wait"></span>${ms(v.waited)} of ${ms(v.end)} ms could have waited</span></div>
<div class="fw-scale" aria-hidden="true"><i class="fw-reach" style="left:${along(lowest)}"></i><i class="fw-now" style="left:${along(v.load)}"></i><span style="left:0">60%</span><span style="left:25%">70%</span><span style="left:50%">80%</span><span style="left:75%">90%</span><span style="left:100%">100%</span></div>
<p class="fw-say">${v.floor ? `${n[0].toUpperCase()}${n.slice(1)} tasks can’t go below ${share(bound(v.tasks.length))}.` : `Lowest load reached with ${n} tasks: ${share(lowest)}`}</p>`;
}

export function render(v: View): string {
  return `<div class="rt-lanes" data-part="lanes">${lanes(v, false)}</div>
<div data-part="readout">${readout(v, v.load)}</div>
<div class="fw-buttons"><button type="button" name="add" disabled>Add a task</button><button type="button" name="remove" disabled>Remove a task</button></div>`;
}
