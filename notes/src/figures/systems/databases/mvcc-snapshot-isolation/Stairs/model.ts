// The versions of one row, each in use from the update that made it to the
// update that replaced it, counted in updates since the idle transaction's
// snapshot. The positions are recorded: row 3 of the run in needed.json.

import data from "./row.json" with { type: "json" };

export const NOW = data.updates;
export interface Step { from: number; to: number | null }
export const steps: Step[] = [0, ...data.row].map((from, i) => ({ from, to: data.row[i] ?? null }));

/** seen: by the idle transaction or by a new one. held: by neither, but kept. */
export type State = "seen" | "held" | "gone";

export function states(idle: number): State[] {
  return steps.map(({ from, to }) => {
    if (to === null || (from <= idle && idle < to)) return "seen";
    // PostgreSQL's whole test: was it replaced before the oldest snapshot?
    return to <= idle ? "gone" : "held";
  });
}
