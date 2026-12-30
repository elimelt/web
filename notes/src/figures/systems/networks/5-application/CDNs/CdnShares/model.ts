// One file, asked for at random moments from random places. Each place keeps
// its own copy for a day. Who answers a request, on average?

export const PLACES = [1, 3, 10, 30, 100, 300];
export const RATES = [10, 30, 100, 300, 1000, 3000, 10000];
export const REGIONS = 10;

export interface Shares {
  edge: number;
  region: number;
  origin: number;
}

/** A place that sees n requests in a copy's lifetime answers n of every n + 1: one fetches, n find a copy. */
export const hits = (n: number): number => n / (n + 1);

export function shares(perDay: number, places: number, regional: boolean): Shares {
  if (!regional || places <= REGIONS) {
    const edge = hits(perDay / places);
    return { edge, region: 0, origin: 1 - edge };
  }
  // A region's copy is fetched once and is good for a day, and every copy taken
  // from it runs out with it. In that day each of the region's other places
  // asks the region at most once.
  const n = perDay / REGIONS;
  const others = places / REGIONS - 1;
  const asks = others * (1 - Math.exp(-perDay / places));
  return { edge: (n - asks) / (n + 1), region: asks / (n + 1), origin: 1 / (n + 1) };
}
