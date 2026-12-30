// The packets the figures draw.
import { flow, packets } from "./model.ts";

export const ABC = packets(flow("A", [1000, 1000, 1000]), flow("B", [700, 700, 700]), flow("C", [200, 200, 200, 200]));

/** The same, and a fourth flow that arrives later. */
export const D_AT = 3100;
export const ABCD = packets(flow("A", [1000, 1000, 1000]), flow("B", [700, 700, 700]), flow("C", [200, 200, 200, 200]), flow("D", [500, 500, 500, 500], D_AT));

/** The same, and one small packet. */
export const SMALL_AT = 1200;
export const SMALL = packets(flow("A", [1000, 1000, 1000]), flow("B", [700, 700, 700]), flow("C", [200, 200, 200, 200]), flow("D", [100], SMALL_AT));

/** One flow with half the link by weight and ten that share the rest. */
export const TEN = [..."bcdefghijk"];
export const HALF = packets(flow("A", Array(11).fill(1000)), ...TEN.map((f) => flow(f, [1000])));
export const HALF_WEIGHTS = { A: 10 };
