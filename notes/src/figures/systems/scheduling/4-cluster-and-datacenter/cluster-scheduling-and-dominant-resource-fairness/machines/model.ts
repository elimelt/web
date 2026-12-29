// Tasks on machines, each task whole and on one machine. A machine is a square like the
// cluster's: tasks go tip to tail from the lower left, and what is left is the rectangle
// between the last tip and the upper right corner. No DOM.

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

export type Pick = "first" | "tight" | "spread";

/** Places the tasks in order: on the first machine with room, the fullest one, or the emptiest one. */
export function place(pick: Pick): Places {
  const places: Places = TASKS.map(() => -1);
  TASKS.forEach((t, i) => {
    const open = Array.from({ length: MACHINES }, (_, m) => m).filter((m) => fits(t.size, free(places, m)));
    const room = (m: number) => free(places, m)[0] + free(places, m)[1];
    if (pick === "tight") open.sort((a, b) => room(a) - room(b) || a - b);
    if (pick === "spread") open.sort((a, b) => room(b) - room(a) || a - b);
    if (open.length) places[i] = open[0];
  });
  return places;
}

export const totalFree = (places: Places): Size => {
  const all = Array.from({ length: MACHINES }, (_, m) => free(places, m));
  return [all.reduce((s, f) => s + f[0], 0), all.reduce((s, f) => s + f[1], 0)];
};
