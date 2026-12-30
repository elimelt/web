// Nine programs at once: who gets the processor, and how many faults it takes.
//   node nine.ts > nine.json
// Sums over the five runs of sweep.ts: percent of the work done by the three
// copies of each program, and faults per million references of machine time.
import { Machine, type Policy } from "../../../../../src/figures/systems/research/design-principles/locality-principle/machine/model.ts";
import { programs } from "../../../../../src/figures/systems/research/design-principles/locality-principle/machine/programs.node.ts";
import { queue } from "../../../../../src/figures/systems/research/design-principles/locality-principle/machine/programs.ts";

const WARM = 20e6;
const LONG = 80e6;
const out: Record<string, object> = {};
for (const policy of ["lru", "fifo", "oracle"] as Policy[]) {
  const work: Record<string, number> = { sort: 0, gzip: 0, bzip2: 0 };
  let faults = 0;
  for (let k = 0; k < 5; k++) {
    const m = new Machine(queue(programs, { shift: k * 131_071, count: 9, runs: Infinity }));
    m.policy = policy;
    m.jobs.forEach((j) => m.admit(j));
    m.run(WARM);
    const before = m.jobs.map((j) => [j.v, j.faults]);
    m.run(LONG);
    m.jobs.forEach((j, i) => {
      work[j.program.name] += j.v - before[i][0];
      faults += j.faults - before[i][1];
    });
  }
  const all = work.sort + work.gzip + work.bzip2;
  out[policy] = {
    percentOfWork: Object.fromEntries(Object.entries(work).map(([n, v]) => [n, Math.round((100 * v) / all)])),
    faultsPerMillion: Math.round(faults / ((5 * (LONG - WARM)) / 1e6)),
  };
}
console.log(JSON.stringify(out, null, 1));
