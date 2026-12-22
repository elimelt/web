// The recorded key list: the 20,000 most viewed English Wikipedia pages in
// the hour ending 13:00 UTC on 2026-03-04, in rank order, as the high 32 bits
// of each key's MurmurHash64A (see sketch-experiments/hll_sets_keys.py).

import keys from "../../../../../../content/algorithms/probabilistic/sketch-experiments/hll_sets_keys.json";
import { decode } from "./model";

export const KEYS = keys as { source: string; pages: number; n: number; views: number[]; hi32: string };
export const HASHES: Uint32Array = decode(KEYS.hi32);
