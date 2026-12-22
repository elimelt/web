// The refit Chinchilla loss surface and the allocations it implies, free of
// the DOM.
//
//   L(N, D) = E + A / N^alpha + B / D^beta        (Hoffmann et al. 2022, eq. 2)
//
// with the constants of Besiroglu et al. (2024), "Chinchilla Scaling: A
// replication attempt", Table 1 (their refit of Hoffmann et al.'s data).
// Training compute is C = 6 N D. Serving S tokens over the model's life adds
// 2 N S forward-pass FLOPs.

export const FIT = { E: 1.8172, A: 482.01, B: 2085.43, alpha: 0.3478, beta: 0.3658 };

export const loss = (n: number, d: number): number => FIT.E + FIT.A / n ** FIT.alpha + FIT.B / d ** FIT.beta;

export const trainFlops = (n: number, d: number): number => 6 * n * d;

const G = ((FIT.alpha * FIT.A) / (FIT.beta * FIT.B)) ** (1 / (FIT.alpha + FIT.beta));

/** The parameter count minimizing L at training compute c, in closed form: N* = G (C/6)^(beta/(alpha+beta)). */
export const optimalN = (c: number): number => G * (c / 6) ** (FIT.beta / (FIT.alpha + FIT.beta));
export const optimalD = (c: number): number => c / 6 / optimalN(c);
export const optimalLoss = (c: number): number => loss(optimalN(c), optimalD(c));

/** Smallest model that can reach loss l at all (D -> infinity), or Infinity if l <= E. */
export function minN(l: number): number {
  const room = l - FIT.E;
  return room > 0 ? (FIT.A / room) ** (1 / FIT.alpha) : Infinity;
}

/** Tokens an N-parameter model needs to reach loss l, or Infinity if it can't. */
export function tokensFor(n: number, l: number): number {
  const room = l - FIT.E - FIT.A / n ** FIT.alpha;
  return room > 0 ? (FIT.B / room) ** (1 / FIT.beta) : Infinity;
}

export interface Allocation {
  n: number;
  d: number;
  /** Training FLOPs, 6ND. */
  train: number;
  /** Serving FLOPs, 2NS. */
  serve: number;
  total: number;
}

export function allocation(n: number, d: number, served: number): Allocation {
  const train = trainFlops(n, d);
  const serve = 2 * n * served;
  return { n, d, train, serve, total: train + serve };
}

/**
 * The allocation reaching loss l with the least training plus serving
 * compute, 6ND + 2NS, for S served tokens. A scan over log N on the contour
 * L(N, D) = l, refined by golden-section search.
 */
export function cheapestFor(l: number, served: number): Allocation | null {
  const lo = minN(l);
  if (!Number.isFinite(lo)) return null;
  const cost = (u: number) => {
    const n = 10 ** u;
    return trainFlops(n, tokensFor(n, l)) + 2 * n * served;
  };
  const a0 = Math.log10(lo) + 1e-9;
  const steps = 240;
  const span = 9;
  let best = 1;
  let bestCost = Infinity;
  for (let i = 1; i <= steps; i++) {
    const c = cost(a0 + (span * i) / steps);
    if (c < bestCost) {
      bestCost = c;
      best = i;
    }
  }
  let a = a0 + (span * Math.max(0, best - 1)) / steps;
  let b = a0 + (span * Math.min(steps, best + 1)) / steps;
  const r = (Math.sqrt(5) - 1) / 2;
  let x1 = b - r * (b - a);
  let x2 = a + r * (b - a);
  let f1 = cost(x1);
  let f2 = cost(x2);
  for (let i = 0; i < 80; i++) {
    if (f1 < f2) {
      b = x2;
      x2 = x1;
      f2 = f1;
      x1 = b - r * (b - a);
      f1 = cost(x1);
    } else {
      a = x1;
      x1 = x2;
      f1 = f2;
      x2 = a + r * (b - a);
      f2 = cost(x2);
    }
  }
  const n = 10 ** ((a + b) / 2);
  return allocation(n, tokensFor(n, l), served);
}

/**
 * The serving volume at which (n, d) is itself the cheapest way to reach its
 * own loss: where d(6ND + 2NS)/dN = 0 along the loss contour, which gives
 * S = 3 D (alpha A N^-alpha / (beta B D^-beta) - 1). Negative means the model
 * is larger than compute-optimal, and no serving volume makes it the cheapest.
 */
export function breakEvenServed(n: number, d: number): number {
  const fn = FIT.alpha * FIT.A * n ** -FIT.alpha;
  const fd = FIT.beta * FIT.B * d ** -FIT.beta;
  return 3 * d * (fn / fd - 1);
}

/** Points along the cheapest allocation for every reachable loss in [lMin, lMax]. */
export function ridge(served: number, lMin: number, lMax: number, count = 60): Array<{ n: number; d: number }> {
  const out: Array<{ n: number; d: number }> = [];
  for (let i = 0; i < count; i++) {
    const l = lMin + ((lMax - lMin) * i) / (count - 1);
    const a = cheapestFor(l, served);
    if (a) out.push({ n: a.n, d: a.d });
  }
  return out;
}

export interface Published {
  id: string;
  label: string;
  n: number;
  d: number;
}

/** The models tabled in the note, at the sizes the note gives. */
export const PUBLISHED: Published[] = [
  { id: "gpt3", label: "GPT-3", n: 175e9, d: 300e9 },
  { id: "gopher", label: "Gopher", n: 280e9, d: 300e9 },
  { id: "chinchilla", label: "Chinchilla", n: 70e9, d: 1.4e12 },
  { id: "llama7b", label: "LLaMA-7B", n: 7e9, d: 1e12 },
  { id: "llama2-70b", label: "Llama 2-70B", n: 70e9, d: 2e12 },
];

export interface Reading {
  l: number;
  ratio: number;
  train: number;
  /** The compute-optimal allocation at the same training compute. */
  opt: { n: number; d: number; l: number };
  gap: number;
  served: number;
  pin: Allocation;
  /** The cheapest allocation reaching the same loss under the serving volume. */
  cheapest: Allocation | null;
  breakEven: number;
}

export function read(n: number, d: number, served: number): Reading {
  const l = loss(n, d);
  const train = trainFlops(n, d);
  const on = optimalN(train);
  const od = optimalD(train);
  const ol = loss(on, od);
  return {
    l,
    ratio: d / n,
    train,
    opt: { n: on, d: od, l: ol },
    gap: l - ol,
    served,
    pin: allocation(n, d, served),
    cheapest: cheapestFor(l, served),
    breakEven: breakEvenServed(n, d),
  };
}
