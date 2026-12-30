import recorded from '../../../../../../../content/systems/operating-systems/storage-and-file-systems/io-experiments/wait.json' with { type: 'json' };

/** Medians of five runs of io-experiments/wait.c, in microseconds. */
export interface Row { how: string; wait: number; answer: number[]; each: number[]; other: number[] }
export const ROWS = recorded as Row[];

export const slept = ROWS.filter((r) => r.how === 'sleep' && r.wait >= 4);
export const disk = ROWS.find((r) => r.how === 'disk')!;
export const at = (wait: number): Row => slept.find((r) => r.wait === wait)!;

/** The part of the time, from asking to having the answer, that went to the other program. */
export const share = (r: Row): number => Math.min(1, r.other[0] / r.each[0]);

const X = [1.5, 20000];
export const px = (us: number): number => (100 * Math.log(us / X[0])) / Math.log(X[1] / X[0]);
export const py = (part: number): number => 96 - 92 * part;
