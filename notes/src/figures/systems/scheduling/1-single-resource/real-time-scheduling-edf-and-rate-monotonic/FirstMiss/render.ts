// The first eight milliseconds of the opening pair under both rules.

import { axisHtml, lanesHtml, at } from "../shared/lanes.ts";
import { simulate, type Policy, type Task } from "../shared/schedule.ts";

export const PAIR: Task[] = [
  { c: 2, t: 5 },
  { c: 4, t: 7 },
];
const SPAN = 8;
const MISS = 7;

function rule(policy: Policy, title: string, note: string): string {
  const blocks = simulate(PAIR, policy, SPAN);
  const lanes = PAIR.map((x, task) => ({
    name: `${x.c} of every ${x.t}`,
    pieces: blocks
      .filter((b) => b.task === task)
      .map((b) => ({
        start: b.start,
        end: b.end,
        look: b.start >= b.deadline ? "late" : policy === "fixed" && b.start < MISS && b.deadline > MISS ? "wait" : "plain",
        label: b.start >= b.deadline ? "late" : b.end - b.start > 1 ? `due ${b.deadline}` : "",
      })),
    marks: Array.from({ length: Math.floor(SPAN / x.t) }, (_, k) => (k + 1) * x.t).filter((t) => policy === "edf" || t !== MISS), // the red line marks that one
  }));
  const line = policy === "fixed" ? `<b class="fm-line" style="left:${at(MISS, SPAN)}"></b>` : "";
  return `<div class="fm-rule"><p><b>${title}</b> ${note}</p><div class="rt-lanes">${lanesHtml(lanes, SPAN, line)}${axisHtml([0, 5, 7], SPAN, (t) => (t ? String(t) : "0 ms"))}</div></div>`;
}

export const render = (): string =>
  rule("fixed", "Shorter period first.", "At 5 ms the second task has 1 ms to go, and is pushed aside for a job due at 10.") +
  rule("edf", "Nearer deadline first.", "At 5 ms the job due at 7 goes on, and the job due at 10 waits.");
