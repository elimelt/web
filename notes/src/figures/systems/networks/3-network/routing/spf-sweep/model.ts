// Dijkstra's algorithm on Abilene, one step per router made final. No DOM.
// A link costs the great-circle distance between its cities in units of 10 km
// (routing-experiments/abilene_spf.py, which is also the reference).
import { LINKS, NAMES } from "../two-maps/model.ts";

export { LINKS, NAMES };
export const COSTS = [114, 164, 50, 150, 221, 90, 104, 73, 113, 87, 69, 27, 114, 33];

export interface Entry {
  cost: number;
  /** The neighbour of the source the path starts with; null for the source. */
  first: number | null;
  /** The router before this one on the path. */
  before: number | null;
}

export interface Step {
  /** The router made final, and what its links then offer to open routers. */
  router: number;
  offers: { to: number; link: number; cost: number; old: number | null }[];
  /** Final routers, in the order they became so. */
  final: number[];
  /** Best known way to every router found so far. */
  best: (Entry | null)[];
}

export function sweep(source: number): Step[] {
  const best: (Entry | null)[] = NAMES.map(() => null);
  best[source] = { cost: 0, first: null, before: null };
  const final: number[] = [];
  const steps: Step[] = [];
  while (final.length < NAMES.length) {
    let router = -1;
    best.forEach((e, v) => {
      if (e && !final.includes(v) && (router < 0 || e.cost < best[router]!.cost)) router = v;
    });
    if (router < 0) break;
    final.push(router);
    const here = best[router]!;
    const offers: Step["offers"] = [];
    LINKS.forEach(([a, b], i) => {
      if (a !== router && b !== router) return;
      const to = a === router ? b : a;
      if (final.includes(to)) return;
      const cost = here.cost + COSTS[i];
      const old = best[to]?.cost ?? null;
      offers.push({ to, link: COSTS[i], cost, old });
      if (old === null || cost < old) best[to] = { cost, first: here.first ?? to, before: router };
    });
    steps.push({ router, offers, final: [...final], best: [...best] });
  }
  return steps;
}
