// A tile of 32 rows in shared memory, and the banks that one of its columns
// lies in. 32 banks; successive 4-byte words are in successive banks; a bank
// delivers one word at a time, so a read takes as many passes as the most
// different words any bank has to give (CUDA Programming Guide, "Shared memory access
// patterns").

export const BANKS = 32;
export const ROWS = 32;
export const WIDTHS = [32, 33, 34, 35, 36, 37, 38, 39, 40];

/** Word addresses of the tile's first column. */
export const column = (width: number): number[] => Array.from({ length: ROWS }, (_, row) => row * width);

/** Word addresses that belong to no element: the padding at the end of each row. */
export const padding = (width: number): number[] => column(width).flatMap((start) => Array.from({ length: width - 32 }, (_, i) => start + 32 + i));

export function passes(words: number[]): number {
  const load = new Array<number>(BANKS).fill(0);
  for (const w of new Set(words)) load[w % BANKS]++;
  return Math.max(...load);
}
