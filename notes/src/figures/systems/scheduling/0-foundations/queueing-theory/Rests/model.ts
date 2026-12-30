// Five jobs that together keep the server busy for 10 of 20 seconds. What is
// left of the job in service falls from the job's size to zero, a triangle.

export const WORK = 10;
export const SPAN = 20;
export const GAP = (SPAN - WORK) / 5;
export const MIN = 0.1;

export const area = (s: number): number => (s * s) / 2;
/** Average over all 20 seconds of what is left of the job in service. */
export const rest = (sizes: readonly number[]): number => sizes.reduce((a, s) => a + area(s), 0) / SPAN;
export const wait = (sizes: readonly number[]): number => rest(sizes) / (1 - WORK / SPAN);

/** Gives job i the size s and shares the rest of the work among the others as before. */
export function resize(sizes: readonly number[], i: number, s: number): number[] {
  const most = WORK - MIN * (sizes.length - 1);
  const size = Math.min(most, Math.max(MIN, s));
  const others = WORK - sizes[i];
  // Above the floor every other job keeps its proportion.
  const spare = others - MIN * (sizes.length - 1);
  const room = WORK - size - MIN * (sizes.length - 1);
  return sizes.map((v, k) => (k === i ? size : MIN + (spare > 1e-9 ? ((v - MIN) / spare) * room : room / (sizes.length - 1))));
}

export const STATES: Record<string, number[]> = { mixed: [1.6, 0.4, 6, 1.2, 0.8], equal: [2, 2, 2, 2, 2] };
