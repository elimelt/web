// Two recorded passes of one benchmark: how much less time each configuration
// took in the second. Medians come from two_passes.py.
import data from "../../../../../../content/hardware/computer-architecture/experiments-and-benchmarking-experiments/two_passes.json" with { type: "json" };

export const ROWS = data.rows;
export const SAMPLES = data.samples;

/** Percent less time in the second pass. */
export const gain = (r: { first: number; second: number }): number => 100 * (1 - r.second / r.first);
export const GAINS = ROWS.map(gain).sort((a, b) => a - b);

export const FROM = -5;
export const TO = 17;
/** Dots in each bin of one percent, from FROM up. */
export const BINS = Array.from({ length: TO - FROM }, (_, i) => GAINS.filter((g) => Math.floor(g) === FROM + i).length);
