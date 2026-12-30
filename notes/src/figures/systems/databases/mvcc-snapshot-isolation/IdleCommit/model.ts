// Means of three recorded runs of bloat.py each: [seconds, MB, pages per lookup].

import data from "./data.json" with { type: "json" };

export type Point = [number, number, number];
export const held = data.held as Point[];
export const none = data.none as Point[];
/** The idle transaction ends here. */
export const COMMIT = 150;
/** The last sample taken before it did. */
export const before = held.filter(([t]) => t < COMMIT);
