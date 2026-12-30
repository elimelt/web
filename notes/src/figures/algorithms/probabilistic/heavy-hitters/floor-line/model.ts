// Space-Saving over a day of page views, for the figure with the 1% line.
// states.json holds the final counters for every size the slider can reach.

/** Share a page needs to be reported. */
export const SHARE = 0.01;
export const FEWEST = 36;
/** 1 / SHARE: from here on no page at the line can be missed, whatever the stream. */
export const MOST = 100;

export interface Counter {
  page: number;
  count: number;
  inherited: number;
}

/** Weighted Space-Saving; of equal smallest counters the lowest page number goes. */
export function spaceSaving(pages: ArrayLike<number>, views: ArrayLike<number>, m: number): Counter[] {
  const held = new Map<number, Counter>();
  for (let t = 0; t < pages.length; t++) {
    const own = held.get(pages[t]);
    if (own) {
      own.count += views[t];
      continue;
    }
    let inherited = 0;
    if (held.size === m) {
      let least: Counter | undefined;
      for (const c of held.values()) if (!least || c.count < least.count || (c.count === least.count && c.page < least.page)) least = c;
      held.delete(least!.page);
      inherited = least!.count;
    }
    held.set(pages[t], { page: pages[t], count: inherited + views[t], inherited });
  }
  return [...held.values()].sort((a, b) => b.count - a.count || a.page - b.page);
}

/** For each size: [count, own part, 1 if the page truly reaches the share] per counter, largest first. */
export type States = { views: number; heavy: number; sizes: Record<string, number[][]> };

export interface Report {
  floor: number;
  listed: number;
  certain: number;
  found: number;
}

export function report(rows: number[][], line: number): Report {
  const over = rows.filter(([count]) => count >= line);
  return { floor: rows.at(-1)![0], listed: over.length, certain: over.filter(([, own]) => own >= line).length, found: over.filter(([, , heavy]) => heavy).length };
}
