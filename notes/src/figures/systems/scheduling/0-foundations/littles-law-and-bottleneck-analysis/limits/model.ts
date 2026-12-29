// The closed-system limits of operational analysis, and exact mean-value
// analysis (MVA). Times in ms, throughput in requests per ms.

export interface Settings { cpu: number; io: number; ioWorkers: number; think: number; net: number }
/** servers = Infinity makes a station a pure delay, with no queue. */
export interface Station { demand: number; servers: number }
export interface Network { stations: Station[]; think: number }

/** Measured on the test server with 2 I/O workers (results.json, configs.m2.demands_ms). */
export const MEASURED: Settings = { cpu: 2.14, io: 5.14, ioWorkers: 2, think: 10.55, net: 0.12 };

export const network = (s: Settings): Network => ({
  think: s.think,
  stations: [
    { demand: s.net, servers: Infinity },
    { demand: s.cpu, servers: 1 },
    { demand: s.io, servers: s.ioWorkers },
  ],
});

export const alone = (s: Settings): number => s.cpu + s.io + s.net; // ms, a request that never waits
export const cpuCap = (s: Settings): number => 1 / s.cpu;
export const ioCap = (s: Settings): number => s.ioWorkers / s.io;
export const cap = (s: Settings): number => Math.min(cpuCap(s), ioCap(s));
export const knee = (s: Settings): number => (alone(s) + s.think) * cap(s);
export const mostX = (s: Settings, n: number): number => Math.min(n / (alone(s) + s.think), cap(s));
export const leastR = (s: Settings, n: number): number => Math.max(alone(s), n / cap(s) - s.think);

export interface Point { n: number; x: number; r: number }

/**
 * Single-server stations use R = D (1 + Q(n-1)), delays R = D, and pools the
 * load-dependent recursion of Reiser and Lavenberg (1980) over the chance
 * that j requests are at the pool.
 */
export function mva(net: Network, nmax: number): Point[] {
  const q = net.stations.map(() => 0);
  const p: number[][] = net.stations.map(() => [1]);
  const out: Point[] = [];
  for (let n = 1; n <= nmax; n++) {
    const r = net.stations.map((s, i) => {
      if (s.servers === Infinity) return s.demand;
      if (s.servers === 1) return s.demand * (1 + q[i]);
      let sum = 0;
      for (let j = 1; j <= n; j++) sum += ((j * s.demand) / Math.min(j, s.servers)) * (p[i][j - 1] ?? 0);
      return sum;
    });
    const total = r.reduce((a, v) => a + v, 0);
    const x = n / (net.think + total);
    net.stations.forEach((s, i) => {
      q[i] = x * r[i];
      const next = [0];
      for (let j = 1; j <= n; j++) next[j] = ((x * s.demand) / Math.min(j, s.servers)) * (p[i][j - 1] ?? 0);
      next[0] = Math.max(0, 1 - next.reduce((a, v) => a + v, 0));
      p[i] = next;
    });
    out.push({ n, x, r: total });
  }
  return out;
}
