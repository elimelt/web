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
  tasks: Partial<Record<Name, [v: number, deadline: number]>>;
}
export const PICKS = data as unknown as Pick[];
export const NAMES: Name[] = ["editor", "encode", "build"];
export const SLICE: Record<Name, string> = { editor: "0.5 ms", encode: "2.1 ms", build: "8 ms" };

const queued = (p: Pick): Name[] => NAMES.filter((n) => p.tasks[n]);
export const eligible = (p: Pick, n: Name): boolean => p.tasks[n]![0] <= p.V;
const least = (p: Pick, names: Name[], i: 0 | 1): Name => names.reduce((a, b) => (p.tasks[b]![i] < p.tasks[a]![i] ? b : a));

/** The rule: of the tasks that aren't ahead, the one due first. */
export const rule = (p: Pick): Name => least(p, queued(p).filter((n) => eligible(p, n)), 1);
/** Two habits to compare with. */
export const furthestBehind = (p: Pick): Name => least(p, queued(p), 0);
export const dueFirst = (p: Pick): Name => least(p, queued(p), 1);

const ms = (x: number): string => Math.abs(x).toFixed(2);

/** What the kernel's choice shows, in a sentence or two. */
export function why(p: Pick, guess: Name | null): string {
  const run = p.run;
  const owed = queued(p).filter((n) => eligible(p, n));
  const first = dueFirst(p);
  const said = guess === null ? `The kernel ran ${run}.` : guess === run ? `So did the kernel.` : `The kernel ran ${run}.`;
  if (guess && guess !== run && !eligible(p, guess)) {
    return `${said} ${cap(guess)} is ahead of its share by ${ms(p.tasks[guess]![0] - p.V)} ms, so it has to wait${guess === first ? ", although it is due first" : ""}.`;
  }
  if (guess && guess !== run) return `${said} Both are behind, and ${run} is due sooner.`;
  if (owed.length === 1) return `${said} ${cap(run)} was the only one not ahead${first !== run ? `, although ${first} is due first` : ""}.`;
  const later = owed.filter((n) => n !== run);
  return `${said} ${cap(later.join(" and "))} ${later.length > 1 ? "are" : "is"} behind too, and due later.${!eligible(p, first) ? ` ${cap(first)} is due first but ahead.` : ""}`;
}
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);

export const LO = -0.4;
export const HI = 5.8;
/** One scale for all eight choices, in percent of the track. */
export const at = (x: number): number => ((x - LO) / (HI - LO)) * 100;
