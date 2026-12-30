// Two still panels: seconds of reading queued at each of eight servers over
// the hour, under two rules, on one scale. Recorded by figure_data.py.

import data from "./data.json" with { type: "json" };

const W = 330;
const LEFT = 14;
const PITCH = 46;
const ROW = 40;
const TOP = 8;
export const SCALE = 75; // seconds that fill a row
const HEIGHT = TOP + 8 * PITCH + 18;
const bins = data.home.queues[0].length;
const x = (i: number): number => LEFT + (i / bins) * (W - LEFT);

function panel(name: string, rule: "home" | "queue"): string {
  const d = data[rule];
  const rows = d.queues
    .map((q, s) => {
      const base = TOP + (s + 1) * PITCH;
      const line = q.map((v, i) => `${x(i).toFixed(1)},${(base - (v / SCALE) * ROW).toFixed(1)} ${x(i + 1).toFixed(1)},${(base - (v / SCALE) * ROW).toFixed(1)}`).join(" ");
      return `<polygon class="rq-${rule}" points="${LEFT},${base} ${line} ${W},${base}"/><line class="rq-base" x1="${LEFT}" x2="${W}" y1="${base}" y2="${base}"/><text class="rq-text" x="${LEFT - 5}" y="${base - 2}" text-anchor="end">${s + 1}</text>`;
    })
    .join("");
  const end = TOP + 8 * PITCH;
  const ticks = [0, 20, 40].map((m) => `<text class="rq-text" x="${x((m * 60) / data.step).toFixed(1)}" y="${end + 13}">${m ? `${m} min` : "0"}</text>`).join("");
  const most = Math.max(...d.queues.flat());
  const [s, i] = d.queues.flatMap((q, a) => q.map((v, b) => [a, b, v])).find((c) => c[2] === most)!;
  // The highest queue has its height measured beside it, where it has drained again, on the side with room.
  const step = i < bins / 2 ? 1 : -1;
  let clear = i;
  while (d.queues[s][clear] > most / 4) clear += step;
  const at = x(clear + step * 2);
  const base = TOP + (s + 1) * PITCH;
  const top = base - (most / SCALE) * ROW;
  const peak = `<path class="rq-mark" d="M${(at - 3).toFixed(1)} ${top.toFixed(1)}h6m-3 0V${base}m-3 0h6"/><text class="rq-text rq-peak" x="${(at + step * 5).toFixed(1)}" y="${(top + 8).toFixed(1)}" text-anchor="${step > 0 ? "start" : "end"}">${most} s queued</text>`;
  return `<div class="rq-panel"><p class="rq-head"><b>${name}</b><span>${Math.round(d.reuse * 100)}% reused</span></p>
<svg class="rq-plot" viewBox="0 0 ${W} ${HEIGHT}" role="img" aria-label="${name}: seconds queued at each of eight servers over the hour, at most ${most}; mean wait ${d.mean.toFixed(1)} seconds">${rows}${ticks}${peak}</svg>
<p class="rq-wait">Mean wait <b>${d.mean.toFixed(1)} s</b></p></div>`;
}

export function render(): string {
  return `<div class="rq-panels">${panel("A home for each conversation", "home")}${panel("Always the shortest queue", "queue")}</div>
<p class="rq-foot">Seconds of reading queued at each of the eight servers through the hour, all to one scale. Simulated.</p>`;
}
