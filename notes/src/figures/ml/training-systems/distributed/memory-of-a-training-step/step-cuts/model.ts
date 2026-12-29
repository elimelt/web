// Sixteen layers cut into runs. Every run before the last cut keeps only its
// input and is rebuilt whole in the backward pass; the layers after the last
// cut keep what they saved. Sizes are recorded ones, from segments.py.

import data from "../../../../../../../content/ml/training-systems/distributed/memory-of-a-training-step/placements.json" with { type: "json" };

export const DATA = data;
export const LAYERS = 16;
/** Bytes one layer saves, and bytes of one saved input. */
export const LAYER = data.alpha;
export const INPUT = data.beta;
export const MiB = 2 ** 20;
/** A cut c stands after layer c. */
export const EVEN = [4, 8, 12, 16];

export interface Run {
  from: number;
  layers: number;
  /** Saved inputs still held when this run is at its fullest. */
  inputs: number;
  rebuilt: boolean;
  bytes: number;
}

export function runs(cuts: number[]): Run[] {
  const edges = [0, ...cuts];
  const out: Run[] = cuts.map((c, j) => {
    const layers = c - edges[j];
    return { from: edges[j] + 1, layers, inputs: j + 1, rebuilt: true, bytes: (j + 1) * INPUT + layers * LAYER };
  });
  const last = cuts.at(-1) ?? 0;
  const rest = LAYERS - last;
  if (rest) out.push({ from: last + 1, layers: rest, inputs: cuts.length, rebuilt: false, bytes: cuts.length * INPUT + rest * LAYER });
  return out;
}

export const fullest = (cuts: number[]): Run => runs(cuts).reduce((a, r) => (r.bytes > a.bytes ? r : a));

/** Every way to place n cuts. */
export function* placements(n: number, from = 1): Generator<number[]> {
  if (!n) yield [];
  else for (let c = from; c <= LAYERS - n + 1; c++) for (const rest of placements(n - 1, c + 1)) yield [c, ...rest];
}

export function lowest(n: number): number[] {
  let best: number[] = [];
  for (const p of placements(n)) if (!best.length || fullest(p).bytes < fullest(best).bytes) best = p;
  return best;
}

/** Moves cut i as far towards `to` as its neighbours let it. */
export function move(cuts: number[], i: number, to: number): number[] {
  const low = (cuts[i - 1] ?? 0) + 1;
  const high = (cuts[i + 1] ?? LAYERS + 1) - 1;
  return cuts.map((c, k) => (k === i ? Math.max(low, Math.min(high, to)) : c));
}
