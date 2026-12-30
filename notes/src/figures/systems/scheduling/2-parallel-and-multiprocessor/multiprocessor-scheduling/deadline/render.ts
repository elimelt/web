// Two processors over the first 12 ms, twice: C comes last, or gets its own.

import { block } from "../lanes.ts";
import { TASKS, edf } from "./model.ts";

const WINDOW = 12.4;

function plan(split: boolean, name: string, verdict: string): string {
  const plan = edf(TASKS, 2, 12, split);
  const lanes = ["", ""];
  // C's processor is drawn below, where its deadline is marked.
  const lower = plan.slots.find((s) => s.task === "C")!.cpu;
  for (const s of plan.slots) {
    const due = s.task === "C" && s.from < 11 ? 11 : s.to;
    const row = s.cpu === lower ? 1 : 0;
    lanes[row] += block(`mpd-${s.task}`, s.from, Math.min(s.to, due), WINDOW, s.task);
    if (s.to > due) lanes[row] += block("mpd-late", due, s.to, WINDOW);
  }
  const at = (ms: number, text: string) => `<span style="left:${Math.round((ms / WINDOW) * 1000) / 10}%">${text}</span>`;
  return `<div><p><b>${name}</b> ${verdict}</p><div class="mpd-lanes">${lanes.map((l) => `<div>${l}</div>`).join("")}<i class="mpd-due" style="left:${Math.round((11 / WINDOW) * 1000) / 10}%"></i></div><p class="mpd-axis">${at(0, "0")}${at(5, "5 ms")}${at(11, "11, C is due")}</p></div>`;
}

export const render = (): string =>
  `<div class="mpd-pair" role="img" aria-label="With one queue, A and B hold both processors for 2 ms and C, which needs 10 of its 11 ms, ends at 12. With A and B on one processor and C on the other, C ends at 10.">${plan(false, "One queue, earliest deadline first.", "C is <span class=\"mpd-red\">a millisecond late</span>.")}${plan(true, "C on a processor of its own.", "All deadlines are met.")}</div>`;
