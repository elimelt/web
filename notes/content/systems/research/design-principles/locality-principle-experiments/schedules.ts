// Twelve programs of two million references each: when does each one finish?
//   node schedules.ts > ../../../../../src/figures/systems/research/design-principles/locality-principle/queue/schedules.json
//   node schedules.ts check > schedules_check.json    other starting places and windows
import { Machine } from "../../../../../src/figures/systems/research/design-principles/locality-principle/machine/model.ts";
import { programs } from "../../../../../src/figures/systems/research/design-principles/locality-principle/machine/programs.node.ts";
import { queue } from "../../../../../src/figures/systems/research/design-principles/locality-principle/machine/programs.ts";
import { schedule } from "../../../../../src/figures/systems/research/design-principles/locality-principle/queue/model.ts";

const lines = (o: object) => console.log(JSON.stringify(o).replace(/("(?:\d+|fit|starts|windows)":)/g, "\n$1"));

if (process.argv[2] === "check") {
  const finish = (admission: number | "fit", shift: number, window?: number) => {
    const m = new Machine(queue(programs, { shift }), window ? { window } : {});
    m.admission = admission;
    m.run(1e10);
    return m.jobs.map((j) => Math.round(j.finished / 1e6));
  };
  const starts = [0, 1, 2, 3, 4].map((k) => ({ all: finish(12, k * 131_071), four: finish(4, k * 131_071), one: finish(1, k * 131_071), fit: finish("fit", k * 131_071) }));
  const windows = Object.fromEntries([1e3, 5e3, 2e4, 5e4, 2e5, 1e6].map((w) => [w, Math.max(...finish("fit", 0, w))]));
  lines({ starts, windows });
} else {
  lines(Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, "fit" as const].map((a) => [a, schedule(programs, a)])));
}
