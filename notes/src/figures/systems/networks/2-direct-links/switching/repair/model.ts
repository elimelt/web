// Recorded runs of the kernel's spanning tree on the LAN of the first figure: what
// each port did and held after one cable was plugged in or pulled out.
// runs.json is picked from the experiment's raw log by pick_runs.py.

import { SWITCHES, type End, type Sw } from "../drawing.ts";
import data from "./runs.json" with { type: "json" };

export type Change = "plug" | "cut12" | "cut13" | "cut23";
export type Pair = "AB" | "AC" | "BC";
type Gap = [number, number] | null;
export interface Run {
  cut: Record<Pair, Gap>;
  least: number;
  most: number;
  before: Record<string, string>;
  log: [number, string, string][];
}
export const RUNS = data as unknown as Record<Change, Run>;
export const PAIRS: Pair[] = ["AB", "AC", "BC"];
export const LAST = 60;

export type Port = "disabled" | "blocking" | "listening" | "learning" | "forwarding";
export interface Moment {
  port: Record<End, Port>;
  /** What each switch takes for the root, and its distance in cables. */
  root: Record<Sw, Sw>;
  away: Record<Sw, number>;
}

export function at(run: Run, t: number): Moment {
  const now = { ...run.before };
  for (const [when, key, value] of run.log) if (when <= t) now[key] = value;
  const port = {} as Moment["port"];
  const root = {} as Moment["root"];
  const away = {} as Moment["away"];
  for (const sw of SWITCHES) {
    for (const p of [3, 4] as const) port[`${sw}.${p}`] = now[`port s${sw}p${p}`] as Port;
    // A switch believes the best of what its live ports hold; on a port it speaks on, that is its own message.
    const holds = ([3, 4] as const)
      .filter((p) => port[`${sw}.${p}`] !== "disabled")
      .map((p) => now[`holds s${sw}p${p}`].split(" "))
      .map(([r, cost, by]): [Sw, number] => [Number(r[1]) as Sw, Number(cost) + (by === `s${sw}` ? 0 : 1)])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    [root[sw], away[sw]] = holds[0] ?? [sw, 0];
  }
  return { port, root, away };
}

export interface Step {
  /** The moment the drawing shows. */
  at: number;
  time: string;
  said: string;
}

const s = (t: number): string => `${t < 1 ? t.toFixed(1) : Math.round(t)} s`;

/** The first moment a port entered a state. */
const when = (run: Run, port: string, state: string): number => run.log.find(([t, key, value]) => t >= 0 && key === `port ${port}` && value === state)![0];

export function steps(change: Change): Step[] {
  const run = RUNS[change];
  if (change === "plug") {
    const [shut, learn, open] = [when(run, "s3p3", "blocking"), when(run, "s3p4", "learning"), when(run, "s3p4", "forwarding")];
    return [
      { at: 0, time: "0 s", said: "The cable goes in. Its two ports listen, and carry no frames yet." },
      { at: shut, time: s(shut), said: "S3 hears S1 itself on port 4. That beats what S2 says on port 3, so S3 blocks port 3. C is cut off." },
      { at: learn, time: s(learn), said: "The new ports begin to learn addresses. They still pass nothing on." },
      { at: open, time: s(open), said: "The new ports open, and C is back." },
    ];
  }
  if (change === "cut12") {
    const drop = when(run, "s3p3", "listening");
    const told = run.log.find(([t, key, value]) => t >= drop && key === "holds s2p4" && value.startsWith("s1"))![0];
    const [learn, open] = [when(run, "s3p3", "learning"), when(run, "s3p3", "forwarding")];
    return [
      { at: 0, time: "0 s", said: "S2 has heard of S1 on no other port. It takes itself for the root and tells S3." },
      { at: drop / 2, time: `to ${s(drop)}`, said: "S3 ignores that. The last thing it heard from S2, “S1 is the root, 1 away”, is better, and it keeps the better message." },
      { at: told, time: s(told), said: "The old message has expired. S3 starts to open port 3 and tells S2 where the root is." },
      { at: learn, time: s(learn), said: "Port 3 begins to learn addresses." },
      { at: open, time: s(open), said: "Port 3 opens, and B is back." },
    ];
  }
  if (change === "cut13") {
    const [learn, open] = [when(run, "s3p3", "learning"), when(run, "s3p3", "forwarding")];
    return [
      { at: 0, time: "0 s", said: "S3 loses its way to the root, but on port 3 it holds another: S1, 1 away from S2. It starts to open port 3 at once." },
      { at: learn, time: s(learn), said: "Port 3 begins to learn addresses." },
      { at: open, time: s(open), said: "Port 3 opens, and C is back." },
    ];
  }
  return [{ at: 0, time: "0 s", said: "Port 3 of S3 was blocked, so this cable carried nothing. No host notices." }];
}
