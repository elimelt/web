// The largest learning rate that still works, against how late every gradient
// is: the exact limit for a quadratic, and training runs of a small network.

/**
 * w moves by -rate * h * (the w of `late` updates ago). It settles only while
 * rate * h stays below this (Giladi et al. 2019, eq. 6).
 */
export const limit = (late: number): number => 2 * Math.sin(Math.PI / (2 * (2 * late + 1)));

/** The same as a share of the limit for gradients that are on time. */
export const share = (late: number): number => limit(late) / limit(0);

/** From stale-limit.json: the largest rate at which all five seeds learned, by updates late. */
export const RUNS: [number, number][] = [[0, 0.42045], [1, 0.21022], [2, 0.17678], [3, 0.10511], [5, 0.07433], [7, 0.05256], [11, 0.03125], [15, 0.0221]];

/**
 * How far a gradient without a bound may move the weights, against one of n
 * that are averaged into a step: the first is n - 1 updates late, the second
 * counts for 1/n.
 */
export const againstStep = (n: number): number => n * share(n - 1);

export const runShare = (rate: number): number => rate / RUNS[0][1];
