// The recorded sweep, one row for each region size: a random chase that loads
// one line in every 4 KiB, on 4 KiB pages and on 2 MiB pages.

import { MEASURED, type Point } from "./data.ts";

export interface Row {
  bytes: number;
  /** 4 KiB pages, and so loads per lap. */
  pages: number;
  /** The same region in 2 MiB pages. */
  huge: number;
  small: Point;
  big: Point;
}

const of = (page: Point["page"]) => MEASURED.filter((p) => p.page === page).sort((a, b) => a.bytes - b.bytes);
const big = of("2M");

export const ROWS: Row[] = of("4K").map((small, i) => ({
  bytes: small.bytes,
  pages: small.bytes / 4096,
  huge: Math.ceil(small.bytes / 2 ** 21),
  small,
  big: big[i],
}));

/** Sizes grow by a factor of √2, so this is also the row a page count would have, fractions included. */
export const place = (pages: number): number => 2 * Math.log2(pages / 8);

/** The row nearest to a region of so many MiB. */
export const nearest = (mib: number): number => Math.min(ROWS.length - 1, Math.max(0, Math.round(place(mib * 256))));

/** The two charts meet at 64 MiB, which both of them show. */
export const SPLIT = 22;
export const LAST = ROWS.length - 1;
export const PANELS = [
  { from: 0, to: SPLIT, top: 45 },
  { from: SPLIT, to: LAST, top: 700 },
] as const;
export const START = nearest(16);

/** One decimal, like the sum on the page, so that the difference shown is the difference of what is shown. */
export const shown = (ns: number): number => Math.round(ns * 10) / 10;
export const saved = (r: Row): number => shown(shown(r.small.median) - shown(r.big.median));
