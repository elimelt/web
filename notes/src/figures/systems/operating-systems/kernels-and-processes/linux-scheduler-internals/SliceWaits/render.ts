// Twenty wakeups lined up at the moment of waking, for one requested slice.
import { AFTER, BEFORE, KERNEL, STOPS, WORK, rows, score, type Score } from "./model.ts";

export const START = STOPS.indexOf(2100);
const NAME = ["encode", "build", "editor"];
const pct = (x: number): string => `${((x / (BEFORE + AFTER)) * 100).toFixed(2)}%`;
const x = (us: number): string => pct(us + BEFORE);
export const label = (us: number): string => `${us / 1000} ms${us === 2100 ? ", the default" : ""}`;

export function rowsHtml(slice: number, onTime: boolean): string {
  return rows(slice, onTime)
    .map((r) => {
      const runs = r.runs.map(([i, a, b]) => `<i class="sw-${NAME[i]}" style="left:${x(a)};width:${pct(b - a)}"></i>`).join("");
      const ticks = r.ticks.map((t) => `<u style="left:${x(t)}"></u>`).join("");
      return `<span class="sw-row">${runs}${ticks}</span>`;
    })
    .join("");
}

export function sayHtml(i: number, onTime: boolean, { atOnce, done, ahead }: Pick<Score, "atOnce" | "done" | "ahead">): string {
  // The measured task's requests ended on time, which only matters if they are shorter than its work.
  const k = onTime || STOPS[i] > WORK ? KERNEL[STOPS[i]] : undefined;
  return `The work is done <b>${done.toFixed(2)} ms</b> after waking, on average. ${Math.round(atOnce * 100)}% of wakeups start immediately${k ? ` (${Math.round(k.atOnce * 100)}% measured on Linux 6.18)` : ""}, and ${Math.round(ahead * 100)}% end with the editor ahead of its share.`;
}

/** Scores for every slice, first with requests that end at a tick, then on time. */
export const pack = (scores: Score[]): string => scores.map((s) => `${s.atOnce.toFixed(4)},${s.done.toFixed(4)},${s.ahead.toFixed(4)}`).join(" ");

export function render(): string {
  const scores = [false, true].flatMap((onTime) => STOPS.map((s) => score(s, onTime)));
  return `<label class="sw-ask"><span>The editor’s slice: <output data-part="slice">${label(STOPS[START])}</output></span><input type="range" name="stop" min="0" max="${STOPS.length - 1}" step="1" value="${START}" aria-label="The editor’s slice" aria-valuetext="${label(STOPS[START])}" disabled></label>
<div class="sw-plot" role="img" aria-label="Each row is one wakeup; the editor's run starts at the vertical line, or later if it has to wait">
<div class="sw-rows" data-part="rows">${rowsHtml(STOPS[START], false)}</div>
<span class="sw-woke" style="left:${x(0)}"></span>
<div class="sw-axis"><span style="left:${x(0)}">wakes</span>${[2, 4, 6].map((t) => `<span style="left:${x(t * 1000)}">${t} ms</span>`).join("")}</div>
</div>
<p class="sw-say" data-part="say" aria-live="polite" data-scores="${pack(scores)}">${sayHtml(START, false, scores[START])}</p>
<p class="sw-key"><span class="sw-chip sw-editor"></span> editor, 0.52 ms of CPU per wakeup <span class="sw-chip sw-build"></span> <span class="sw-chip sw-encode"></span> two tasks that never sleep <span class="sw-chip sw-tick"></span> clock tick. Simulated: 20 typical wakeups are drawn, and the numbers are over 4,800.</p>
<label class="sw-time"><input type="checkbox" name="time" disabled> End the editor’s requests as soon as they are used up. Linux 6.18 mostly ends them at the next clock tick.</label>`;
}
