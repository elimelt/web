// Programs A and B, one spinning thread of each on both CPUs. Each CPU gives
// its two threads turns of 4 ms in alternation; CPU 2 switches `shift` ticks
// after CPU 1. A tick is 0.05 ms, so nothing is rounded.

export const TICKS = 20; // in a millisecond
export const TURN = 4 * TICKS;
export const PERIOD = 2 * TURN;

export interface Block {
  cpu: number;
  prog: number;
  from: number;
  to: number;
  kind: "work" | "spin";
}

const holder = (cpu: number, t: number, shift: number): number => (((Math.floor((t - cpu * shift) / TURN) % 2) + 2) % 2);

interface Steady {
  blocks: Block[];
  /** Time both programs take, divided by running one after the other. */
  ratio: number;
}

const kept = new Map<string, Steady>();

/** What the CPUs do in `window` ticks, once the start no longer matters. */
export function steady(step: number, shift: number, window: number): Steady {
  const key = `${step} ${shift} ${window}`;
  const known = kept.get(key);
  if (known) return known;
  const warm = PERIOD * 50;
  const span = PERIOD * 150;
  const left = [step, step, step, step]; // thread = program * 2 + cpu
  const ends: number[][] = [[], []];
  const blocks: Block[] = [];
  const open: (Block | undefined)[] = [undefined, undefined];
  for (let t = 0; t < warm + span; t++) {
    for (let cpu = 0; cpu < 2; cpu++) {
      const prog = holder(cpu, t, shift);
      const i = prog * 2 + cpu;
      const kind = left[i] > 0 ? "work" : "spin";
      const fresh = kind === "work" && left[i] === step; // a block per step
      if (left[i] > 0) left[i]--;
      if (t < warm || t >= warm + window) continue;
      const at = t - warm;
      const last = open[cpu];
      if (last && !fresh && last.prog === prog && last.kind === kind) last.to = at + 1;
      else blocks.push((open[cpu] = { cpu, prog, from: at, to: at + 1, kind }));
    }
    for (const prog of [0, 1]) {
      if (left[prog * 2] || left[prog * 2 + 1]) continue;
      left[prog * 2] = left[prog * 2 + 1] = step;
      if (t >= warm) ends[prog].push(t);
    }
  }
  // A step's time, taken over whole rounds of the pattern: 40 steps never split one.
  const pace = ends.map((e) => {
    const n = Math.floor((e.length - 1) / 40) * 40;
    return (e[n] - e[0]) / n;
  });
  const out = { blocks, ratio: Math.max(...pace) / (2 * step) };
  kept.set(key, out);
  return out;
}
