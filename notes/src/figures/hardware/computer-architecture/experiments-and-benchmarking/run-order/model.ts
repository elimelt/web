// A session of timed runs on a machine whose speed changes. Run k takes
// machine(k) if it is version A, and 1.02 times less if it is B. A
// simulation: the three machines are made up.

export const TRUE_SPEEDUP = 1.02;
export const MAX_RUNS = 40;

export const MACHINES = {
  settles: { name: "slows, then settles", time: (k: number) => 1 + 0.12 * (1 - Math.exp(-k / 8)) },
  steady: { name: "slows steadily", time: (k: number) => 1 + 0.003 * k },
  stumbles: { name: "stumbles on every fourth run", time: (k: number) => (k % 4 === 0 ? 1.1 : 1) },
} as const;
export type Machine = keyof typeof MACHINES;

/** Keeps the As and Bs of whatever was typed, up to 40 of them. */
export const clean = (text: string): string => text.toUpperCase().replace(/[^AB]/g, "").slice(0, MAX_RUNS);

export const runTime = (machine: Machine, version: string, k: number): number => MACHINES[machine].time(k) / (version === "B" ? TRUE_SPEEDUP : 1);

export interface Session {
  times: number[];
  /** Mean times, NaN for a version that never ran. */
  a: number;
  b: number;
  /** How much faster B looks: 0.02 is 2%. */
  speedup: number;
}

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

export function session(order: string, machine: Machine): Session {
  const times = [...order].map((v, k) => runTime(machine, v, k));
  const a = mean(times.filter((_, k) => order[k] === "A"));
  const b = mean(times.filter((_, k) => order[k] === "B"));
  return { times, a, b, speedup: a / b - 1 };
}

export function shuffle(order: string, random: () => number): string {
  const v = [...order];
  for (let i = v.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [v[i], v[j]] = [v[j], v[i]];
  }
  return v.join("");
}
