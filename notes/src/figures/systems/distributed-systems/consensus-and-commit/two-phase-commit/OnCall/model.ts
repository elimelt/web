// What crash_test.py recorded on two PostgreSQL servers: the program killed
// after each line, then one of three repairs. Only the lines after which Elko
// holds a prepared transaction are drawn.

import recorded from "../../../../../../../content/systems/distributed-systems/consensus-and-commit/two-phase-commit-experiments/crashes.json" with { type: "json" };

export const REPAIRS = ["rollback", "commit", "recover"] as const;
export type Repair = (typeof REPAIRS)[number];
export const TOTAL = 100;

export interface Case {
  /** The last line of the program that ran. */
  code: string;
  decided: boolean;
  /** Crates in Reno and in Elko after each repair. */
  after: Record<Repair, [number, number]>;
}

export const cases: Case[] = recorded
  .filter((r) => r.found.elko.prepared && r.servers_killed)
  .map((r) => ({ code: r.code, decided: r.found.decided, after: { rollback: r.rollback, commit: r.commit, recover: r.recover } as Case["after"] }));
