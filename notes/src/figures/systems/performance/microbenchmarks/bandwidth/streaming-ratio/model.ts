import ratio from "./ratio.json" with { type: "json" };

export const KIB: number[] = ratio.kib;
/** Streaming copy over plain copy, by cores. */
export const RATIO: Record<1 | 4, number[]> = { 1: ratio["1"], 4: ratio["4"] };

const GIB4 = 4 * 1024 * 1024;
export const X0 = 16;
export const Y0 = 0.045;
export const Y1 = 2.4;
/** Percent across and up, both logarithmic. */
export const x = (kib: number): number => (100 * Math.log2(kib / X0)) / Math.log2(GIB4 / X0);
export const y = (r: number): number => (100 * Math.log2(r / Y0)) / Math.log2(Y1 / Y0);
