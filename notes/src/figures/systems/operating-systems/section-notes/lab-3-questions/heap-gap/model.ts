// The heap of the figure: five blocks in use, two freed holes, and a request
// that fits in neither. The reader frees at most one block before the call.

import { Heap, UNIT } from "./umalloc.ts";

/** Bytes asked for, in call order, and whether the block is freed again. */
const CALLS: Array<[number, boolean]> = [
  [20000, false],
  [4000, false],
  [12000, true],
  [2000, false],
  [12000, true],
  [8000, false],
  [5000, false],
];
export const REQUEST = 24000;

export interface Piece {
  kind: "used" | "free" | "new";
  /** Bytes, with the 16-byte header. */
  bytes: number;
  /** The size the program asked for; 0 for a free piece. */
  asked: number;
}

export interface Outcome {
  /** The heap in address order, up to the old break. */
  pieces: Piece[];
  /** Free bytes in all, and in the largest piece, when malloc is called. */
  free: number;
  largest: number;
  /** Bytes asked of the kernel; 0 when a free piece was large enough. */
  sbrk: number;
}

/** Sizes of the blocks in use, in address order. */
export const USED: number[] = CALLS.filter(([, freed]) => !freed).map(([n]) => n).reverse();

export function outcome(freed: number | null): Outcome {
  const heap = new Heap();
  const asked = new Map<number, number>();
  const got = CALLS.map(([n]) => {
    const at = heap.malloc(n).addr!;
    asked.set(at - 1, n);
    return at;
  });
  CALLS.forEach(([n, gone], i) => {
    if (gone || n === freed) heap.free(got[i]);
  });
  const old = heap.brk;
  const holes = heap.freeList().map(([, units]) => units * UNIT);
  const before = heap.blocks();
  const call = heap.malloc(REQUEST);
  const sbrk = call.sbrk.reduce((a, b) => a + b, 0);
  // When the heap grew, the new block lies past the old break: draw the old part as it was.
  const blocks = sbrk ? before : heap.blocks();
  const pieces = blocks
    .filter((b) => b.addr * UNIT < old)
    .map((b): Piece => ({
      kind: b.free ? "free" : b.addr === call.addr! - 1 ? "new" : "used",
      bytes: b.units * UNIT,
      asked: b.free ? 0 : b.addr === call.addr! - 1 ? REQUEST : asked.get(b.addr)!,
    }));
  return { pieces, free: holes.reduce((a, b) => a + b, 0), largest: Math.max(...holes), sbrk };
}
