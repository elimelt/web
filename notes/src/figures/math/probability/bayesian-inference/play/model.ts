// Two versions of a page with fixed sign-up rates, a rule that picks one for each
// visitor, and the record it leaves. The rule sees the record, never the rates.

export type Rule = "draw" | "share" | "turns";
export const RATES = [0.15, 0.2] as const;
export const SIGNED = [3, 1] as const;
export const SHOWN = [20, 4] as const;
export const LAST = 10_000;
/** The lost sign-ups are kept once per this many visitors, to draw their line. */
export const GRAIN = 50;

type Random = () => number;

/** mulberry32: small, seeded, good enough for a picture. */
export function random(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(u: Random): number {
  return Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
}

/** Marsaglia and Tsang's method, for a shape of 1 or more. */
function gamma(shape: number, u: Random): number {
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    const x = normal(u);
    const v = (1 + c * x) ** 3;
    if (v > 0 && Math.log(1 - u()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
}

/** A draw from the belief after `signed` of `shown` signed up, starting from all rates alike. */
export function drawRate(signed: number, shown: number, u: Random): number {
  const a = gamma(signed + 1, u);
  return a / (a + gamma(shown - signed + 1, u));
}

/** Height of the belief at rate p, as a share of its highest point. */
export function belief(p: number, signed: number, shown: number): number {
  const missed = shown - signed;
  const at = (x: number): number => (signed ? signed * Math.log(x) : 0) + (missed ? missed * Math.log(1 - x) : 0);
  if ((p <= 0 && signed) || (p >= 1 && missed)) return 0;
  return Math.exp(at(p) - at(shown ? signed / shown : 0.5));
}

export interface Run {
  rule: Rule;
  visitors: number;
  signed: [number, number];
  shown: [number, number];
  /** Visitors who saw A, the worse version. */
  toA: number;
  /** What the rule compares for the next visitor, on the record as it stands. */
  compared: [number, number] | null;
  /** The version the next visitor will see. */
  pick: 0 | 1;
  /** What the last visitor did. */
  hit: boolean;
  /** toA after every GRAIN visitors, from 0. */
  path: number[];
  advance: (visitors: number) => void;
}

/** The j-th visitor to see a version signs up or not by the seed alone, so rules can be compared on the same luck. */
export function start(rule: Rule, seed: number): Run {
  const luck = [random(seed * 7919 + 1), random(seed * 7919 + 2)];
  const own = random(seed * 7919 + 3);
  const run: Run = {
    rule,
    visitors: 0,
    signed: [...SIGNED],
    shown: [...SHOWN],
    toA: 0,
    compared: null,
    pick: 1,
    hit: false,
    path: [0],
    advance(visitors) {
      for (let i = 0; i < visitors && run.visitors < LAST; i++) {
        run.hit = luck[run.pick]() < RATES[run.pick];
        run.shown[run.pick]++;
        if (run.hit) run.signed[run.pick]++;
        if (run.pick === 0) run.toA++;
        run.visitors++;
        if (run.visitors % GRAIN === 0) run.path.push(run.toA);
        choose();
      }
    },
  };
  function choose(): void {
    run.compared = null;
    if (run.visitors === LAST) return;
    if (rule === "turns") {
      run.pick = (run.visitors % 2) as 0 | 1;
      return;
    }
    const by = rule === "draw" ? (v: 0 | 1) => drawRate(run.signed[v], run.shown[v], own) : (v: 0 | 1) => run.signed[v] / run.shown[v];
    run.compared = [by(0), by(1)];
    run.pick = run.compared[1] > run.compared[0] || (run.compared[1] === run.compared[0] && own() < 0.5) ? 1 : 0;
  }
  choose();
  return run;
}

/** Expected sign-ups given up against showing B to everyone. */
export const lost = (toA: number): number => toA * (RATES[1] - RATES[0]);
