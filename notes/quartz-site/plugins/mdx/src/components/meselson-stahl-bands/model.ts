// The Meselson-Stahl figure's model: a population of DNA duplexes followed
// strand by strand through a protocol of growth steps in heavy (15N) or light
// (14N) medium, under each of the three replication hypotheses, and the bands
// the population forms in a cesium chloride density gradient.
//
// A strand is described by the fraction of its nitrogen that is 15N (0 for a
// strand made in 14N, 1 for one made in 15N). A duplex is a pair of strands.
// The population is a map from duplex type to its share of all molecules, so
// every number is exact (all shares and fractions are dyadic rationals).
// The culture starts as ordinary bacteria, all 14N.

export type Hypothesis = "conservative" | "semiconservative" | "dispersive";
export const HYPOTHESES: Hypothesis[] = ["conservative", "semiconservative", "dispersive"];
export type Medium = "15N" | "14N";

export interface Step {
  medium: Medium;
  generations: number;
}

export interface Protocol {
  steps: Step[];
  /** Heat the DNA before centrifuging, which separates every duplex into its two strands. */
  heat: boolean;
}

export const MAX_STEPS = 5;
export const MAX_GENERATIONS = 14;

/** Duplex types keyed "h1|h2" with h1 <= h2, mapped to their share of all molecules. */
export type Population = Map<string, number>;

const key = (a: number, b: number) => (a <= b ? `${a}|${b}` : `${b}|${a}`);
const parse = (k: string) => k.split("|").map(Number) as [number, number];
const add = (p: Population, k: string, w: number) => p.set(k, (p.get(k) ?? 0) + w);

export const start = (): Population => new Map([[key(0, 0), 1]]);

/** One round of replication in a medium whose new strands have 15N fraction n. */
export function generation(pop: Population, hyp: Hypothesis, n: number): Population {
  const next: Population = new Map();
  for (const [k, w] of pop) {
    const [a, b] = parse(k);
    if (hyp === "conservative") {
      // The parent duplex stays whole; its copy is made entirely of new strands.
      add(next, key(a, b), w / 2);
      add(next, key(n, n), w / 2);
    } else if (hyp === "semiconservative") {
      // Each parent strand pairs with a new strand.
      add(next, key(a, n), w / 2);
      add(next, key(b, n), w / 2);
    } else {
      // Every daughter strand is half old material, drawn from both parent
      // strands, and half new.
      const d = ((a + b) / 2 + n) / 2;
      add(next, key(d, d), w);
    }
  }
  return next;
}

export function run(protocol: Protocol, hyp: Hypothesis): Population {
  let pop = start();
  for (const s of protocol.steps) {
    const n = s.medium === "15N" ? 1 : 0;
    for (let g = 0; g < s.generations; g++) pop = generation(pop, hyp, n);
  }
  return pop;
}

export interface Band {
  /** 15N fraction of the material in the band: 0 is the light position, 1 the heavy one. */
  h: number;
  /** Share of all DNA (by mass) in the band. */
  share: number;
}

/**
 * The bands a population forms. Without heat a duplex bands at the mean 15N
 * fraction of its two strands; with heat each strand bands on its own. Bands
 * at the same position are summed, and the list runs from light to heavy.
 */
export function bands(pop: Population, heat: boolean): Band[] {
  const at = new Map<number, number>();
  const put = (h: number, w: number) => at.set(h, (at.get(h) ?? 0) + w);
  for (const [k, w] of pop) {
    const [a, b] = parse(k);
    if (heat) {
      put(a, w / 2);
      put(b, w / 2);
    } else put((a + b) / 2, w);
  }
  return [...at].map(([h, share]) => ({ h, share })).sort((x, y) => x.h - y.h);
}

// ---- What a photograph of the tube can tell apart. These thresholds are the
// figure's assumptions, stated in its caption: a band holding under 2% of the
// DNA is not seen, bands closer than a tenth of the heavy-light spacing merge
// into one, and amounts are read to within 10 percentage points.
export const VISIBLE = 0.02;
export const RESOLVE = 0.1;
export const AMOUNT = 0.1;

/** The visible bands: neighbours closer than RESOLVE merged (at their weighted mean), faint ones dropped. */
export function observe(list: Band[]): Band[] {
  const merged: Band[] = [];
  for (const b of list) {
    const last = merged[merged.length - 1];
    if (last && b.h - last.h < RESOLVE) {
      const share = last.share + b.share;
      last.h = (last.h * last.share + b.h * b.share) / share;
      last.share = share;
    } else merged.push({ ...b });
  }
  return merged.filter((b) => b.share >= VISIBLE);
}

export function sameOutcome(x: Band[], y: Band[]): boolean {
  if (x.length !== y.length) return false;
  return x.every((b, i) => Math.abs(b.h - y[i].h) < RESOLVE && Math.abs(b.share - y[i].share) < AMOUNT);
}

export interface Prediction {
  hyp: Hypothesis;
  bands: Band[];
  seen: Band[];
  /** Hypotheses whose predicted tube looks different, so seeing this tube excludes them. */
  excludes: Hypothesis[];
}

export function predict(protocol: Protocol): Prediction[] {
  const out = HYPOTHESES.map((hyp) => {
    const b = bands(run(protocol, hyp), protocol.heat);
    return { hyp, bands: b, seen: observe(b), excludes: [] as Hypothesis[] };
  });
  for (const p of out) p.excludes = out.filter((q) => q !== p && !sameOutcome(p.seen, q.seen)).map((q) => q.hyp);
  return out;
}

/** The number of different tubes the three hypotheses predict: 3 means any result names one hypothesis. */
export function distinctOutcomes(preds: Prediction[]): number {
  const groups: Band[][] = [];
  for (const p of preds) if (!groups.some((g) => sameOutcome(g, p.seen))) groups.push(p.seen);
  return groups.length;
}

/** The starting protocol: many generations in 15N, then one in 14N. */
export const DEFAULT: Protocol = {
  steps: [
    { medium: "15N", generations: 14 },
    { medium: "14N", generations: 1 },
  ],
  heat: false,
};
