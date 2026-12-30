// An attack on noisy counts: 120 people, each question counts a random half of them,
// and the attacker works out who earns over the line. A least-squares fit that starts
// from the guess that a third do (the average of a normal posterior).

import { noiseSd, noiseSize, sharedEps } from "../model.ts";

export const PEOPLE = 120;
/** The first 41 earn over 100,000. The attacker doesn't know that. */
export const EARN = 41;
export const COUNTS = [0, 60, 120, 250, 500, 1000, 2000];
export type Mode = "each" | "all";
export const EACH = 0.5;
export const BUDGET = 1;
const PRIOR = 1 / 3;
const SEED = 310;

/** mulberry32, a small seeded generator. */
export function generator(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer noise from one uniform number. */
export function noise(u: number, eps: number): number {
  const a = Math.exp(-eps);
  if (u < a / (1 + a)) return -Math.floor(Math.log(Math.max(u, 1e-300) * (1 + a)) / -eps);
  return Math.max(0, Math.ceil(Math.log((1 - u) * (1 + a)) / -eps - 1));
}

let asked: { who: Uint8Array; u: number }[] | undefined;
function questions(): { who: Uint8Array; u: number }[] {
  if (!asked) {
    const next = generator(SEED);
    asked = Array.from({ length: COUNTS[COUNTS.length - 1] }, () => ({ who: Uint8Array.from({ length: PEOPLE }, () => (next() < 0.5 ? 1 : 0)), u: next() }));
  }
  return asked;
}

/** Solves H z = b for a symmetric positive definite H, changing both. */
export function solve(H: Float64Array[], b: Float64Array): Float64Array {
  const n = b.length;
  for (let j = 0; j < n; j++) {
    for (let k = 0; k < j; k++) for (let i = j; i < n; i++) H[i][j] -= H[i][k] * H[j][k];
    const d = Math.sqrt(H[j][j]);
    for (let i = j; i < n; i++) H[i][j] /= d;
  }
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) b[i] -= H[i][k] * b[k];
    b[i] /= H[i][i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) b[i] -= H[k][i] * b[k];
    b[i] /= H[i][i];
  }
  return b;
}

export interface Result {
  estimate: Float64Array;
  named: boolean[];
  found: number;
  wrong: number;
  /** Average size of the noise on one answer. */
  off: number;
  eps: number;
}

export function attack(count: number, mode: Mode): Result {
  const eps = mode === "each" ? EACH : sharedEps(Math.max(1, count), BUDGET);
  const variance = noiseSd(eps) ** 2;
  const H = Array.from({ length: PEOPLE }, () => new Float64Array(PEOPLE));
  const b = new Float64Array(PEOPLE);
  for (const { who, u } of questions().slice(0, count)) {
    const here: number[] = [];
    let truth = 0;
    for (let i = 0; i < PEOPLE; i++) {
      if (!who[i]) continue;
      here.push(i);
      if (i < EARN) truth++;
    }
    const surprise = (truth + noise(u, eps) - here.length * PRIOR) / variance;
    for (const i of here) {
      b[i] += surprise;
      for (const j of here) H[i][j] += 1 / variance;
    }
  }
  for (let i = 0; i < PEOPLE; i++) H[i][i] += 1 / (PRIOR * (1 - PRIOR));
  const estimate = solve(H, b).map((z) => z + PRIOR);
  const named = Array.from(estimate, (e) => e > 0.5);
  return {
    estimate,
    named,
    found: named.filter((yes, i) => yes && i < EARN).length,
    wrong: named.filter((yes, i) => yes && i >= EARN).length,
    off: noiseSize(eps),
    eps,
  };
}
