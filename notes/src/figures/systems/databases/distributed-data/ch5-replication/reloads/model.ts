// One person's session: a post, then four page loads, each answered by the
// machine the reader picks. A session has a floor, the furthest position it
// has written or been shown; an answer from below it takes messages away.

import { type Machine, THREAD, YOURS, position, reaches } from "../thread.ts";

/** Seconds after the post at which each page is asked for, if the one before has come. */
export const PLAN = [0.1, 2.5, 5, 8];
/** The least time between seeing one page and asking for the next. */
const PAUSE = 1;

export interface Load {
  machine: Machine;
  asked: number;
  answered: number;
  /** Entries on the leader when the page was asked for. */
  written: number;
  /** The furthest position this session had written or been shown before. */
  floor: number;
  /** The position the answer comes from. */
  read: number;
  /** Positions seen before and missing now. */
  missing: number[];
}

export function session(picks: Machine[], carry: boolean): Load[] {
  let floor = YOURS;
  let free = 0;
  return picks.map((machine, i) => {
    const asked = Math.max(PLAN[i], free);
    // A machine that is told the floor answers once it has got there.
    const answered = carry ? Math.max(asked, reaches(machine, floor)) : asked;
    const read = position(machine, answered);
    const missing = Array.from({ length: Math.max(0, floor - read) }, (_, k) => read + 1 + k);
    const load = { machine, asked, answered, written: position("leader", answered), floor, read, missing };
    floor = Math.max(floor, read);
    free = answered + PAUSE;
    return load;
  });
}

export const OPENING: Machine[] = ["near", "near", "far", "leader"];

export const last = (n: number): string => THREAD[n - 1].text;
