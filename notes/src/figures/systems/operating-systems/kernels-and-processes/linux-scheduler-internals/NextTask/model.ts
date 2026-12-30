// Eight consecutive choices of the Linux 6.18 fair scheduler among three tasks
// of equal weight, recorded by picklog.c and exported by export_picks.py.
// Times are ms of virtual time from V at the first choice.
import data from "./picks.json" with { type: "json" };

export type Name = "build" | "encode" | "editor";
export interface Pick {
  V: number;
  run: Name;
  woke: boolean;
  /** CPU time the chosen task then used, ms. */
  ran: number;
  /** How that turn ended: it slept, a sleeper woke, its request was used up, or another process cut in. */
  end: "slept" | "woke" | "used" | "cut";
  tasks: Partial<Record<Name, [v: number, deadline: number]>>;
}
export const PICKS = data as unknown as Pick[];
export const NAMES: Name[] = ["editor", "encode", "build"];
/** The slice each requests, ms. */
export const SLICE: Record<Name, number> = { editor: 0.5, encode: 2.1, build: 8 };

const queued = (p: Pick): Name[] => NAMES.filter((n) => p.tasks[n]);
export const eligible = (p: Pick, n: Name): boolean => p.tasks[n]![0] <= p.V;
const least = (p: Pick, names: Name[], i: 0 | 1): Name => names.reduce((a, b) => (p.tasks[b]![i] < p.tasks[a]![i] ? b : a));

/** The rule: of the eligible tasks, the one with the earliest deadline. */
export const rule = (p: Pick): Name => least(p, queued(p).filter((n) => eligible(p, n)), 1);
/** Two simpler rules to compare with. */
export const furthestBehind = (p: Pick): Name => least(p, queued(p), 0);
export const dueFirst = (p: Pick): Name => least(p, queued(p), 1);

const ms = (x: number): string => Math.abs(x).toFixed(2);

/** Why the rule picks the task that ran. */
export function why(p: Pick): string {
  const run = called(p.run);
  const owed = queued(p).filter((n) => eligible(p, n));
  const first = dueFirst(p);
  const ahead = eligible(p, first) ? "" : ` ${cap(called(first))} has the earliest deadline but is ahead of its share.`;
  if (owed.length === 1) return `The kernel ran ${run}, the only eligible task.${ahead}`;
  const later = owed.filter((n) => n !== p.run);
  return `The kernel ran ${run}. ${cap(later.map(called).join(" and "))} ${later.length > 1 ? "are" : "is"} also eligible but ${later.length > 1 ? "have later deadlines" : "has a later deadline"}.${ahead}`;
}

const ENDS = {
  slept: "then went to sleep",
  woke: "until the editor woke up",
  cut: "until another process took the CPU",
};
/** How the turn ended. */
export function turn(p: Pick): string {
  const ran = `${cap(called(p.run))} ran for ${ms(p.ran)} ms`;
  if (p.end !== "used") return `${ran}${p.end === "slept" ? " and" : ","} ${ENDS[p.end]}.`;
  const [v, deadline] = p.tasks[p.run]!;
  const left = deadline - v;
  // V moves too, by the time given out over the number of tasks.
  const ahead = deadline > p.V + left / queued(p).length;
  if (ahead) return `${ran}. Its request was for ${SLICE[p.run]} ms, but the kernel detected the end only at a clock tick.`;
  if (left < SLICE[p.run] / 2) return `${ran}, across the end of one request and most of the next.`;
  return `${ran}: after the first ${SLICE[p.run]} ms it was still eligible, so it continued.`;
}

const called = (n: Name): string => (n === "editor" ? "the editor" : n);
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);

export const LO = -0.4;
export const HI = 5.8;
/** One scale for all eight choices, in percent of the track. */
export const at = (x: number): number => ((x - LO) / (HI - LO)) * 100;
