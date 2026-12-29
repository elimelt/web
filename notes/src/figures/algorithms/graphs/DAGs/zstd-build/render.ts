// Three schedules of the 124 commands of zstd's build, drawn from
// zstd-schedules.json, which ninja_rules.py in DAGs-experiments writes.
// The four longest commands are named, the others are one grey path.

import data from "../../../../../../content/algorithms/graphs/DAGs-experiments/zstd-schedules.json" with { type: "json" };

export type Bar = [worker: number, start: number, ms: number];
export interface Schedule {
  end: number;
  bars: Bar[];
  long: [name: string, worker: number, start: number, ms: number][];
}
export const schedules = data as unknown as Record<"file" | "commands" | "seconds", Schedule>;

const WORKERS = 8;
const AXIS = 9000;
const ROW = 14;
const GAP = 1;
const pct = (ms: number) => `${((ms / AXIS) * 100).toFixed(2)}%`;
const sec = (ms: number) => (ms / 1000).toFixed(1);

function chart({ end, bars, long }: Schedule, rule: string, who: string): string {
  // One unit is 10 ms wide. A sliver is left between two commands of a worker.
  const path = bars.map(([w, start, ms]) => `M${start / 10} ${w * ROW}h${Math.max(ms / 10 - 1.6, 0.6).toFixed(1)}v${ROW - GAP}H${start / 10}z`).join("");
  const named = long.map(([name, w, start, ms]) => `<span class="zb-long" style="left:${pct(start)};width:${pct(ms)};top:${w * ROW}px">${name}</span>`).join("");
  const label = `Ends after ${sec(end)} s. ${long.map(([name, , start, ms]) => `${name} runs from ${sec(start)} to ${sec(start + ms)} s`).join(", ")}.`;
  return `<p><span>${rule}${who && ` <small>${who}</small>`}</span><b>${sec(end)} s</b></p>
<div class="zb-plot" role="img" aria-label="${label}"><svg viewBox="0 0 ${AXIS / 10} ${WORKERS * ROW}" preserveAspectRatio="none"><path class="zb-rest" d="${path}"/></svg>${named}<i class="zb-end" style="left:${pct(end)}"></i></div>`;
}

export function render(): string {
  const ticks = [0, 2, 4, 6, 8].map((s) => `<i style="left:${pct(s * 1000)}">${s}${s === 8 ? " s" : ""}</i>`).join("");
  return `${chart(schedules.file, "First in the build file", "Ninja 1.11")}
${chart(schedules.commands, "Longest chain in commands", "Ninja 1.12")}
${chart(schedules.seconds, "Longest chain in seconds", "")}
<div class="zb-axis" aria-hidden="true">${ticks}</div>`;
}
