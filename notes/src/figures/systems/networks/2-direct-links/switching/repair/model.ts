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
  /** The message S3 keeps for port 3, the port that gets blocked. */
  kept: string;
}

/** A message as the note writes it: the root, the distance to it, the sender. */
export const message = (root: number, away: number, by: number): string => `S${root}, ${away}, S${by}`;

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
  const [r, cost, by] = now["holds s3p3"].split(" ");
  return { port, root, away, kept: message(Number(r[1]), Number(cost), Number(by[1])) };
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
      { at: 0, time: "0 s", said: "The cable is plugged in. Its two ports listen and carry no frames yet." },
      { at: shut, time: s(shut), said: "Port 4 now leads S3 to the root, 1 away. On port 3, S2’s message is lower than its own, so S3 blocks the port. C is cut off." },
      { at: learn, time: s(learn), said: "The new ports start to learn addresses. They still forward nothing." },
      { at: open, time: s(open), said: "The new ports open, and C is reachable again." },
    ];
  }
  if (change === "cut12") {
    const drop = when(run, "s3p3", "listening");
    const [learn, open] = [when(run, "s3p3", "learning"), when(run, "s3p3", "forwarding")];
    return [
      { at: 0, time: "0 s", said: "S2 has no other route to S1, so it announces itself to S3 as the root." },
      { at: drop / 2, time: `to ${s(drop)}`, said: "S3 keeps S2’s old message, because it is lower than the new one." },
      { at: drop, time: s(drop), said: "The old message has expired. S3 starts to open port 3, and S2 receives S1’s ID over that cable within 2 seconds." },
      { at: learn, time: s(learn), said: "Port 3 starts to learn addresses." },
      { at: open, time: s(open), said: "Port 3 opens, and B is reachable again." },
    ];
  }
  if (change === "cut13") {
    const [learn, open] = [when(run, "s3p3", "learning"), when(run, "s3p3", "forwarding")];
    return [
      { at: 0, time: "0 s", said: "S3 loses its route to the root. It has kept S2’s message on port 3, which also leads to the root, and starts to open that port at once." },
      { at: learn, time: s(learn), said: "Port 3 starts to learn addresses." },
      { at: open, time: s(open), said: "Port 3 opens, and C is reachable again." },
    ];
  }
  return [{ at: 0, time: "0 s", said: "S3 had blocked its end of this cable and forwarded nothing from it. No host is cut off." }];
}
