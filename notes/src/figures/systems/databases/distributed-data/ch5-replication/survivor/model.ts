// The leader dies just after message 9, a follower is promoted, and its log
// goes on from where it stood. A browser that has seen position 9 asks
// a follower of the new leader for the page; that follower has caught up with it.

import { type Machine, THREAD, position } from "../thread.ts";

/** The leader stops at this moment, 0.3 s after accepting its last entry. */
export const CRASH = 7.3;
export const TOKEN = 9;
export type Follower = Exclude<Machine, "leader">;

/** What people write to the new leader, in order. */
export const ARRIVE = ["Nobody at the bakery", "Any news?", "Still looking", "Trying the park", "It’s getting dark"];

export interface State {
  promoted: Follower;
  /** Where the old log and the new one part. */
  shared: number;
  /** Confirmed by the old leader and in no log that counts now. */
  lost: number[];
  /** The new leader's log. */
  log: string[];
  /** Does the position alone let the request through? */
  bare: "waits" | "answers";
  /** And with the timeline it was taken on? Timeline 1 ended at `shared`. */
  dated: "refused" | "answers";
}

export function after(promoted: Follower, arrived: number): State {
  const shared = position(promoted, CRASH);
  const log = [...THREAD.slice(0, shared).map((e) => e.text), ...ARRIVE.slice(0, arrived)];
  return {
    promoted,
    shared,
    lost: THREAD.slice(shared).map((_, i) => shared + 1 + i),
    log,
    bare: log.length >= TOKEN ? "answers" : "waits",
    dated: TOKEN > shared ? "refused" : "answers",
  };
}

/** The first arrival that lets a bare position through. */
export const fooledAt = (promoted: Follower): number => ARRIVE.findIndex((_, i) => after(promoted, i + 1).bare === "answers") + 1;
