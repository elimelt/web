// A made-up stream in the manner of SONET: frames of one fixed size, each
// beginning with F6 28, whose data sometimes holds F6 28 too. The receiver
// joins somewhere in the middle of a frame.

export const PERIOD = 27;
export const FRAMES = 14;
export const LENGTH = PERIOD * FRAMES;
/** Bytes already gone when the receiver starts to listen. */
export const JOIN = 11;
/** Where a byte goes missing, if one does. */
export const LOST = 196;
/** F6 28 inside the data: [frame, byte]. */
const DECOYS = [[1, 9], [3, 20], [6, 14], [9, 5], [12, 16]];
export const MIN = 20;
export const MAX = 34;

/** A small seeded generator (mulberry32). */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export function stream(lose = false): number[] {
  const next = random(810);
  const all = Array.from({ length: LENGTH + PERIOD * 2 }, (_, i) => (i % PERIOD === 0 ? 0xf6 : i % PERIOD === 1 ? 0x28 : Math.floor(next() * 256)));
  for (const [f, b] of DECOYS) all.splice(f * PERIOD + b, 2, 0xf6, 0x28);
  const heard = all.slice(JOIN);
  if (lose) heard.splice(LOST, 1);
  return heard.slice(0, LENGTH);
}

/** Where F6 28 occurs. */
export const marks = (s: number[]): number[] => s.flatMap((v, i) => (v === 0xf6 && s[i + 1] === 0x28 ? [i] : []));

/** The most marks that share a column when the stream is cut into rows of this width. */
export function aligned(at: number[], width: number): number {
  const n = new Array<number>(width).fill(0);
  for (const i of at) n[i % width]++;
  return Math.max(...n);
}
