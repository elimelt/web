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
/** What each asks for at a time, ms. */
export const SLICE: Record<Name, number> = { editor: 0.5, encode: 2.1, build: 8 };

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
  const run = called(p.run);
  const owed = queued(p).filter((n) => eligible(p, n));
  const first = dueFirst(p);
  const said = guess === null ? `The kernel ran ${run}.` : guess === p.run ? `So did the kernel.` : `The kernel ran ${run}.`;
  if (guess && guess !== p.run && !eligible(p, guess)) {
    const rest = owed.length > 1 ? ` Of the other two, ${run} has the earlier deadline.` : "";
    return `${said} ${cap(called(guess))} is ahead of its share by ${ms(p.tasks[guess]![0] - p.V)} ms, so it has to wait${guess === first ? ", although its deadline is first" : ""}.${rest}`;
  }
  if (guess && guess !== p.run) return `${said} Both are behind, and ${run} has the earlier deadline.`;
  if (owed.length === 1) return `${said} ${cap(run)} was the only one not ahead${first !== p.run ? `, although ${called(first)} has the first deadline` : ""}.`;
  const later = owed.filter((n) => n !== p.run);
  return `${said} ${cap(later.map(called).join(" and "))} ${later.length > 1 ? "are" : "is"} behind too, with a later deadline.${!eligible(p, first) ? ` ${cap(called(first))} has the first deadline but is ahead.` : ""}`;
}

const ENDS = {
  slept: "then went to sleep",
  woke: "until the editor woke up",
  cut: "until another process on the machine cut in",
};
/** What became of the turn. */
export function turn(p: Pick): string {
  const ran = `${cap(called(p.run))} ran for ${ms(p.ran)} ms`;
  if (p.end !== "used") return `${ran}${p.end === "slept" ? " and" : ","} ${ENDS[p.end]}.`;
  const [v, deadline] = p.tasks[p.run]!;
  const left = deadline - v;
  // V moves too, by the time given out over the number of tasks.
  const ahead = deadline > p.V + left / queued(p).length;
  if (ahead) return `${ran}. It had asked for ${SLICE[p.run]}, but the kernel noticed only at a clock tick.`;
  if (left < SLICE[p.run] / 2) return `${ran}, across the end of one request and most of the next.`;
  return `${ran}: after its first ${SLICE[p.run]} it was still behind, so it went on.`;
}

const called = (n: Name): string => (n === "editor" ? "the editor" : n);
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);

export const LO = -0.4;
export const HI = 5.8;
/** One scale for all eight choices, in percent of the track. */
export const at = (x: number): number => ((x - LO) / (HI - LO)) * 100;
