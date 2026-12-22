// Pairing n sorted numbers to minimize the largest pair sum. A pairing is a
// partner array over positions 0..n-1 of the sorted list (partner[i] = j, or
// -1 while i is unpaired). The greedy pairing joins position i with n-1-i;
// the figure compares the reader's pairing with it and with the optimum found
// by brute force, and performs the exchange from the note's proof.

import { mulberry32 } from "../../shared/random";

export type Partner = number[];
export type Arc = [number, number];

/** The arcs of a pairing, each as [left, right] positions, ordered by left end. */
export function arcs(partner: Partner): Arc[] {
  const out: Arc[] = [];
  partner.forEach((j, i) => {
    if (j > i) out.push([i, j]);
  });
  return out;
}

export const isPerfect = (partner: Partner): boolean => partner.every((j) => j >= 0);

/** The largest pair sum of a perfect pairing and the arcs attaining it; null if some position is unpaired. */
export function largest(values: number[], partner: Partner): { max: number; at: Arc[] } | null {
  if (!isPerfect(partner)) return null;
  let max = -Infinity;
  let at: Arc[] = [];
  for (const [i, j] of arcs(partner)) {
    const s = values[i] + values[j];
    if (s > max) {
      max = s;
      at = [[i, j]];
    } else if (s === max) at.push([i, j]);
  }
  return { max, at };
}

export function greedy(n: number): Partner {
  return Array.from({ length: n }, (_, i) => n - 1 - i);
}

/** The minimum over all perfect pairings of the largest pair sum, by enumerating every pairing. */
export function bruteForce(values: number[]): { best: number; pairings: number } {
  const n = values.length;
  const used = new Array<boolean>(n).fill(false);
  let best = Infinity;
  let pairings = 0;
  const go = (cur: number) => {
    let i = 0;
    while (i < n && used[i]) i++;
    if (i === n) {
      pairings++;
      best = Math.min(best, cur);
      return;
    }
    used[i] = true;
    for (let j = i + 1; j < n; j++) {
      if (used[j]) continue;
      used[j] = true;
      go(Math.max(cur, values[i] + values[j]));
      used[j] = false;
    }
    used[i] = false;
  };
  go(-Infinity);
  return { best, pairings };
}

export type Relation = "nested" | "crossing" | "disjoint";

/** How two arcs on distinct positions sit relative to each other. */
export function relation(a: Arc, b: Arc): Relation {
  const [x, y] = a[0] < b[0] ? [a, b] : [b, a];
  if (y[1] < x[1]) return "nested";
  if (y[0] < x[1]) return "crossing";
  return "disjoint";
}

/** Every pair of arcs that is not nested; each can be exchanged into a nested pair. */
export function exchangeable(partner: Partner): Array<[Arc, Arc]> {
  const as = arcs(partner);
  const out: Array<[Arc, Arc]> = [];
  for (let i = 0; i < as.length; i++) for (let j = i + 1; j < as.length; j++) if (relation(as[i], as[j]) !== "nested") out.push([as[i], as[j]]);
  return out;
}

/** Re-pairs the four ends of two arcs as nested arcs: outermost ends together, inner ends together. */
export function exchange(partner: Partner, a: Arc, b: Arc): Partner {
  const [p1, p2, p3, p4] = [...a, ...b].sort((x, y) => x - y);
  const out = partner.slice();
  out[p1] = p4;
  out[p4] = p1;
  out[p2] = p3;
  out[p3] = p2;
  return out;
}

/** Sum of squared arc spans. Every exchange into nested arcs raises it, so exchanges terminate. */
export function spread(partner: Partner): number {
  return arcs(partner).reduce((s, [i, j]) => s + (j - i) * (j - i), 0);
}

/** Pairs positions i and j, leaving their previous partners unpaired. */
export function join(partner: Partner, i: number, j: number): Partner {
  const out = partner.slice();
  for (const k of [i, j]) if (out[k] >= 0) out[out[k]] = -1;
  out[i] = j;
  out[j] = i;
  return out;
}

export function randomValues(n: number, seed: number): number[] {
  const r = mulberry32(seed);
  return Array.from({ length: n }, () => 1 + Math.floor(r() * 30)).sort((a, b) => a - b);
}

/** A uniformly random perfect pairing: shuffle the positions and pair them off. */
export function randomPairing(n: number, seed: number): Partner {
  const r = mulberry32(seed ^ 0x5bd1e995);
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const k = Math.floor(r() * (i + 1));
    [order[i], order[k]] = [order[k], order[i]];
  }
  const partner = new Array<number>(n).fill(-1);
  for (let i = 0; i < n; i += 2) {
    partner[order[i]] = order[i + 1];
    partner[order[i + 1]] = order[i];
  }
  return partner;
}
