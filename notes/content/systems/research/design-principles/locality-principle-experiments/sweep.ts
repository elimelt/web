// How much of the time the processor works, for 1 to 12 programs at once.
//   node sweep.ts > sweep.json          (about two minutes)
// Each entry is the median, lowest and highest of five runs that start the
// programs at different places, in percent, over 60 million references after a
// warm-up of 20 million. A program that ends starts again.
import { Machine, type Settings } from "../../../../../src/figures/systems/research/design-principles/locality-principle/machine/model.ts";
import { programs } from "../../../../../src/figures/systems/research/design-principles/locality-principle/machine/programs.node.ts";
import { queue } from "../../../../../src/figures/systems/research/design-principles/locality-principle/machine/programs.ts";

const WARM = 20e6;
const LONG = 80e6;
const cases: [string, Partial<Machine>, Partial<Settings>][] = [
  ["lru", {}, {}],
  ["fifo", { policy: "fifo" }, {}],
  ["oracle", { policy: "oracle" }, {}],
  ["lru, disk 2x as fast", {}, { fault: 5_000 }],
  ["lru, disk 10x as fast", {}, { fault: 1_000 }],
  ["working sets must fit", { admission: "fit" }, {}],
];

const out: Record<string, number[][]> = {};
for (const [name, set, settings] of cases) {
  out[name] = [];
  for (let n = 1; n <= 12; n++) {
    const runs = [0, 1, 2, 3, 4].map((k) => {
      const m = Object.assign(new Machine(queue(programs, { shift: k * 131_071, count: n, runs: Infinity }), settings), set);
      if (m.admission === null) m.jobs.forEach((j) => m.admit(j));
      m.run(WARM);
      const before = m.worked;
      m.run(LONG);
      return Math.round((100 * (m.worked - before)) / (LONG - WARM));
    });
    runs.sort((a, b) => a - b);
    out[name].push([runs[2], runs[0], runs[4]]);
  }
}
// Mean and largest working set of each program alone, over its recording.
const sets: Record<string, { mean: number; max: number }> = {};
for (const p of programs) {
  const last = new Int32Array(256).fill(-1e9);
  let sum = 0;
  let max = 0;
  let count = 0;
  const twice = p.refs.length * 2;
  for (let i = 0; i < twice; i++) {
    last[p.refs[i % p.refs.length]] = i;
    if (i < p.refs.length || i % 500) continue;
    let w = 0;
    for (let q = 0; q < p.pages; q++) if (last[q] > i - 50_000) w++;
    sum += w;
    count++;
    max = Math.max(max, w);
  }
  sets[p.name] = { mean: Math.round(sum / count), max };
}
console.log(JSON.stringify({ work: out, sets }, null, 1).replace(/\n\s+(\d+),\n\s+(\d+),\n\s+(\d+)\n\s+\]/g, "$1, $2, $3]"));
