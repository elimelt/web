// Stride as in share.py: tasks A and B share a processor, and D joins later
// with a first due date the reader chooses.

export interface Task {
  name: string;
  tickets: number;
}
export const TASKS: Task[] = [
  { name: "A", tickets: 2 },
  { name: "B", tickets: 1 },
  { name: "D", tickets: 3 },
];
export const JOINS = 30;
export const TURNS = 90;
/** What the clock says when D joins: 1 / (2 + 1) per turn. */
export const NOW = JOINS / 3;
/** Due dates are kept in sixths, so they stay whole numbers. */
export const UNIT = 6;
export const LATEST = 16 * UNIT;

export interface Run {
  ran: number[];
  /** For each task, the longest stretch without a turn from D's arrival on: first turn and length. */
  gap: { from: number; length: number }[];
}

/** `first`: when D's first turn is due, in sixths. */
export function run(first: number): Run {
  const due = [UNIT / 2, UNIT];
  const ran: number[] = [];
  for (let k = 0; k < TURNS; k++) {
    if (k === JOINS) due.push(first);
    let pick = 0;
    for (let i = 1; i < due.length; i++) if (due[i] < due[pick]) pick = i;
    due[pick] += UNIT / TASKS[pick].tickets;
    ran.push(pick);
  }
  const gap = TASKS.map((_, i) => {
    let best = { from: JOINS, length: 0 };
    let from = JOINS;
    for (let k = JOINS; k <= TURNS; k++) {
      if (k < TURNS && ran[k] !== i) continue;
      if (k - from > best.length) best = { from, length: k - from };
      from = k + 1;
    }
    return best;
  });
  return { ran, gap };
}
/** The rule: one stride after now. */
export const RULE = (NOW + 1 / 3) * UNIT;
