// Tasks on machines, each task whole and on one machine. A machine is a square like the
// cluster's: tasks go tip to tail from the lower left, and what is left is the rectangle
// between the last tip and the upper right corner: a task uses up its columns and its rows. No DOM.

/** CPUs, and memory in units of 4 GB. */
export type Size = readonly [number, number];
export interface Task {
  team: 0 | 1;
  size: Size;
}

export const CAP: Size = [8, 8];
export const GB = 4;
export const MACHINES = 3;
/** Whose turn it is alternates; the sizes are made up. */
export const TASKS: Task[] = [
  { team: 0, size: [3, 2] },
  { team: 1, size: [2, 5] },
  { team: 0, size: [4, 1] },
  { team: 1, size: [1, 5] },
  { team: 0, size: [4, 1] },
  { team: 1, size: [1, 5] },
  { team: 0, size: [4, 1] },
];

/** The machine of each task, or -1 while it waits. */
export type Places = number[];

export const free = (places: Places, machine: number): Size => {
  let [c, m] = CAP;
  places.forEach((p, i) => {
    if (p !== machine) return;
    c -= TASKS[i].size[0];
    m -= TASKS[i].size[1];
  });
  return [c, m];
};

export const fits = (size: Size, room: Size): boolean => size[0] <= room[0] && size[1] <= room[1];

/** What a new task looks for among the machines with room. "both" adds up the emptiest and the most even. */
export type Pick = "first" | "fullest" | "emptiest" | "even" | "both";

/** How good a machine looks with the task on it, from 0 to 1. Ties go to the lower number. */
const SCORE: Record<Pick, (cpus: number, memory: number) => number> = {
  first: () => 0,
  fullest: (c, m) => (c + m) / 2,
  emptiest: (c, m) => 1 - (c + m) / 2,
  even: (c, m) => 1 - Math.abs(c - m),
  both: (c, m) => (SCORE.emptiest(c, m) + SCORE.even(c, m)) / 2,
};

/** Places the tasks in order, each where the score is highest. */
export function place(pick: Pick): Places {
  const places: Places = TASKS.map(() => -1);
  TASKS.forEach((t, i) => {
    const open = Array.from({ length: MACHINES }, (_, m) => m).filter((m) => fits(t.size, free(places, m)));
    const score = (m: number) => {
      const [c, g] = free(places, m);
      return Math.round(1e9 * SCORE[pick](1 - (c - t.size[0]) / CAP[0], 1 - (g - t.size[1]) / CAP[1]));
    };
    open.sort((a, b) => score(b) - score(a) || a - b);
    if (open.length) places[i] = open[0];
  });
  return places;
}

export const totalFree = (places: Places): Size => {
  const all = Array.from({ length: MACHINES }, (_, m) => free(places, m));
  return [all.reduce((s, f) => s + f[0], 0), all.reduce((s, f) => s + f[1], 0)];
};
