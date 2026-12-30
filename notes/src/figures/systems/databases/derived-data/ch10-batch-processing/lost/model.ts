// The same three steps, once as three MapReduce jobs with files between them
// and once as a single graph of operators. A machine is lost, and whatever it
// alone still held has to be computed again.

export const MACHINES = ["A", "B", "C", "D"];

export interface Stage {
  name: string;
  /** The job or step it belongs to: 0 join, 1 count, 2 top five. */
  step: number;
  tasks: number;
  /** True when its output is written to the replicated file system. */
  file: boolean;
  /** Reads everything the stage before wrote (a shuffle), or only its own share of it. */
  shuffle: boolean;
}

export const JOBS: Stage[] = [
  { name: "map", step: 0, tasks: 8, file: false, shuffle: false },
  { name: "reduce", step: 0, tasks: 4, file: true, shuffle: true },
  { name: "map", step: 1, tasks: 4, file: false, shuffle: false },
  { name: "reduce", step: 1, tasks: 4, file: true, shuffle: true },
  { name: "map", step: 2, tasks: 4, file: false, shuffle: false },
  { name: "reduce", step: 2, tasks: 1, file: true, shuffle: true },
];

export const GRAPH: Stage[] = [
  { name: "read", step: 0, tasks: 8, file: false, shuffle: false },
  { name: "join", step: 0, tasks: 4, file: false, shuffle: true },
  { name: "count", step: 1, tasks: 4, file: false, shuffle: true },
  { name: "top 5", step: 2, tasks: 1, file: true, shuffle: true },
];

/** Which machine runs task t of a stage. */
export const machineOf = (t: number): number => t % MACHINES.length;

/** The stage that is about to run when the shuffle of a step begins. */
export const beginning = (plan: Stage[], step: number): number => plan.findIndex((s) => s.step === step && s.shuffle);

/**
 * Tasks to run again, as "stage:task", when `lost` goes down just before stage
 * `now` starts. The job's own input is in the replicated file system.
 */
export function again(plan: Stage[], now: number, lost: number): Set<string> {
  const out = new Set<string>();
  /** Task t of stage s is about to run: make sure it can read its input. */
  const need = (s: number, t: number): void => {
    if (s === 0 || plan[s - 1].file) return;
    const inputs = plan[s].shuffle ? Array.from({ length: plan[s - 1].tasks }, (_, i) => i) : [t];
    for (const i of inputs) {
      const id = `${s - 1}:${i}`;
      if (machineOf(i) !== lost || out.has(id)) continue;
      out.add(id);
      need(s - 1, i);
    }
  };
  for (let t = 0; t < plan[now].tasks; t++) need(now, t);
  return out;
}

export const done = (plan: Stage[], now: number): number => plan.slice(0, now).reduce((a, s) => a + s.tasks, 0);
