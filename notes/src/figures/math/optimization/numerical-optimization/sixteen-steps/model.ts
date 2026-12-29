// What n steps leave of the error at curvature h: the product of 1 - step * h.
// Chebyshev's choice puts the curvatures that a step removes entirely
// close together near both ends of the range.

export const LOW = 1, HIGH = 100, N = 16;

/** The curvatures that the chosen steps remove; the steps are one over these. */
export const removed = (n = N): number[] => Array.from({ length: n }, (_, k) => (HIGH + LOW) / 2 + ((HIGH - LOW) / 2) * Math.cos((Math.PI * (2 * k + 1)) / (2 * n)));

/** The one step that is best repeated. */
export const SAME = 2 / (LOW + HIGH);

export const left = (steps: number[], h: number): number => Math.abs(steps.reduce((x, a) => x * (1 - a * h), 1));

export const chosen = (n = N): number[] => removed(n).map((h) => 1 / h);
export const same = (n = N): number[] => Array(n).fill(SAME);

export function worst(steps: number[], points = 20001): number {
  let most = 0;
  for (let i = 0; i < points; i++) most = Math.max(most, left(steps, LOW * (HIGH / LOW) ** (i / (points - 1))));
  return most;
}
