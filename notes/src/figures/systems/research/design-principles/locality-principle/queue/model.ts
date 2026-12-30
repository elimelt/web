// The twelve programs of the queue figure, run to the end.

import { Machine, type Program } from "../machine/model.ts";
import { queue } from "../machine/programs.ts";

export interface Row {
  name: string;
  /** When it was running, in units of 100,000 references. */
  stays: [number, number][];
}

export function schedule(programs: Program[], admission: number | "fit"): Row[] {
  const m = new Machine(queue(programs));
  m.admission = admission;
  m.run(1e10);
  const round = (t: number) => Math.round(t / 1e5);
  return m.jobs.map((j) => ({ name: j.program.name, stays: j.stays.map(([a, b]) => [round(a), round(b)]) }));
}
