// Weighted max-min shares of one processor. Each task has a weight and a
// demand (the part of the processor it would use if it were alone).

export interface Task {
  name: string;
  weight: number;
  /** Percent of the processor. */
  wants: number;
}

export const OPENING: Task[] = [
  { name: "editor", weight: 1, wants: 10 },
  { name: "call", weight: 1, wants: 40 },
  { name: "compiler", weight: 1, wants: 100 },
];
export const MOST_WEIGHT = 2;

export interface Shares {
  gets: number[];
  /** Percent per unit of weight that a task still short of its demand gets; Infinity if all are satisfied. */
  level: number;
}

/** Hand out equal parts per weight; whoever wants less keeps its demand and leaves the rest to the others. */
export function share(tasks: Task[]): Shares {
  const gets = tasks.map(() => 0);
  let open = tasks.map((_, i) => i);
  let left = 100;
  while (open.length) {
    const level = left / open.reduce((sum, i) => sum + tasks[i].weight, 0);
    const content = open.filter((i) => tasks[i].wants <= level * tasks[i].weight + 1e-9);
    if (!content.length) {
      for (const i of open) gets[i] = level * tasks[i].weight;
      return { gets, level };
    }
    for (const i of content) {
      gets[i] = tasks[i].wants;
      left -= gets[i];
    }
    open = open.filter((i) => !content.includes(i));
  }
  return { gets, level: Infinity };
}
