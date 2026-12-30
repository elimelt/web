// 54 days of a job that is interrupted 419 times, Llama 3's count, at random
// moments. After each interruption it goes on from its last finished save.
// Restarting is taken to be instant, so the loss shown is saves and redone work.
// Times are in minutes.

export const DAYS = 54;
export const FAILURES = 419;
export const HORIZON = DAYS * 1440;
/** Mean gap between interruptions. */
export const GAP = HORIZON / FAILURES;

/** Minutes between saves that the slider offers. */
export const EVERY = [2, 3, 4, 5, 6, 8, 10, 13, 16, 19, 23, 28, 35, 45, 60, 80, 120, 180, 240, 360, 480];
/** Minutes a save holds the GPUs up. */
export const COSTS = [5 / 60, 1, 5];

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function failures(seed = 1): number[] {
  const next = rng(seed);
  return Array.from({ length: FAILURES }, () => next() * HORIZON).sort((a, b) => a - b);
}

export type Kind = "kept" | "save" | "lost";
export interface Piece { kind: Kind; from: number; to: number }

/** What the job does from minute 0 to `until`, piece by piece. */
export function replay(every: number, cost: number, fails: number[], until = HORIZON): Piece[] {
  const out: Piece[] = [];
  let t = 0;
  for (const f of [...fails.filter((x) => x < until), Infinity]) {
    const stop = Math.min(f, until);
    while (t + every + cost <= stop) {
      out.push({ kind: "kept", from: t, to: t + every }, { kind: "save", from: t + every, to: t + every + cost });
      t += every + cost;
    }
    if (stop > t) {
      if (f === Infinity) {
        // The end of the window, not a failure: the work since the last save stands.
        const worked = Math.min(stop, t + every);
        out.push({ kind: "kept", from: t, to: worked });
        if (stop > worked) out.push({ kind: "save", from: worked, to: stop });
      } else {
        out.push({ kind: "lost", from: t, to: stop });
      }
    }
    t = stop;
  }
  return out;
}

export interface Shares { kept: number; save: number; lost: number }

export function shares(every: number, cost: number, fails: number[]): Shares {
  const sum: Shares = { kept: 0, save: 0, lost: 0 };
  for (const p of replay(every, cost, fails)) sum[p.kind] += p.to - p.from;
  for (const k of ["kept", "save", "lost"] as const) sum[k] /= HORIZON;
  return sum;
}

/** Expected share not kept, for interruptions at a constant rate. */
export const expected = (every: number, cost: number): number => 1 - every / (GAP * Math.expm1((every + cost) / GAP));

/** The two parts of that loss: finished saves, and work that is done again. */
export function expectedParts(every: number, cost: number): { save: number; lost: number } {
  const all = expected(every, cost);
  const save = ((1 - all) * cost) / every;
  return { save, lost: all - save };
}

export const young = (cost: number): number => Math.sqrt(2 * cost * GAP);
