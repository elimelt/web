// Two teams share one cluster of CPUs and memory. A demand is a direction: how much
// of the cluster's CPUs and how much of its memory a team's work takes, in fixed
// proportion. Work is divisible here. No DOM: tests and render.ts run this in Node.

/** Shares of the cluster, from 0 to 1: [CPUs, memory]. */
export type Vec = [number, number];
export type Rule = "cpu" | "sum" | "largest" | "market";

export const MIN_ANGLE = 4;
export const MAX_ANGLE = 86;

/** A demand from its angle: 0 is all CPUs, 90 is all memory. */
export const demand = (degrees: number): Vec => [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
export const angle = ([c, m]: Vec): number => (Math.atan2(m, c) * 180) / Math.PI;
export const clampAngle = (degrees: number): number => Math.min(MAX_ANGLE, Math.max(MIN_ANGLE, degrees));

const scale = (v: Vec, k: number): Vec => [v[0] * k, v[1] * k];

/** The number a rule compares between teams. */
export const COUNT: Record<Exclude<Rule, "market">, (held: Vec) => number> = {
  cpu: (h) => h[0],
  sum: (h) => h[0] + h[1],
  largest: (h) => Math.max(h[0], h[1]),
};

/** Raises both teams' counts together until a resource runs out. */
function level(count: (held: Vec) => number, a: Vec, b: Vec): [Vec, Vec] {
  const one = [scale(a, 1 / count(a)), scale(b, 1 / count(b))] as const;
  const top = 1 / Math.max(one[0][0] + one[1][0], one[0][1] + one[1][1]);
  return [scale(one[0], top), scale(one[1], top)];
}

/**
 * Equal money for both teams and prices at which everything wanted is sold (CEEI):
 * the division with the largest product of the two teams' work. If one resource
 * alone is scarce, each team buys half of it; else both run out.
 */
function market(a: Vec, b: Vec): [Vec, Vec] {
  for (const r of [0, 1] as const) {
    const held: [Vec, Vec] = [scale(a, 0.5 / a[r]), scale(b, 0.5 / b[r])];
    const other = 1 - r;
    if (held[0][other] + held[1][other] <= 1 + 1e-12) return held;
  }
  const det = a[0] * b[1] - a[1] * b[0];
  return [scale(a, (b[1] - b[0]) / det), scale(b, (a[0] - a[1]) / det)];
}

/** What each team holds when the rule has divided the cluster. */
export const divide = (rule: Rule, a: Vec, b: Vec): [Vec, Vec] => (rule === "market" ? market(a, b) : level(COUNT[rule], a, b));

/** A team's work, as a multiple of what half of every machine would let it do. */
export const againstHalf = (held: Vec): number => 2 * Math.max(held[0], held[1]);

/** The part of a holding that work of the true shape can use. */
export const usable = (held: Vec, truth: Vec): Vec => scale(truth, Math.min(held[0] / truth[0], held[1] / truth[1]));

/** Useful work after a claim, as a multiple of what the truth would have brought. */
export function claimPays(rule: Rule, claim: Vec, truth: Vec, other: Vec): number {
  const lied = usable(divide(rule, claim, other)[0], truth);
  const honest = divide(rule, truth, other)[0];
  return lied[0] / honest[0];
}
