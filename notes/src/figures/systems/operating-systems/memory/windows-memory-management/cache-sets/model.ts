// Which sets of a level 2 cache one pass over 64 MiB touches, for a stride
// in 4-byte elements. The cache is the measured machine's: 64-byte lines,
// 2,048 sets of 16 places. A set's number is 11 bits of the physical
// address. The low six give a line's place within its 4 KiB page, the other
// five come from the frame the page was put in.

export const LINES_PER_PAGE = 64;
export const COLOURS = 32;
export const SETS = LINES_PER_PAGE * COLOURS;
export const WAYS = 16;
export const SIZE = 2 ** 24;
const LINE = 16; // elements
export const MAX_STRIDE = SIZE / 2 - 1;

export type Pages = "2m" | "4k";

/** Frames as a busy machine hands them out: a colour drawn at random for every 4 KiB page, the same each time. */
const colours: number[] = [];
for (let page = 0, x = 1; page < SIZE / 1024; page++) {
  x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
  colours.push(x >>> 27);
}

export interface Pass {
  /** Distinct lines the pass touches in each set. */
  sets: Uint32Array;
  lines: number;
  reached: number;
  /** Lines that share their set with more than WAYS - 1 others. */
  crowded: number;
  fullest: number;
}

export function pass(stride: number, pages: Pages): Pass {
  const sets = new Uint32Array(SETS);
  let lines = 0;
  let before = -1;
  for (let k = 0; k < SIZE; k += stride) {
    const line = Math.floor(k / LINE);
    if (line === before) continue;
    before = line;
    lines++;
    const within = line % LINES_PER_PAGE;
    const page = (line - within) / LINES_PER_PAGE;
    // Inside a 2 MiB page, neighbouring 4 KiB stretches lie side by side.
    sets[(pages === "2m" ? page % COLOURS : colours[page]) * LINES_PER_PAGE + within]++;
  }
  const used = sets.filter((n) => n > 0);
  return {
    sets,
    lines,
    reached: used.length,
    crowded: sets.reduce((sum, n) => sum + (n > WAYS ? n : 0), 0),
    fullest: Math.max(...used),
  };
}

export function clamp(text: string): number {
  const n = Math.round(Number(text));
  return Number.isFinite(n) ? Math.min(MAX_STRIDE, Math.max(1, n)) : 1;
}
