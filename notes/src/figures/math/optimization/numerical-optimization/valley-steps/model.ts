// Gradient descent in a valley that is a plain parabola in each of its own
// directions. A step of size a turns the error x into x - a * h * x there,
// where h is the curvature.

export interface Direction { name: string; h: number }
export const DIRECTIONS: Direction[] = [
  { name: "Along the floor", h: 1 },
  { name: "Across the valley", h: 100 },
  { name: "A third direction", h: 10 },
];

export const GOAL = 0.001;
/** Beyond this the reader has seen enough, and sums would soon overflow. */
export const GONE = 1e12;

/** The sizes the slider stops at. */
export const SIZES: number[] = [0.001, 0.01, 0.1].flatMap((d) => [1, 1.2, 1.5, 1.9, 2, 2.1, 2.5, 3, 4, 5, 6, 7, 8, 9].map((m) => Number((m * d).toPrecision(2)))).concat([1, 1.2, 1.5, 1.9, 2]);

/** One press of a button: the same step taken once or many times. */
export interface Run { size: number; times: number }
export interface State { dirs: number; runs: Run[]; next: number }

export const OPENING: State = { dirs: 2, runs: [{ size: 0.015, times: 10 }], next: 0.015 };

export const land = (x: number, size: number, h: number): number => x * (1 - size * h) + 0; // + 0 turns -0 into 0

/** Where one direction's error has been: the last `keep` places, now last. */
export function trail(runs: Run[], h: number, keep = Infinity): number[] {
  const out = [1];
  for (const { size, times } of runs) {
    for (let i = 0; i < times; i++) out.push(land(out[out.length - 1], size, h));
  }
  return keep < out.length ? out.slice(-keep) : out;
}

export const errors = (s: State): number[] => DIRECTIONS.slice(0, s.dirs).map((d) => trail(s.runs, d.h, 1)[0]);
export const taken = (runs: Run[]): number => runs.reduce((n, r) => n + r.times, 0);

/** Neighbouring runs of one size as one, for reading. */
export function merged(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if (last?.size === r.size) last.times += r.times;
    else out.push({ ...r });
  }
  return out;
}

/** "3:0.01,1x2": three directions, a step of 0.01 and then two of 1. */
export function parse(text: string): State {
  const [dirs, list] = text.split(":");
  const runs = list ? list.split(",").map((t) => {
    const [size, times = 1] = t.split("x").map(Number);
    return { size, times };
  }) : [];
  return { dirs: Number(dirs), runs, next: runs.length ? runs[runs.length - 1].size : OPENING.next };
}
