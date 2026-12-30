// A stage of sixty tasks, each on its own machine from minute 0. At one
// moment, the line, copies are started; whichever run ends first counts and
// the other is stopped. The tasks are made up by straggler-lab/stage.py.

import stage from "./stage.json" with { type: "json" };

/** GB of input, minutes the first run takes, minutes a copy would take. */
export type Task = number[];
export const TASKS: Task[] = stage.tasks;

export interface Row {
  first: number;
  end: number;
  copy: "none" | "won" | "lost";
}
export interface Outcome {
  rows: Row[];
  end: number;
  /** Machine minutes, and the same without any copy. */
  used: number;
  alone: number;
  copies: number;
  won: number;
}

/** rule 0 copies all that run at the line; otherwise only if rule * fresh < left. */
export function outcome(line: number, slowdown = 1, rule = 0, tasks = TASKS): Outcome {
  let end = 0, used = 0, alone = 0, copies = 0, won = 0;
  const rows = tasks.map(([gb, a, b]): Row => {
    const first = a * slowdown;
    const left = first - line;
    alone += first;
    if (left <= 0 || (rule > 0 && left - rule * gb * slowdown < 1e-6)) {
      end = Math.max(end, first);
      used += first;
      return { first, end: first, copy: "none" };
    }
    const wins = b * slowdown < left;
    const done = line + Math.min(left, b * slowdown);
    copies++;
    won += Number(wins);
    end = Math.max(end, done);
    used += line + 2 * (done - line);
    return { first, end: done, copy: wins ? "won" : "lost" };
  });
  return { rows, end, used, alone, copies, won };
}

export const extra = (o: Outcome): number => o.used / o.alone - 1;

export const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
