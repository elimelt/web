// How many ratings by other people lie between two by the same person, over all
// six million ratings of goodbooks-10k, and what cutting sessions at a limit
// makes of the file. Recorded by idle_sessions.py.

import data from "./gaps.json" with { type: "json" };

/** Limits a cut can stand at. A session ends when a gap is larger than the limit. */
export const LIMITS: number[] = data.edges;
/** BINS[i] counts the gaps above LIMITS[i - 1] and up to LIMITS[i]; BINS[0] those of no rating. */
export const BINS: number[] = data.bins;
/** Sessions of two books or more, and the pairs in them, at each limit. */
export const SESSIONS: number[] = data.sessions;
export const PAIRS: number[] = data.pairs;
export const NEVER = LIMITS.length - 1;
