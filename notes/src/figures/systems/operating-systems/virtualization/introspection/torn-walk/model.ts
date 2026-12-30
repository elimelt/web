// The end of one recorded walk: at each step, which process the walk was at
// and which of the loops' programs were really on the list.

import runs from "../../../../../../../content/systems/operating-systems/virtualization/introspection-experiments/torn.json" with { type: "json" };

export interface Step {
  ms: number;
  at: number;
  /** The programs on the whole list, read with the guest paused, just after the walk had read `at`. */
  there: number[];
}

export const WALK = runs[0].walks[0];

export function lastSteps(n: number): Step[] {
  const all = WALK.order.map((at, i) => ({ ms: WALK.moments[i][0] as number, at, there: WALK.moments[i][1] as number[] }));
  return all.slice(-n);
}

export type Count = readonly [bad: number, of: number];
const sum = (kinds: string[]): Count =>
  runs.flatMap((r) => kinds.map((k) => (r.counts as Record<string, number[]>)[k])).reduce<Count>((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]);

export const COUNTS = { slowed: sum(["slowed", "slowed, no pauses"]), full: sum(["full speed"]), paused: sum(["paused"]) };
