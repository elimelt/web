// Which thread of a block takes which element of `add_kernel`, and with how
// many loads: the rule that Triton 3.9.0 follows for this kernel and 32-bit
// floats. model.test.ts checks it against every recorded compilation.

export interface Launch {
  size: number;
  warps: number;
  /** Whether n is a multiple of 16, as the launcher checks. */
  even: boolean;
}

export const SIZES = [128, 256, 512, 1024, 2048, 4096];
export const WARPS = [1, 2, 4];
export const LANES = 32;
export const N = { even: 100_000_000, odd: 100_000_001 };

/** Neighbouring elements that stay with one thread: up to 16 bytes. */
export const together = (l: Launch): number => Math.min(4, l.size / (LANES * l.warps));

/** The thread's elements, as runs of [first, last]. */
export function runs(l: Launch, thread: number): [number, number][] {
  const k = together(l);
  const out: [number, number][] = [];
  for (let e = thread * k; e < l.size; e += LANES * l.warps * k) out.push([e, e + k - 1]);
  return out;
}

export const threadOf = (l: Launch, element: number): number => Math.floor(element / together(l)) % (LANES * l.warps);

/** The loads the thread makes from one input, as runs of elements. */
export const loads = (l: Launch, thread: number): [number, number][] =>
  l.even ? runs(l, thread) : runs(l, thread).flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i): [number, number] => [a + i, a + i]));
