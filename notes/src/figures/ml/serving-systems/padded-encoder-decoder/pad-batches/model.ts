// Twelve clips, cut with the note's fixed margin and encoded four at a time.
// A batch is one array, so every clip in it is padded to the longest.
// The lengths are made up; the counts of positions are exact.

export const WINDOW = 1500;
export const MARGIN = 50;
export const MIN_CUT = 100;
export const SIZE = 4;

/** Seconds of sound, in the order the clips arrive. */
export const CLIPS = [2.1, 14.8, 3.4, 27.9, 5.2, 1.6, 22.4, 4, 29.3, 2.8, 8.9, 3.1];

/** 50 positions a second, counted from tenths so that no rounding error adds one. */
export const sound = (seconds: number): number => Math.min(WINDOW, Math.round(seconds * 10) * 5);

export function kept(seconds: number): number {
  const n = sound(seconds) + 2 * MARGIN;
  return WINDOW - n >= MIN_CUT ? n : WINDOW;
}

export const longest = (batch: number[]): number => Math.max(...batch.map((c) => kept(CLIPS[c])));

/** Positions the encoder runs. Each batch: its clips times its longest one. */
export const computed = (batches: number[][]): number => batches.reduce((sum, b) => sum + b.length * longest(b), 0);

export const arrival = (): number[][] => chunk(CLIPS.map((_, i) => i));
export const sorted = (): number[][] => chunk(CLIPS.map((_, i) => i).sort((a, b) => kept(CLIPS[a]) - kept(CLIPS[b]) || a - b));

function chunk(order: number[]): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < order.length; i += SIZE) out.push(order.slice(i, i + SIZE));
  return out;
}

export function swap(batches: number[][], a: number, b: number): number[][] {
  return batches.map((row) => row.map((c) => (c === a ? b : c === b ? a : c)));
}
