// Packing pruned Whisper windows into encoder batches. No DOM access, so the
// build, the browser and the tests run the same code.
//
// Each clip is pruned with the fixed-margin strategy: it keeps its content,
// k = 50 positions after it and the last k positions of the window, unless
// the cut would remove fewer than 100 positions. A batch pads every member to
// its longest kept length, so the encoder blocks of a batch of b clips run on
// b sequences of that length. Times come from the encoder measured at
// Whisper base's shape on a CPU (padded-encoder-decoder-experiments), and a
// batch is costed as b single-sequence runs: on that machine the work grows
// linearly with the number of sequences.

import data from "../../../../../../content/ml/serving-systems/padded-encoder-decoder-experiments/cost_model.json";
import { mulberry32 } from "../../shared/random";

export const N_CTX = 1500;
export const MARGIN = 50;
export const MIN_CUT = 100;
export const BATCH = 4;
export const BATCHES = 3;
export const CLIPS = BATCH * BATCHES;
export const MODEL = "base";

interface Measured {
  T: number[];
  median: number[];
  stem: number;
}
const COST = (data.models as Record<string, Measured>)[MODEL];

/** Positions a clip of `seconds` occupies: ceil(50 s), capped at the window. */
export function contentTokens(seconds: number): number {
  const exact = Math.round(seconds * 50 * 1e6) / 1e6;
  return Math.min(N_CTX, Math.max(0, Math.ceil(exact)));
}

/** Positions the encoder blocks process for one clip after fixed-margin pruning. */
export function keptTokens(seconds: number): number {
  const c = contentTokens(seconds);
  const cut = N_CTX - c - 2 * MARGIN;
  return cut >= MIN_CUT ? c + 2 * MARGIN : N_CTX;
}

/** Encoder blocks at T positions, ms: linear interpolation of the measured medians, through the origin. */
export function blocksMs(T: number): number {
  const xs = [0, ...COST.T];
  const ys = [0, ...COST.median];
  if (T >= xs[xs.length - 1]) return ys[ys.length - 1];
  let i = 1;
  while (T > xs[i]) i++;
  return ys[i - 1] + ((T - xs[i - 1]) / (xs[i] - xs[i - 1])) * (ys[i] - ys[i - 1]);
}

/** One sequence through the whole encoder: the stem on the full window, then the blocks on T positions. */
export const encoderMs = (T: number): number => COST.stem + blocksMs(T);

export interface BatchCost {
  /** Length every member is padded to: the longest kept length. */
  length: number;
  ms: number;
  /** Positions of padding added by batching, summed over members. */
  padding: number;
}

export function batchCost(durations: number[]): BatchCost {
  if (!durations.length) return { length: 0, ms: 0, padding: 0 };
  const kept = durations.map(keptTokens);
  const length = Math.max(...kept);
  return { length, ms: durations.length * encoderMs(length), padding: kept.reduce((s, k) => s + length - k, 0) };
}

/** Every clip in its own unpruned 1500-position window. */
export const unprunedMs = (durations: number[]): number => durations.length * encoderMs(N_CTX);

/** Sort by kept length and fill batches of `size` in order. Returns indices into durations. */
export function sortedPacking(durations: number[], size = BATCH): number[][] {
  const order = durations.map((d, i) => i).sort((a, b) => keptTokens(durations[a]) - keptTokens(durations[b]) || a - b);
  const out: number[][] = [];
  for (let i = 0; i < order.length; i += size) out.push(order.slice(i, i + size));
  return out;
}

export const packingMs = (durations: number[], batches: number[][]): number =>
  batches.reduce((s, b) => s + batchCost(b.map((i) => durations[i])).ms, 0);

export const packingPadding = (durations: number[], batches: number[][]): number =>
  batches.reduce((s, b) => s + batchCost(b.map((i) => durations[i])).padding, 0);

/**
 * A simulated queue: durations drawn log-uniformly between 1 and 29 seconds,
 * to 0.1 s, from a seeded generator. Not recorded audio.
 */
export function queue(seed: number, n = CLIPS): number[] {
  const r = mulberry32(seed);
  return Array.from({ length: n }, () => Math.round(Math.exp(Math.log(1) + r() * (Math.log(29) - Math.log(1))) * 10) / 10);
}

export const FIRST_SEED = 7;
