// Padding pruning for Whisper's 1500-position encoder window, and the encoder
// cost measured on a CPU at Whisper's shapes. No DOM access, so the tests and
// render.ts run it in Node.
//
// A clip of d seconds fills ceil(50 d) of the 1500 positions (20 ms each);
// the rest encode padding, which always follows the content. A pruning
// strategy cuts one contiguous region out of that padding, keeping a margin
// right after the content and a margin at the end of the window.

import data from "../../../../../../content/ml/serving-systems/padded-encoder-decoder-experiments/cost_model.json";

export const N_CTX = 1500;
export const TOKENS_PER_SECOND = 50;
/** Prune only when the cut removes at least this many positions. */
export const MIN_CUT = 100;

export type Strategy = "none" | "fixed" | "percent";
export type ModelName = "tiny" | "base" | "small";
export const MODELS: ModelName[] = ["tiny", "base", "small"];

export interface Plan {
  /** Positions that hold the clip. */
  content: number;
  /** Padding kept right after the content. */
  keepAfter: number;
  /** Padding kept at the end of the window. */
  keepEnd: number;
  /** Positions removed. */
  cut: number;
  /** Positions the encoder blocks process. */
  kept: number;
  /** False when the cut would be shorter than MIN_CUT and nothing is pruned. */
  applied: boolean;
}

export function contentTokens(seconds: number): number {
  // Round away float noise (2.3 * 50 = 114.99999...) before taking the ceiling.
  const exact = Math.round(seconds * TOKENS_PER_SECOND * 1e6) / 1e6;
  return Math.min(N_CTX, Math.max(0, Math.ceil(exact)));
}

/**
 * The region to cut for a clip of `seconds` seconds. `param` is the margin k
 * in positions for "fixed" (k after the content and k at the end), and the
 * kept fraction p of the padding for "percent" (split evenly, the extra
 * position going after the content).
 */
export function plan(seconds: number, strategy: Strategy, param: number, minCut = MIN_CUT): Plan {
  const content = contentTokens(seconds);
  const pad = N_CTX - content;
  let keepAfter = pad;
  let keepEnd = 0;
  if (strategy === "fixed") {
    const k = Math.max(0, Math.round(param));
    keepAfter = Math.min(k, pad);
    keepEnd = Math.min(k, pad - keepAfter);
  } else if (strategy === "percent") {
    // Half rounds up; the epsilon absorbs float error in p * pad (0.05 * 1250).
    const keep = Math.min(pad, Math.floor(Math.max(0, param) * pad + 0.5 + 1e-9));
    keepAfter = Math.ceil(keep / 2);
    keepEnd = keep - keepAfter;
  }
  const cut = pad - keepAfter - keepEnd;
  if (strategy === "none" || cut < minCut) {
    return { content, keepAfter: pad, keepEnd: 0, cut: 0, kept: N_CTX, applied: false };
  }
  return { content, keepAfter, keepEnd, cut, kept: content + keepAfter + keepEnd, applied: true };
}

export interface Measured {
  /** Sequence lengths timed. */
  T: number[];
  /** Encoder blocks (all layers and the final norm), ms: median, min, max over runs. */
  median: number[];
  min: number[];
  max: number[];
  /** Convolutional stem on the full 3000-frame spectrogram, ms (median). */
  stem: number;
  d: number;
  layers: number;
  heads: number;
  runs: number;
}

export const COST: Record<ModelName, Measured> = data.models as Record<ModelName, Measured>;

/**
 * Time of the encoder blocks at T positions: linear interpolation between the
 * measured medians (through the origin below the first point).
 */
export function blocksMs(model: ModelName, T: number): number {
  const m = COST[model];
  const xs = m.T;
  const ys = m.median;
  if (T <= xs[0]) return (ys[0] * T) / xs[0];
  for (let i = 1; i < xs.length; i++) {
    if (T <= xs[i]) {
      const f = (T - xs[i - 1]) / (xs[i] - xs[i - 1]);
      return ys[i - 1] + f * (ys[i] - ys[i - 1]);
    }
  }
  return ys[ys.length - 1];
}

/** The whole encoder: the stem always runs on the full window, then the blocks on what is kept. */
export function encoderMs(model: ModelName, kept: number): number {
  return COST[model].stem + blocksMs(model, kept);
}

export function speedup(model: ModelName, kept: number): number {
  return encoderMs(model, N_CTX) / encoderMs(model, kept);
}

/** Multiply-accumulates of the encoder blocks per layer: 12 T d^2 + 2 T^2 d. */
export function blockMacs(d: number, T: number): { linear: number; quadratic: number } {
  return { linear: 12 * T * d * d, quadratic: 2 * T * T * d };
}
