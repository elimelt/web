// Forty points in a rectangle of 8 by 5 equal cells. No DOM.

export const WIDTH = 800;
export const HEIGHT = 500;
export const COLUMNS = 8;
export const ROWS = 5;
export const CELLS = COLUMNS * ROWS;
export const POINTS = 40;
/** The program that keeps points apart turns down a spot nearer than this to an earlier one. */
export const APART = 75;

export type Point = readonly [x: number, y: number];

/** A small seeded generator (mulberry32): numbers from 0 up to 1. */
export function generator(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const spot = (random: () => number): Point => [random() * WIDTH, random() * HEIGHT];

/** Every spot drawn without a look at the others. */
export function byChance(seed: number): Point[] {
  const random = generator(seed);
  return Array.from({ length: POINTS }, () => spot(random));
}

/** Spots drawn the same way, but turned down when they are too near an earlier one. */
export function keptApart(seed: number): Point[] {
  const random = generator(seed);
  for (;;) {
    const points: Point[] = [];
    for (let tries = 0; points.length < POINTS && tries < 20000; tries++) {
      const p = spot(random);
      if (points.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= APART)) points.push(p);
    }
    // Now and then the first few leave no room for the last.
    if (points.length === POINTS) return points;
  }
}

/** How many points each cell holds, row by row. A point on the far edge belongs to the last cell. */
export function cells(points: readonly Point[]): number[] {
  const held = new Array<number>(CELLS).fill(0);
  for (const [x, y] of points) {
    const c = Math.min(COLUMNS - 1, Math.max(0, Math.floor((x / WIDTH) * COLUMNS)));
    const r = Math.min(ROWS - 1, Math.max(0, Math.floor((y / HEIGHT) * ROWS)));
    held[r * COLUMNS + c]++;
  }
  return held;
}

/** How many cells hold 0, 1, 2, 3, and 4 or more points. */
export function tally(held: readonly number[]): number[] {
  const t = [0, 0, 0, 0, 0];
  for (const k of held) t[Math.min(k, 4)]++;
  return t;
}

/** Pairs of points that share a cell. */
export const pairs = (held: readonly number[]): number => held.reduce((s, k) => s + (k * (k - 1)) / 2, 0);

/** What the Poisson distribution with mean 1 says for the same five groups. */
export const POISSON: number[] = (() => {
  const p = [Math.exp(-1)];
  for (let k = 1; k < 4; k++) p.push(p[k - 1] / k);
  p.push(1 - p.reduce((a, b) => a + b, 0));
  return p.map((x) => x * CELLS);
})();
