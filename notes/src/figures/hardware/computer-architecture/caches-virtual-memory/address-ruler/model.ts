// Which cache set an address names, and whether two addresses can evict each
// other. L1: 64-byte blocks, 64 sets, 12 ways. L2: 2,048 sets, 16 ways.

export const FIRST = 0x403b628;
/** Bits drawn. Those above are 0 in both addresses. */
export const BITS = 28;
export const L1 = { ways: 12, from: 6, to: 11 };
export const L2 = { ways: 16, from: 6, to: 16 };
/** Bits of an address that translation leaves alone. */
export const OFFSET = { "4k": 12, "2m": 21 };
export type Page = keyof typeof OFFSET;

/** The number in bits from..to of an address. */
export const field = (address: number, from: number, to: number): number => Math.floor(address / 2 ** from) % 2 ** (to - from + 1);

export const bit = (address: number, i: number): number => field(address, i, i);
export const flip = (address: number, i: number): number => address + (bit(address, i) ? -1 : 1) * 2 ** i;
export const hex = (address: number): string => `0x${address.toString(16).padStart(7, "0")}`;
export const inRange = (address: number): boolean => Number.isInteger(address) && address >= 0 && address < 2 ** BITS;

export interface Verdict {
  sameBlock: boolean;
  /** The L1 sets. */
  l1: [number, number];
  /** The L2 sets, or null where the program can't know them. */
  l2: [number, number] | null;
  /** "same", "different", or "open": it depends on the frames. */
  l2Verdict: "same" | "different" | "open";
}

export function compare(a: number, b: number, page: Page): Verdict {
  const seen = Math.min(L2.to, OFFSET[page] - 1);
  const samePage = field(a, OFFSET[page], 47) === field(b, OFFSET[page], 47);
  const known = seen === L2.to;
  const agree = field(a, L2.from, seen) === field(b, L2.from, seen);
  return {
    sameBlock: field(a, 6, 47) === field(b, 6, 47),
    l1: [field(a, L1.from, L1.to), field(b, L1.from, L1.to)],
    l2: known ? [field(a, L2.from, L2.to), field(b, L2.from, L2.to)] : null,
    // On one page both share a frame, so every index bit above the offset agrees.
    l2Verdict: !agree ? "different" : known || samePage ? "same" : "open",
  };
}
