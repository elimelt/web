// Recorded runs of meet.py: when each part of one prompt's K,V arrived, and from which side.

import data from "./data.json" with { type: "json" };

/** `count` pieces from `piece` on, worked on between `from` and `to` seconds. */
export interface Bar { piece: number; count: number; from: number; to: number; who: "computed" | "loaded" }

export const RATIOS = data.runs.map((r) => r.ratio);
export const TOKENS = data.tokens;
export const PIECE = data.piece;
export const PIECES = data.tokens / data.piece;
/** The prompt read in one go, as a server would without the store. */
export const WHOLE = data.whole;
/** The same prompt in the chunks that let computing stop where loading has got to. */
export const CHUNKS = data.chunks;
const log = (ratio: number): number[][] => data.runs.find((r) => r.ratio === ratio)!.log;
export const loadAlone = (ratio: number): number => CHUNKS / ratio;
export const both = (ratio: number): number => log(ratio).at(-1)![0];
/** Two sources that work on different pieces: their rates add. */
export const ratesAdd = (ratio: number): number => CHUNKS / (1 + ratio);

/** Each side works on one part after another, so a bar starts where that side's last one ended. */
export function bars(ratio: number): Bar[] {
  const at = { computed: 0, loaded: 0 };
  return log(ratio).map(([to, piece, count, w]) => {
    const who = w ? "loaded" : "computed";
    const from = at[who];
    at[who] = to;
    return { piece, count, from, to, who };
  });
}
