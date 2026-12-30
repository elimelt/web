// Every pair (i, j) with i < j of N items, and the call that separates it.
// The first cut's position, as a share of the call, is used in every call.

export const N = 64;

export interface Block {
  /** First item of the call, items left of its cut, items in the call. */
  lo: number;
  left: number;
  size: number;
  depth: number;
}

export function blocks(cut: number, n = N): Block[] {
  const out: Block[] = [];
  const call = (lo: number, size: number, depth: number) => {
    if (size < 2) return;
    const left = Math.min(Math.max(1, Math.round((size * cut) / n)), size - 1);
    out.push({ lo, left, size, depth });
    call(lo, left, depth + 1);
    call(lo + left, size - left, depth + 1);
  };
  call(0, n, 0);
  return out;
}

const sum = (b: Block[], f: (b: Block) => number): number => b.reduce((t, x) => t + f(x), 0);

export const pairs = (b: Block[]): number => sum(b, (x) => x.left * (x.size - x.left));
/** A merge looks at each item of its call once. */
export const items = (b: Block[]): number => sum(b, (x) => x.size);
