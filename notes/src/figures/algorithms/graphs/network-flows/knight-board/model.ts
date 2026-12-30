// Knights on a 5 x 5 board with five cells missing, and the pairs of cells
// that prove how many fit. Cells are numbered row by row from the top left.

export const SIZE = 5;
export const HOLES = [2, 6, 8, 11, 13];
export const CELLS = Array.from({ length: SIZE * SIZE }, (_, i) => i).filter((i) => !HOLES.includes(i));

export const row = (i: number): number => Math.floor(i / SIZE);
export const col = (i: number): number => i % SIZE;
export const dark = (i: number): boolean => (row(i) + col(i)) % 2 === 1;

export const attacks = (p: number, q: number): boolean => Math.abs((row(p) - row(q)) * (col(p) - col(q))) === 2;
export const attackers = (knights: number[], cell: number): number[] => knights.filter((k) => attacks(k, cell));
/** Empty cells where a knight can still go. */
export const free = (knights: number[]): number[] => CELLS.filter((c) => !knights.includes(c) && !attackers(knights, c).length);

/** Eight pairs of cells that attack each other, no cell in two of them. */
export const PAIRS: [number, number][] = [[0, 7], [3, 12], [5, 16], [9, 18], [10, 21], [14, 23], [15, 22], [17, 24]];
export const ALONE: number[] = CELLS.filter((c) => !PAIRS.flat().includes(c));

/** The only way to place twelve. */
export const BEST = [0, 1, 3, 4, 5, 9, 15, 19, 20, 21, 23, 24];
