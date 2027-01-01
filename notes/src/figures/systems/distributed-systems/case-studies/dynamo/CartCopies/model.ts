// One cart, two copies that were changed apart, and what each way of settling
// them returns. Carts are bit sets over ITEMS.

export const ITEMS = ["book", "pen", "mug", "lamp"] as const;
export const ALL = (1 << ITEMS.length) - 1;

export interface Carts {
  /** The cart both nodes held before the link failed. */
  start: number;
  phone: number;
  laptop: number;
}

export type Clock = Record<string, number>;

export interface Outcome {
  clocks: { start: Clock; phone: Clock; laptop: Clock };
  /** What a read of both nodes finds after the link is back. */
  finds: "same" | "phone" | "laptop" | "both";
  /** The start with every change of either side made to it. */
  wanted: number;
  union: number;
  /** The laptop wrote last, if it wrote at all. */
  latest: number;
}

const covers = (a: Clock, b: Clock): boolean => Object.entries(b).every(([node, n]) => (a[node] ?? 0) >= n);

export function settle({ start, phone, laptop }: Carts): Outcome {
  const wrotePhone = phone !== start;
  const wroteLaptop = laptop !== start;
  const clocks = {
    start: { Sx: 1 },
    phone: wrotePhone ? { Sx: 2 } : { Sx: 1 },
    laptop: wroteLaptop ? { Sx: 1, Sy: 1 } : { Sx: 1 },
  } as Outcome["clocks"];
  const p = covers(clocks.phone, clocks.laptop);
  const l = covers(clocks.laptop, clocks.phone);
  const finds = p && l ? "same" : p ? "phone" : l ? "laptop" : "both";
  // Per item: a side that differs from the start changed it, and wins.
  const wanted = start ^ ((start ^ phone) | (start ^ laptop));
  if (finds !== "both") {
    const only = finds === "phone" ? phone : laptop;
    return { clocks, finds, wanted, union: only, latest: only };
  }
  return { clocks, finds, wanted, union: phone | laptop, latest: laptop };
}

export const names = (set: number): string[] => ITEMS.filter((_, i) => set & (1 << i));
export const bits = (items: string[]): number => items.reduce((s, i) => s | (1 << ITEMS.indexOf(i as (typeof ITEMS)[number])), 0);

/** "book, pen / book, pen, mug / ..." for a <Try>: start / phone / laptop. */
export function parse(state: string): Carts {
  const [start, phone, laptop] = state.split("/").map((s) => bits(s.split(",").map((i) => i.trim()).filter((i) => (ITEMS as readonly string[]).includes(i))));
  return { start, phone, laptop };
}

/** All three were in the cart, and each device took one out. */
export const OPENING: Carts = parse("book, pen, mug / book, pen / book, mug");
