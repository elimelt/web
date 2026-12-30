// A board with one square missing, and L-shaped pieces of three squares.
// A piece is a 2 by 2 block that leaves out one of its four squares.

export type Cell = readonly [row: number, col: number];

export interface Piece {
  /** Top left square of the block. */
  row: number;
  col: number;
  /** The square left out: 0 top left, 1 top right, 2 bottom left, 3 bottom right. */
  out: number;
}

export const SIZE = 8;

const same = (a: Cell, b: Cell): boolean => a[0] === b[0] && a[1] === b[1];

export const cells = (p: Piece): Cell[] => [0, 1, 2, 3].filter((i) => i !== p.out).map((i) => [p.row + (i >> 1), p.col + (i % 2)]);

/** Which quarter of the board a square is in, numbered as in Piece.out. */
export const quarterOf = ([r, c]: Cell, size = SIZE): number => (r >= size / 2 ? 2 : 0) + (c >= size / 2 ? 1 : 0);

export interface Verdict {
  /** Squares gone from each quarter: the missing one, and those the piece covers. */
  gone: number[];
  overlaps: boolean;
  /** Every quarter is a board with one square missing. */
  works: boolean;
}

export function judge(hole: Cell, piece: Piece, size = SIZE): Verdict {
  const gone = [0, 0, 0, 0];
  const covered = cells(piece);
  for (const c of [hole, ...covered]) gone[quarterOf(c, size)]++;
  const overlaps = covered.some((c) => same(c, hole));
  return { gone, overlaps, works: !overlaps && gone.every((n) => n === 1) };
}

/** The piece across the centre, turned away from the quarter that has the hole. */
export const across = (hole: Cell, size = SIZE): Piece => ({ row: size / 2 - 1, col: size / 2 - 1, out: quarterOf(hole, size) });

/** The proof, run: one piece across the centre, then the same in each quarter. */
export function tile(hole: Cell, size = SIZE, row = 0, col = 0, depth = 0): { piece: Piece; depth: number }[] {
  if (size === 1) return [];
  const h = size / 2;
  const local: Cell = [hole[0] - row, hole[1] - col];
  const first = across(local, size);
  const piece = { row: first.row + row, col: first.col + col, out: first.out };
  const rest = [0, 1, 2, 3].flatMap((q) => {
    // The square this quarter has lost: the hole itself, or the one under the piece.
    const lost: Cell = q === first.out ? hole : [piece.row + (q >> 1), piece.col + (q % 2)];
    return tile(lost, h, row + (q >> 1) * h, col + (q % 2) * h, depth + 1);
  });
  return [{ piece, depth }, ...rest];
}

/** Clockwise. */
export const turn = (p: Piece): Piece => ({ ...p, out: [1, 3, 0, 2][p.out] });

const clamp = (x: number, top: number): number => Math.max(0, Math.min(top, x));
export const placePiece = (p: Piece, row: number, col: number): Piece => ({ ...p, row: clamp(row, SIZE - 2), col: clamp(col, SIZE - 2) });
export const placeHole = (row: number, col: number): Cell => [clamp(row, SIZE - 1), clamp(col, SIZE - 1)];
