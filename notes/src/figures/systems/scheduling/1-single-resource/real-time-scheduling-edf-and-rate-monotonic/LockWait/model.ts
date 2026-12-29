// One lock, three jobs. The weather job (lowest priority) takes the lock at
// 1; the bus job (highest) needs it from 2; the radio job (middle) arrives at
// 3 and never touches it. Fixed priorities, whole ticks.

export const NAMES = ["Bus", "Radio", "Weather"];
export const SPAN = 20;
export const SHORTEST = 1;
export const LONGEST = 12;
export const DUE = 10;
const RELEASED = [2, 3, 0];

export interface Tick {
  task: number;
  locked: boolean;
}

export function run(radio: number, inherit: boolean): Tick[] {
  // For each unit of work, whether it needs the lock.
  const work = [[true, false], new Array<boolean>(radio).fill(false), [false, true, true, true, false]];
  const done = [0, 0, 0];
  const out: Tick[] = [];
  let holder = -1;
  for (let now = 0; now < SPAN; now++) {
    const ready = [0, 1, 2].filter((i) => now >= RELEASED[i] && done[i] < work[i].length);
    const stuck = (i: number) => work[i][done[i]] && holder >= 0 && holder !== i;
    const top = ready[0];
    let task = -1;
    if (top !== undefined) task = stuck(top) && inherit ? holder : (ready.find((i) => !stuck(i)) ?? -1);
    if (task >= 0) {
      const locked = work[task][done[task]];
      if (locked) holder = task;
      done[task]++;
      if (holder === task && !work[task][done[task]]) holder = -1;
      out.push({ task, locked });
    } else out.push({ task: -1, locked: false });
  }
  return out;
}

/** When the bus job finishes. */
export const finish = (ticks: Tick[]): number => ticks.map((x) => x.task).lastIndexOf(0) + 1;
