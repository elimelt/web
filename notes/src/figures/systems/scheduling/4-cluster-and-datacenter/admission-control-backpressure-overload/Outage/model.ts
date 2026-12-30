// The outage: 1,400 callers a second, 3,500 from second 4 to 6, two retries.
// At second 10 an operator may let fewer callers in until the backlog is
// gone, double the cores, restart the server, or any mix of these.
import { simulate, type Params } from "../sim.ts";

export const SPIKE: Partial<Params> = { rate: 1400, retries: 2, spikeAt: 4, spikeEnd: 6, spikeRate: 3500 };
export const SECONDS = 45;
export const ACT = 10;
export const STEP = 100;
export const ALL = 1400;

export interface Action {
  letIn: number;
  double: boolean;
  restart: boolean;
}

/** The runs part a second early: what the operator does still decides the fate of the latest callers. */
const PART = ACT - 1;

/** Per second from PART on: attempts, inside, in time, late, answered, turned away. */
export type Rows = number[][];
export interface Data {
  callers: number[];
  before: Rows;
  after: Record<string, Rows>;
}

export const key = (a: Action): string => `${a.letIn}${a.double ? "d" : ""}${a.restart ? "r" : ""}`;

export function run(a: Action) {
  return simulate({ ...SPIKE, duration: SECONDS, actAt: ACT, letIn: a.letIn, restart: a.restart, coresAfter: a.double ? 4 : 0 });
}

const rows = (s: ReturnType<typeof run>["seconds"]): Rows => [
  s.map((x) => x.attempts),
  s.map((x) => x.inside),
  s.map((x) => x.inTime),
  s.map((x) => x.late),
  s.map((x) => x.answered),
  s.map((x) => x.turnedAway),
];

export const actions = (): Action[] => {
  const all: Action[] = [];
  for (let letIn = 0; letIn <= ALL; letIn += STEP) for (const double of [false, true]) for (const restart of [false, true]) all.push({ letIn, double, restart });
  return all;
};

export function compute(): Data {
  const data: Data = { callers: [], before: [], after: {} };
  for (const a of actions()) {
    const { seconds } = run(a);
    data.callers = seconds.map((s) => s.callers);
    data.before = rows(seconds.slice(0, PART));
    data.after[key(a)] = rows(seconds.slice(PART));
  }
  return data;
}

export interface View {
  callers: number[];
  attempts: number[];
  firsts: number[];
  inside: number[];
  inTime: number[];
  late: number[];
  answered: number[];
  /** Callers from ACT on, and those of them who got no answer. */
  came: number;
  lost: number;
  /** First second from which at least 80% of callers are answered to the end, or -1. */
  back: number;
}

export function view(data: Data, a: Action): View {
  const after = data.after[key(a)];
  const join = (i: number) => [...data.before[i], ...after[i]];
  const [attempts, inside, inTime, late, answered, away] = [0, 1, 2, 3, 4, 5].map(join);
  const { callers } = data;
  const sum = (xs: number[]) => xs.slice(ACT).reduce((x, y) => x + y, 0);
  let back = -1;
  // The last second's callers may still be waiting when the run stops.
  for (let i = SECONDS - 2; i >= ACT && answered[i] >= 0.8 * callers[i]; i--) back = i;
  return { callers, attempts, firsts: callers.map((c, i) => c - away[i]), inside, inTime, late, answered, came: sum(callers), lost: sum(callers) - sum(answered), back };
}
