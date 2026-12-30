// Jobs present at c servers with one line: random arrivals, exponential
// service. A run counts how long each number of jobs lasted and how often the
// count went up or down across each line between two numbers.

export const ROWS = 14; // 0 to 12, and 13 or more

export function random(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Run {
  /** Share of time with n jobs present; the last row holds all that is higher. */
  share: number[];
  up: number[];
  down: number[];
  mean: number;
  /** The last steps of the run: from time t on, n jobs are present. Time counts mean arrivals. */
  tail: { t: number; n: number }[];
  end: number;
}

export function simulate(load: number, servers: number, arrivals: number, seed: number, keep = 90): Run {
  const r = random(seed);
  const time = new Float64Array(ROWS);
  const up = new Array<number>(ROWS).fill(0);
  const down = new Array<number>(ROWS).fill(0);
  const ts = new Float64Array(keep);
  const ns = new Int32Array(keep);
  // One arrival per unit of time on average; a job's service takes load * servers.
  const mu = 1 / (load * servers);
  let n = 0, t = 0, area = 0, came = 0, steps = 1;
  while (came < arrivals) {
    const leave = Math.min(n, servers) * mu;
    const dt = -Math.log(1 - r()) / (1 + leave);
    time[Math.min(n, ROWS - 1)] += dt;
    area += n * dt;
    t += dt;
    if (r() * (1 + leave) < 1) {
      if (n < ROWS) up[n]++;
      n++;
      came++;
    } else {
      n--;
      if (n < ROWS) down[n]++;
    }
    ts[steps % keep] = t;
    ns[steps % keep] = n;
    steps++;
  }
  const kept = Math.min(steps, keep);
  const tail = Array.from({ length: kept }, (_, k) => {
    const i = (steps - kept + k) % keep;
    return { t: ts[i], n: ns[i] };
  });
  return { share: [...time].map((v) => v / t), up, down, mean: area / t, tail, end: t };
}

/** Shares of time from the balance across each line: load[n+1] = load[n] * a / min(n+1, c). */
export function exact(load: number, servers: number): { share: number[]; mean: number; waits: number } {
  const a = load * servers;
  const weight = [1];
  for (let n = 1; n <= 4000; n++) weight.push((weight[n - 1] * a) / Math.min(n, servers));
  const total = weight.reduce((s, w) => s + w, 0);
  const p = weight.map((w) => w / total);
  return {
    share: Array.from({ length: ROWS }, (_, n) => (n < ROWS - 1 ? p[n] : p.slice(n).reduce((s, v) => s + v, 0))),
    mean: p.reduce((s, v, n) => s + n * v, 0),
    waits: p.slice(servers).reduce((s, v) => s + v, 0),
  };
}

export const LOADS = [0.5, 0.6, 0.7, 0.8, 0.9, 0.95];
export const LENGTHS = [1000, 10000, 100000, 1000000];
export interface State { load: number; servers: number; length: number; line: number }
export const START: State = { load: 0.9, servers: 1, length: 1000, line: 3 };
export const SEED = 5;
