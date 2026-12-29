// The same decision without knowing how long the home core stays busy: leave
// the memory at home for `wait` seconds, then copy it over.

import { type Terms, awayRate, copyCost } from "../lost/model.ts";

/** Lost by the rule when the core turns out to be busy for L seconds. */
export const ruleLoses = (t: Terms, wait: number, L: number): number =>
  L < wait ? awayRate(t) * L : awayRate(t) * wait + copyCost(t);

/** Lost by someone who knew L. */
export const knowingLoses = (t: Terms, L: number): number => Math.min(awayRate(t) * L, copyCost(t));

/** The largest ratio of the two over every L: the core frees up just as the copy is paid for. */
export const worst = (t: Terms, wait: number): number =>
  wait <= 0 ? Infinity : ruleLoses(t, wait, wait) / knowingLoses(t, wait);

/**
 * After a pass in which a thread that uses its memory alone found all of it
 * remote, update_task_scan_period() doubles the period (local + shared == 0).
 */
export const secondPass = (gb: number): number => 2 * scanPass(gb);

/**
 * Fastest pass of Linux's NUMA scan over this much memory, in seconds.
 * task_nr_scan_windows() and task_scan_min() in kernel/sched/fair.c, v6.18,
 * with the default scan size of 256 MB and shortest period of 1000 ms.
 */
export function scanPass(gb: number): number {
  const windows = Math.max(1, Math.ceil((gb * 1024) / 256));
  const floor = Math.floor(1000 / Math.floor(2560 / 256));
  return (windows * Math.max(floor, Math.floor(1000 / windows))) / 1000;
}
