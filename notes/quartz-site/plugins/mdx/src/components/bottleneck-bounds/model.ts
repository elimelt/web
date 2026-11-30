// Closed queueing network model for the bottleneck-bounds figure: the
// asymptotic bounds of operational analysis and exact mean-value analysis
// (MVA). Times are in milliseconds and throughputs in requests per
// millisecond; render.ts converts to requests per second for display.

/** A service station. servers = Infinity makes it a pure delay (no queueing). */
export interface Station {
  key: string;
  label: string;
  demand: number; // total service demand per request, D_k = V_k S_k, ms
  servers: number;
}

export interface Network {
  stations: Station[];
  think: number; // mean think time Z, ms
}

export interface Bounds {
  total: number; // D = sum of demands
  dmax: number; // largest demand per server among queueing stations
  bottleneck: string; // key of the station that attains dmax
  xmax: number; // 1 / dmax, requests per ms
  nstar: number; // (D + Z) / dmax
}

const isDelay = (s: Station) => !Number.isFinite(s.servers);

export function bounds(net: Network): Bounds {
  let total = 0;
  let dmax = 0;
  let bottleneck = "";
  for (const s of net.stations) {
    total += s.demand;
    if (isDelay(s)) continue;
    const per = s.demand / s.servers;
    if (per > dmax) {
      dmax = per;
      bottleneck = s.key;
    }
  }
  return { total, dmax, bottleneck, xmax: dmax > 0 ? 1 / dmax : Infinity, nstar: dmax > 0 ? (total + net.think) / dmax : Infinity };
}

/** Optimistic throughput bound at population n: min(n / (D + Z), 1 / D_max). */
export const xUpper = (b: Bounds, think: number, n: number): number => Math.min(n / (b.total + think), b.xmax);

/** Pessimistic throughput bound: every request waits behind all others, n / (nD + Z). */
export const xLower = (b: Bounds, think: number, n: number): number => n / (n * b.total + think);

/** Optimistic response-time bound: max(D, n D_max - Z). */
export const rLower = (b: Bounds, think: number, n: number): number => Math.max(b.total, n * b.dmax - think);

export interface MvaPoint {
  n: number;
  x: number; // throughput, requests per ms
  r: number; // response time excluding think time, ms
  q: number[]; // mean number at each station
  u: number[]; // utilization per server at each station
}

/**
 * Exact single-class MVA for a closed product-form network. Single-server
 * stations use R_k(n) = D_k (1 + Q_k(n-1)); delay stations use R_k = D_k;
 * multi-server stations use the load-dependent recursion of Reiser and
 * Lavenberg (1980) over the marginal queue-length probabilities p_k(j | n).
 */
export function mva(net: Network, nmax: number): MvaPoint[] {
  const k = net.stations.length;
  const q = new Array<number>(k).fill(0);
  // marginal probabilities for multi-server stations, p[k][j] at population n-1
  const p: (number[] | null)[] = net.stations.map((s) => (!isDelay(s) && s.servers > 1 ? [1] : null));
  const out: MvaPoint[] = [];
  for (let n = 1; n <= nmax; n++) {
    const r = net.stations.map((s, i) => {
      if (isDelay(s)) return s.demand;
      const pi = p[i];
      if (!pi) return s.demand * (1 + q[i]);
      let acc = 0;
      for (let j = 1; j <= n; j++) acc += ((j * s.demand) / Math.min(j, s.servers)) * (pi[j - 1] ?? 0);
      return acc;
    });
    const rsum = r.reduce((a, v) => a + v, 0);
    const x = n / (net.think + rsum);
    for (let i = 0; i < k; i++) {
      q[i] = x * r[i];
      const s = net.stations[i];
      const pi = p[i];
      if (pi) {
        const next = new Array<number>(n + 1).fill(0);
        let sum = 0;
        for (let j = 1; j <= n; j++) {
          next[j] = ((x * s.demand) / Math.min(j, s.servers)) * (pi[j - 1] ?? 0);
          sum += next[j];
        }
        next[0] = Math.max(0, 1 - sum);
        p[i] = next;
      }
    }
    const u = net.stations.map((s) => (isDelay(s) ? 0 : (x * s.demand) / s.servers));
    out.push({ n, x, r: rsum, q: q.slice(), u });
  }
  return out;
}
