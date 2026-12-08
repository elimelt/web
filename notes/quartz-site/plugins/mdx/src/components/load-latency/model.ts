// M/G/1 first-come first-served response-time distribution, for the
// load-latency figure. No DOM: the build, the browser and the tests all run it.
//
// Times are in units of the mean service time. Exponential service has a
// closed form. For service times that take finitely many values s_j with
// probabilities p_j (constant, bimodal), the waiting time W solves the
// defective renewal equation of the Pollaczek-Khinchine (Benes) form,
//
//   F_W(t) = (1 - rho) + lambda * sum_j p_j * (G(t) - G(t - s_j)),
//   G(t)   = integral_0^t F_W(v) dv,   G(t) = 0 for t < 0,
//
// which the solver steps forward on a grid of width h with the trapezoid rule
// (each step is linear in the new value, so it is solved exactly). The
// response time is R = W + S with S independent of W, so
// F_R(t) = sum_j p_j F_W(t - s_j).

export type DistKey = "const" | "exp" | "bimodal";

export interface Service {
  key: DistKey;
  label: string;
  /** Service-time values and probabilities, mean 1; absent for exponential. */
  atoms?: readonly (readonly [number, number])[];
  /** Squared coefficient of variation Var[S] / E[S]^2. */
  cs2: number;
}

export const SERVICES: readonly Service[] = [
  { key: "const", label: "constant", atoms: [[1, 1]], cs2: 0 },
  { key: "exp", label: "exponential", cs2: 1 },
  { key: "bimodal", label: "bimodal", atoms: [[0.5, 0.9], [5.5, 0.1]], cs2: 2.25 },
];

export const serviceFor = (key: unknown): Service => SERVICES.find((s) => s.key === key) ?? SERVICES[1];

/** Grid step: every atom of the services above is a whole number of steps. */
export const STEP = 1 / 200;

/** Mean response time from the Pollaczek-Khinchine formula. */
export function meanResponse(svc: Service, rho: number): number {
  return 1 + (rho / (1 - rho)) * ((1 + svc.cs2) / 2);
}

/**
 * Response-time quantiles for each q in qs (ascending or not), by solving the
 * renewal equation until F_R reaches the largest q. rho must be in (0, 1).
 */
export function responseQuantiles(svc: Service, rho: number, qs: readonly number[]): number[] {
  if (!svc.atoms) return qs.map((q) => -Math.log(1 - q) / (1 - rho));
  const h = STEP;
  const lambda = rho; // mean service time is 1
  const atoms = svc.atoms.map(([s, p]) => [Math.round(s / h), p] as const);
  const jumps = new Set(atoms.map(([j]) => j));
  const qmax = Math.max(...qs);
  const F: number[] = [1 - rho]; // F_W on the grid, F[k] = F_W(k h)
  const G: number[] = [0]; // G[k] = integral of F_W from 0 to k h
  const Gat = (k: number) => (k <= 0 ? 0 : G[k]);
  const Fat = (k: number) => (k < 0 ? 0 : F[k]);
  const FR = (k: number) => atoms.reduce((acc, [j, p]) => acc + p * Fat(k - j), 0);
  const out: number[] = qs.map(() => NaN);
  let prev = 0;
  const limit = 50_000_000; // a guard: rho = 0.995 bimodal needs about 6e5 steps
  for (let k = 1; k < limit; k++) {
    // F_k (1 - lambda h / 2) = (1 - rho) + lambda (G_{k-1} + h F_{k-1} / 2 - sum_j p_j G(t_k - s_j))
    let lagged = 0;
    for (const [j, p] of atoms) lagged += p * Gat(k - j);
    const fk = (1 - rho + lambda * (G[k - 1] + (h * F[k - 1]) / 2 - lagged)) / (1 - (lambda * h) / 2);
    F.push(Math.min(fk, 1));
    G.push(G[k - 1] + (h * (F[k - 1] + F[k])) / 2);
    const cur = FR(k);
    qs.forEach((q, i) => {
      if (Number.isNaN(out[i]) && cur >= q) {
        // At a service-time value F_R jumps by p_j (1 - rho), the jobs that
        // find the server idle; elsewhere interpolate between k - 1 and k.
        out[i] = jumps.has(k) ? k * h : (k - 1 + (q - prev) / Math.max(cur - prev, 1e-300)) * h;
      }
    });
    if (cur >= qmax) break;
    prev = cur;
  }
  return out;
}

/** A statistic of response time: the mean, or a quantile q. */
export type Stat = { key: string; label: string; q: number | null };

export const STATS: readonly Stat[] = [
  { key: "p50", label: "p50", q: 0.5 },
  { key: "p99", label: "p99", q: 0.99 },
  { key: "p999", label: "p99.9", q: 0.999 },
  { key: "mean", label: "mean", q: null },
];

export const statFor = (key: unknown): Stat => STATS.find((s) => s.key === key) ?? STATS[1];

/** The model's curve of one statistic against load, in mean service times. */
export function curve(svc: Service, stat: Stat, rhos: readonly number[]): number[] {
  return rhos.map((rho) => (stat.q === null ? meanResponse(svc, rho) : responseQuantiles(svc, rho, [stat.q])[0]));
}
