// Sizes and token counts that reach the same loss, and what they cost. No DOM.
//
//   L(N, D) = E + A / N^alpha + B / D^beta
//
// with the constants of Besiroglu et al. (2024), Table 1. Training takes 6ND
// FLOPs, and serving S tokens over the model's life 2NS.

export const FIT = { E: 1.8172, A: 482.01, B: 2085.43, alpha: 0.3478, beta: 0.3658 };

export interface Goal {
  id: string;
  name: string;
  n: number;
  d: number;
}

export const GOALS: Goal[] = [
  { id: "llama", name: "LLaMA-7B", n: 7e9, d: 1e12 },
  { id: "chinchilla", name: "Chinchilla", n: 70e9, d: 1.4e12 },
  { id: "gopher", name: "Gopher", n: 280e9, d: 300e9 },
];

/** The largest model and the most tokens among the 240 runs behind the fit. */
export const TRIED = { n: 16.183e9, d: 317.75e9 };

export const VOLUMES = [0, 1e11, 3e11, 1e12, 3e12, 1e13, 3e13, 1e14];

export const loss = (n: number, d: number): number => FIT.E + FIT.A / n ** FIT.alpha + FIT.B / d ** FIT.beta;

/** Below this size no number of tokens reaches loss l. */
export const wall = (l: number): number => (FIT.A / (l - FIT.E)) ** (1 / FIT.alpha);

/** Tokens that take N parameters to loss l, or Infinity. */
export function tokensFor(n: number, l: number): number {
  const room = l - FIT.E - FIT.A / n ** FIT.alpha;
  return room > 0 ? (FIT.B / room) ** (1 / FIT.beta) : Infinity;
}

export interface Bill {
  n: number;
  d: number;
  train: number;
  serve: number;
  total: number;
}

export function bill(n: number, l: number, served: number): Bill {
  const d = tokensFor(n, l);
  const train = 6 * n * d;
  const serve = 2 * n * served;
  return { n, d, train, serve, total: train + serve };
}

/** The size with the smallest total bill. The bill has one minimum in log N, so thirds will find it. */
export function cheapest(l: number, served: number): Bill {
  let lo = Math.log(wall(l)) + 1e-9;
  let hi = lo + 12;
  const cost = (u: number) => bill(Math.exp(u), l, served).total;
  for (let i = 0; i < 120; i++) {
    const a = lo + (hi - lo) / 3;
    const b = hi - (hi - lo) / 3;
    if (cost(a) < cost(b)) hi = b;
    else lo = a;
  }
  return bill(Math.exp((lo + hi) / 2), l, served);
}

export const goal = (id: string): Goal => GOALS.find((g) => g.id === id) ?? GOALS[0];

export const amount = (x: number): string => {
  if (x === 0) return "0";
  const [v, u] = x >= 0.9995e12 ? [x / 1e12, "T"] : x >= 1e9 ? [x / 1e9, "B"] : [x / 1e6, "M"];
  return `${v >= 9.95 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, "")}${u}`;
};

/** Like amount, with two leading digits. */
export const about = (x: number): string => amount(Number(x.toPrecision(2)));
