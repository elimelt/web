// A thread's memory is on its home node, and its home core is busy with
// another thread for L more seconds. How many seconds of its own work does it
// lose under each plan? A second of "work" is a second alone on the home core.

export interface Terms {
  /** Share of its time at home that the thread waits for memory, 0 to 1. */
  f: number;
  /** Time of a remote miss over a local one. */
  r: number;
  /** GB it has to bring along. */
  gb: number;
  /** GB copied per second. */
  speed: number;
}

/** How many times longer a second of work takes with all misses remote. */
export const slowdown = (f: number, r: number): number => 1 + f * (r - 1);

/** Work lost per second away from the memory. */
export const awayRate = (t: Terms): number => 1 - 1 / slowdown(t.f, t.r);

/** Work lost per second while two threads share the home core. */
export const STAY = 1 / 2;

/** Work lost while the memory is copied. The thread waits for the copy. */
export const copyCost = (t: Terms): number => t.gb / t.speed;

export type Plan = "stay" | "away" | "copy";
export const lost = (t: Terms, plan: Plan, L: number): number =>
  plan === "stay" ? STAY * L : plan === "away" ? awayRate(t) * L : L > 0 ? copyCost(t) : 0;

/** The plan that loses least when the core is busy for L more seconds. */
export function best(t: Terms, L: number): Plan {
  const rent: Plan = awayRate(t) <= STAY ? "away" : "stay";
  return lost(t, rent, L) <= copyCost(t) ? rent : "copy";
}

/** From here on, bringing the memory loses less than any plan that leaves it. */
export const breakEven = (t: Terms): number => {
  const rate = Math.min(awayRate(t), STAY);
  return rate > 0 ? copyCost(t) / rate : Infinity;
};
