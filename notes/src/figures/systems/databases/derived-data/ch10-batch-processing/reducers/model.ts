// Which reducer gets which airline's flights in a join of all 336,776 flights
// of 2013 with the airline table, on eight reducers. The counts come from the
// data, and the test checks the loads against the recorded jobs in results.json.

/** Flights per airline code, largest first. */
export const FLIGHTS: Record<string, number> = {
  UA: 58665, B6: 54635, EV: 54173, DL: 48110, AA: 32729, MQ: 26397, US: 20536, "9E": 18460,
  WN: 12275, VX: 5162, FL: 3260, AS: 714, F9: 685, YV: 601, HA: 342, OO: 32,
};
export const NAMES: Record<string, string> = {
  UA: "United", B6: "JetBlue", EV: "ExpressJet", DL: "Delta", AA: "American", MQ: "Envoy", US: "US Airways", "9E": "Endeavor",
  WN: "Southwest", VX: "Virgin America", FL: "AirTran", AS: "Alaska", F9: "Frontier", YV: "Mesa", HA: "Hawaiian", OO: "SkyWest",
};
export const KEYS = Object.keys(FLIGHTS);
export const TOTAL = KEYS.reduce((a, k) => a + FLIGHTS[k], 0);
export const R = 8;

/** For each airline, the reducers that share its flights. */
export type Plan = Record<string, number[]>;

/** Hadoop's Text.hashCode: h = 31h + byte, from 1, in 32 bits. */
export function textHash(key: string): number {
  let h = 1;
  for (const b of new TextEncoder().encode(key)) h = (Math.imul(31, h) + (b > 127 ? b - 256 : b)) | 0;
  return h;
}
export const partition = (key: string, r: number): number => (textHash(key) & 0x7fffffff) % r;

export const hashPlan = (r = R): Plan => Object.fromEntries(KEYS.map((k) => [k, [partition(k, r)]]));

/** Pig's rule as mr.py runs it: an airline over one mean load gets as many reducers as it takes, dealt round in key order. */
export function pigPlan(r = R): Plan {
  const budget = Math.floor(TOTAL / r);
  const plan = hashPlan(r);
  let next = 0;
  for (const k of [...KEYS].sort()) {
    const need = Math.min(Math.ceil(FLIGHTS[k] / budget), r);
    if (need < 2) continue;
    const from = next;
    plan[k] = Array.from({ length: need }, (_, i) => (from + i) % r);
    next = (next + need) % r;
  }
  return plan;
}

/** Largest first, each to the reducer with the least so far. */
export function largestFirst(r = R): Plan {
  const load = Array.from({ length: r }, () => 0);
  return Object.fromEntries(
    KEYS.map((k) => {
      const p = load.indexOf(Math.min(...load));
      load[p] += FLIGHTS[k] + 1;
      return [k, [p]];
    }),
  );
}

/** Flights in the i-th of n pieces, dealt in turn. */
export const piece = (k: string, n: number, i: number): number => Math.floor(FLIGHTS[k] / n) + (i < FLIGHTS[k] % n ? 1 : 0);

export interface Piece {
  key: string;
  i: number;
  flights: number;
}

/** What each reducer receives, largest piece first. */
export function rows(plan: Plan, r = R): Piece[][] {
  const out: Piece[][] = Array.from({ length: r }, () => []);
  for (const key of KEYS) plan[key].forEach((p, i) => out[p].push({ key, i, flights: piece(key, plan[key].length, i) }));
  return out.map((x) => x.sort((a, b) => b.flights - a.flights));
}

/** Records per reducer: flights, and one airline row for every piece. */
export const loads = (plan: Plan, r = R): number[] => rows(plan, r).map((x) => x.reduce((a, p) => a + p.flights + 1, 0));

/** Moves piece i of an airline to reducer p. Two pieces that would meet change places. */
export function move(plan: Plan, key: string, i: number, p: number): Plan {
  const at = [...plan[key]];
  const j = at.indexOf(p);
  if (j >= 0) at[j] = at[i];
  at[i] = p;
  return { ...plan, [key]: at };
}

/** One more piece, for the least loaded reducer that has none. */
export function cut(plan: Plan, key: string, r = R): Plan {
  if (plan[key].length >= r) return plan;
  const load = loads(plan, r);
  const free = load.map((_, p) => p).filter((p) => !plan[key].includes(p));
  const p = free.reduce((a, b) => (load[b] < load[a] ? b : a));
  return { ...plan, [key]: [...plan[key], p] };
}

/** One piece again, on the first piece's reducer. */
export const whole = (plan: Plan, key: string): Plan => ({ ...plan, [key]: [plan[key][0]] });
