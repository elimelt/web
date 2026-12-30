// Compaction of a stretch of memory, as Linux does it when told to compact
// everything: the lowest 2 MB blocks are emptied into the free pages of the highest
// ones, until the two meet. mm/compaction.c, without its sampling of free pages.

export const BLOCK = 512;

/** Pages of one 2 MB block that are free, movable, and stuck where they are. */
export type Pages = [free: number, movable: number, stuck: number];

export interface Outcome {
  after: Pages[];
  /** Pages copied. */
  moved: number;
  /** Blocks that are now one free piece of 2 MB. */
  huge: number;
  /** Blocks from here on were filled, those before were emptied. */
  meet: number;
}

export function compact(before: Pages[]): Outcome {
  const after = before.map((b): Pages => [...b]);
  let low = 0;
  let high = after.length - 1;
  let moved = 0;
  while (low < high) {
    const from = after[low];
    const to = after[high];
    if (!from[1]) low++;
    // A block that is all free is what we want, so nothing is copied into it.
    else if (!to[0] || to[0] === BLOCK) high--;
    else {
      const n = Math.min(from[1], to[0]);
      from[1] -= n;
      from[0] += n;
      to[0] -= n;
      to[1] += n;
      moved += n;
    }
  }
  return { after, moved, huge: after.filter((b) => b[0] === BLOCK).length, meet: low };
}

/** Pages in use in 24 neighbouring blocks of the first recorded run, before compaction. */
export const USED = [218, 262, 241, 253, 267, 248, 266, 267, 252, 248, 251, 254, 269, 258, 248, 252, 238, 258, 249, 268, 244, 263, 263, 277];
export const FIRST_BLOCK = 414;

/** The same blocks with one page made immovable in each block of pins. */
export const board = (pins: number[]): Pages[] => USED.map((n, i) => (pins.includes(i) ? [BLOCK - n, n - 1, 1] : [BLOCK - n, n, 0]));
