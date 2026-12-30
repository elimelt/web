// A program with one thread on every CPU: a millisecond of work, then a
// barrier where early threads sleep. The last CPU is shared with a thread that
// never sleeps, in turns of 4 ms. Time is in ticks of 0.05 ms.

export const TICKS = 20;
export const STEP = TICKS;
export const TURN = 4 * TICKS;

export interface Block {
  cpu: number;
  from: number;
  to: number;
  who: "program" | "other";
}

export interface Run {
  blocks: Block[];
  /** Steps finished within the window. */
  steps: number;
}

export function run(cpus: number, window: number, busy: boolean): Run {
  const left = new Array<number>(cpus).fill(STEP);
  const blocks: Block[] = [];
  const open: (Block | undefined)[] = [];
  let steps = 0;
  for (let t = 0; t < window; t++) {
    for (let cpu = 0; cpu < cpus; cpu++) {
      const taken = busy && cpu === cpus - 1 && Math.floor(t / TURN) % 2 === 1;
      if (!taken && !left[cpu]) {
        open[cpu] = undefined; // asleep at the barrier
        continue;
      }
      const who = taken ? "other" : "program";
      const last = open[cpu];
      if (last && last.who === who && (taken || left[cpu] < STEP)) last.to = t + 1;
      else blocks.push((open[cpu] = { cpu, from: t, to: t + 1, who }));
      if (!taken) left[cpu]--;
    }
    if (left.some((l) => l > 0)) continue;
    left.fill(STEP);
    steps++;
  }
  return { blocks, steps };
}
