// Three jobs that are all waiting when the clock starts, run on one processor
// under three rules. Time is in whole units and switching costs nothing.

export const NAMES = ["A", "B", "C"] as const;
export const LONGEST = 10;

export type RuleId = "arrival" | "turns" | "shortest";
export const RULES: { id: RuleId; label: string }[] = [
  { id: "arrival", label: "Arrival order" },
  { id: "turns", label: "Round robin" },
  { id: "shortest", label: "Shortest job first" },
];

export interface Run {
  /** Which job has the processor in each unit of time. */
  slots: number[];
  /** When each job finishes. */
  finish: number[];
  average: number;
}

function inOrder(order: number[], lengths: number[]): number[] {
  return order.flatMap((job) => Array<number>(lengths[job]).fill(job));
}

function turns(lengths: number[]): number[] {
  const left = [...lengths];
  const slots: number[] = [];
  while (left.some((n) => n > 0)) {
    left.forEach((n, job) => {
      if (!n) return;
      slots.push(job);
      left[job]--;
    });
  }
  return slots;
}

export function run(rule: RuleId, lengths: number[]): Run {
  const jobs = lengths.map((_, i) => i);
  const slots =
    rule === "turns" ? turns(lengths)
    : inOrder(rule === "arrival" ? jobs : jobs.sort((a, b) => lengths[a] - lengths[b] || a - b), lengths);
  const finish = lengths.map((_, job) => slots.lastIndexOf(job) + 1);
  return { slots, finish, average: finish.reduce((a, b) => a + b, 0) / finish.length };
}

/** Reads "10,1,1"; anything out of range is pulled into it. */
export function parse(state: string): number[] {
  const n = state.split(",").map(Number);
  return NAMES.map((_, i) => Math.min(LONGEST, Math.max(1, Math.round(n[i]) || 1)));
}
