// 72 setups with what ordinary commands answered in each, recorded on Linux by
// probe.c. A case hides one setup; every answer rules out those that would
// have answered differently.

import recorded from "./answers.json" with { type: "json" };

export interface Setup {
  filter: number;
  caller: string;
  dir: string;
  file: string;
  landlock: number;
}
export type Suspect = "filter" | "dir" | "name" | "mode" | "landlock";
export type Command = "cat" | "readme" | "stat_d" | "stat_f" | "status";
type Row = Setup & Record<Command, string>;

export const ROWS = recorded as Row[];
export const SUSPECTS: Suspect[] = ["filter", "dir", "name", "mode", "landlock"];
export const COMMANDS: Command[] = ["cat", "stat_d", "stat_f", "readme", "status"];

/** The first check that refuses to open d/f for reading, or null if none does. */
export function refuser(s: Setup): Suspect | null {
  const mayReadAll = s.caller !== "user";
  if (s.filter) return "filter";
  if (s.dir === "0700" && !mayReadAll) return "dir";
  if (s.file === "missing") return "name";
  if (s.file === "0600" && !mayReadAll) return "mode";
  if (s.landlock) return "landlock";
  return null;
}

/** The setup after a suspect has been dealt with. */
export function fixed(s: Setup, what: Suspect): Setup {
  if (what === "filter") return { ...s, filter: 0 };
  if (what === "dir") return { ...s, dir: "0755" };
  if (what === "name") return s.file === "missing" ? { ...s, file: "0644" } : s;
  if (what === "mode") return s.file === "missing" ? s : { ...s, file: "0644" };
  return { ...s, landlock: 0 };
}

const key = (s: Setup): string => [s.filter, s.caller, s.dir, s.file, s.landlock].join();
const at = new Map(ROWS.map((r, i) => [key(r), i]));
export const indexOf = (s: Setup): number => at.get(key(s))!;

export interface Line {
  /** A command that was tried, or a suspect that was dealt with. */
  did: Command | Suspect;
  answer: string;
}
export interface Case {
  /** The setup it began with. */
  first: number;
  truth: number;
  possible: number[];
  log: Line[];
}

export function ask(c: Case, command: Command): Case {
  const answer = ROWS[c.truth][command];
  return { ...c, possible: c.possible.filter((i) => ROWS[i][command] === answer), log: [...c.log, { did: command, answer }] };
}

export function open(truth: number): Case {
  return ask({ first: truth, truth, possible: ROWS.map((_, i) => i), log: [] }, "cat");
}

/** The case shown at first: two repairs of one message, the second still to come. */
export const started = (): Case => fix(ask(ask(open(CASES[0]), "stat_f"), "status"), "mode");

/** Deals with a suspect, guilty or not, and tries `cat d/f` again. */
export function fix(c: Case, what: Suspect): Case {
  const after = (i: number): number => indexOf(fixed(ROWS[i], what));
  const possible = [...new Set(c.possible.map(after))].sort((a, b) => a - b);
  return ask({ first: c.first, truth: after(c.truth), possible, log: [...c.log, { did: what, answer: "" }] }, "cat");
}

/** The repairs a setup needs: one for each refusal in turn. */
export function needed(setup: number): number {
  const who = refuser(ROWS[setup]);
  return who ? 1 + needed(indexOf(fixed(ROWS[setup], who))) : 0;
}

/** Who may have refused, in the setups that are left. */
export const suspects = (possible: number[]): (Suspect | null)[] => [...new Set(possible.map((i) => refuser(ROWS[i])))];

/** Who would refuse next, were the first refusal dealt with. */
export const behind = (possible: number[], first: Suspect): (Suspect | null)[] => suspects(possible.map((i) => indexOf(fixed(ROWS[i], first))));

const setup = (filter: number, caller: string, dir: string, file: string, landlock: number): number => indexOf({ filter, caller, dir, file, landlock });

export const CASES = [
  setup(0, "user", "0755", "0600", 1),
  setup(0, "user", "0700", "0600", 0),
  setup(1, "user", "0700", "missing", 0),
  setup(0, "root", "0755", "missing", 1),
];

/** A setup that refuses, each suspect equally likely. `random` gives numbers in [0, 1). */
export function another(random: () => number): number {
  const who = SUSPECTS[Math.floor(random() * SUSPECTS.length)];
  const all = ROWS.map((_, i) => i).filter((i) => refuser(ROWS[i]) === who);
  return all[Math.floor(random() * all.length)];
}
