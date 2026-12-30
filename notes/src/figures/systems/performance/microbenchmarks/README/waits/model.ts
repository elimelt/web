// The two random loops of the results table in steady running, as if every
// load waited as long as the chase's. Times in ns.
export const WAIT = 97.4;
export const GAP = 7.9;
export const SPAN = 200;

export interface Load { start: number; end: number; lane: number }

/** Loads `gap` apart, each in the first lane that is free, over [0, SPAN]. */
export function loads(gap: number, wait = WAIT): Load[] {
  const free: number[] = [];
  const all: Load[] = [];
  const before = Math.ceil(wait / gap);
  for (let k = -3 * before; k * gap < SPAN; k++) {
    const start = k * gap;
    let lane = free.findIndex((t) => t <= start + 1e-9);
    if (lane < 0) lane = free.push(0) - 1;
    free[lane] = start + wait;
    if (start + wait > 0) all.push({ start, end: start + wait, lane });
  }
  return all;
}

export const answers = (all: Load[]): number[] => all.map((l) => l.end).filter((t) => t > 0 && t <= SPAN);
