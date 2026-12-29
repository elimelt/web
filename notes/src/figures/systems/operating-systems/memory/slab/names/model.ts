// A recorded cache of file names (pages.json, made by slab-experiments/name_pages.py): for
// every place on every page, the step at which the kernel had dropped the name there.

import data from "./pages.json" with { type: "json" };

export const PLACES = data.places;
export const STEPS = data.dropped.length - 1;
/** Names the kernel had dropped after each step. */
export const DROPPED: number[] = data.dropped;
export const NAMES: number = data.names;
export const PAGES: number[][] = data.pages;

// A place holds one of these, or the step after which its name was gone.
export const EMPTY = 0;
export const STAYS = 99; // looked up again and again, open, or pinned by the kernel

export const inUse = (page: number[], step: number): number => page.filter((s) => s > step).length;
export const pagesLeft = (step: number): number => PAGES.filter((p) => inUse(p, step) > 0).length;

/** Pages that dropping the same number of names could have freed, had the kernel gone page by page. */
export function pageByPage(step: number): number {
  let left = DROPPED[step];
  let freed = 0;
  // a page with a pinned name can't be emptied, so those that keep a name to the end are out
  const cheap = PAGES.filter((p) => !p.includes(STAYS)).map((p) => inUse(p, 0));
  const dear = PAGES.filter((p) => p.includes(STAYS)).map((p) => inUse(p, 0));
  for (const n of [...cheap, ...dear].sort((a, b) => a - b)) {
    if (n > left) break;
    left -= n;
    freed++;
  }
  return freed;
}
