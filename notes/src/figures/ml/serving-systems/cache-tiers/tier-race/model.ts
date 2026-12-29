// Recorded runs of meet.py: when each piece of one prompt's K,V arrived, and from which side.

import data from "./data.json" with { type: "json" };

export interface Bar { piece: number; from: number; to: number; who: "computed" | "loaded" }

export const RATIOS = data.runs.map((r) => r.ratio);
export const PIECES = data.pieces;
export const COMPUTE_ALONE = data.compute_alone;
const log = (ratio: number): number[][] => data.runs.find((r) => r.ratio === ratio)!.log;
export const loadAlone = (ratio: number): number => COMPUTE_ALONE / ratio;
export const both = (ratio: number): number => log(ratio).at(-1)![0];
/** Two sources that work on different pieces: their rates add. */
export const ratesAdd = (ratio: number): number => COMPUTE_ALONE / (1 + ratio);

/** Each side works on one piece after another, so a bar starts where that side's last one ended. */
export function bars(ratio: number): Bar[] {
  const at = { computed: 0, loaded: 0 };
  return log(ratio).map(([to, piece, w]) => {
    const who = w ? "loaded" : "computed";
    const from = at[who];
    at[who] = to;
    return { piece, from, to, who };
  });
}
