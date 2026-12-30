// The reader's guess: one value for every half second after the guest starts to
// take memory. It is drawn with a pointer, or set one step of the story at a time.

export const END = 36;
export const TOP = 700;
export const STEP = 0.5;

export interface Phase { name: string; from: number; to: number }
export interface Guess { start: number; values: number[] }

const clamp = (v: number): number => Math.max(0, Math.min(TOP, Math.round(v)));

export const flat = (start: number, level: number): Guess => ({ start, values: Array(Math.round((END - start) / STEP) + 1).fill(level) });
export const time = (g: Guess, i: number): number => g.start + i * STEP;
export const index = (g: Guess, t: number): number => Math.max(0, Math.min(g.values.length - 1, Math.round((t - g.start) / STEP)));
export const valueAt = (g: Guess, t: number): number => g.values[index(g, t)];
/** Where the handle of a step stands, and so the value it reads. */
export const middle = (p: Phase): number => (p.from + p.to) / 2;

/** A piece of a drawn line, from the pointer's last place to this one. The first point is known and stays. */
export function stroke(g: Guess, t0: number, v0: number, t1: number, v1: number): Guess {
  const values = [...g.values];
  const [a, b] = [index(g, t0), index(g, t1)];
  const step = a <= b ? 1 : -1;
  for (let i = a; ; i += step) {
    if (i > 0) values[i] = clamp(a === b ? v1 : v0 + ((v1 - v0) * (i - a)) / (b - a));
    if (i === b) break;
  }
  return { ...g, values };
}

/** Sets one whole step to a level, with straight lines to the steps beside it. */
export function level(g: Guess, phases: Phase[], k: number, v: number): Guess {
  const values = [...g.values];
  const [a, b] = [index(g, phases[k].from), index(g, phases[k].to)];
  for (let i = a; i <= b; i++) values[i] = clamp(v);
  const ramp = (from: number, to: number) => {
    for (let i = from + 1; i < to; i++) values[i] = clamp(values[from] + ((values[to] - values[from]) * (i - from)) / (to - from));
  };
  ramp(k ? index(g, phases[k - 1].to) : 0, a);
  if (k + 1 < phases.length) ramp(b, index(g, phases[k + 1].from));
  return { ...g, values };
}
