// What the figure shows, read from data.json: a simulation of 16 MiB of
// memory in which gcc sits idle while xz runs. make_lunch.py in the note's
// experiments wrote the data; simulate.ts is a second implementation that
// the test holds against it.

import data from "./data.json" with { type: "json" };

export type Rule = "oldest" | "reuse" | "trim" | "lists";
export const RULES: { id: Rule; label: string }[] = [
  { id: "oldest", label: "oldest pages first, from either program" },
  { id: "reuse", label: "xz’s pages reused first" },
  { id: "trim", label: "xz’s pages trimmed first" },
  { id: "lists", label: "xz’s pages trimmed and reused first" },
];

export const FRAMES = data.frames;
export const PAGES = data.pages;
/** gcc's pages in use, waiting and lost; xz's in use and waiting; frames nobody has. */
export type Step = [number, number, number, number, number, number];
export const steps = (rule: Rule): Step[] => data.rules[rule].steps as Step[];
/** Hard faults of xz over its whole run. */
export const jobReads = (rule: Rule): number => data.rules[rule].job[1];
/** The most pages of xz that are on the lists after any step. */
export const jobWaits = (rule: Rule): number => Math.max(...steps(rule).map((s) => s[4]));
export const LAST = steps("oldest").length - 1;

/** The tallest the lost pages get, under any rule, so one scale serves all. */
export const DEEPEST = Math.max(...RULES.flatMap((r) => steps(r.id).map((s) => s[2])));
