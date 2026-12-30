// Counted exits for three jobs, with one thing at a time on the other side.
// The counts are data.json, which cpu-experiments/shared.py made from the runs.

import data from "./data.json" with { type: "json" };

export const JOBS = ["clock", "turns", "sleep"] as const;
export type Job = (typeof JOBS)[number];
export const CAUSES = ["read", "send", "done", "halt", "timer", "arrive"] as const;
export type Cause = (typeof CAUSES)[number];
export type Counts = Record<Cause | "other", number>;

/** The runs: everything as usual, or with one thing moved across. */
export type Run = "usual" | "clock" | "eoi" | "wait";
export type Thing = Exclude<Run, "usual"> | "cpuid";
export const RUNS = data as Record<Run, Record<Job, Counts>>;

/** Things that the guest can reach without an exit, in the usual run. */
export const THINGS: { id: Thing; name: string; shared: boolean }[] = [
  { id: "clock", name: "reading the clock", shared: true },
  { id: "eoi", name: "marking an interrupt handled", shared: true },
  { id: "wait", name: "waiting when idle", shared: false },
  { id: "cpuid", name: "the processor’s description", shared: false },
];

export const total = (c: Counts): number => c.other + CAUSES.reduce((n, k) => n + c[k], 0);
export const MOST = Math.max(...Object.values(RUNS).flatMap((r) => JOBS.map((j) => total(r[j]))));
