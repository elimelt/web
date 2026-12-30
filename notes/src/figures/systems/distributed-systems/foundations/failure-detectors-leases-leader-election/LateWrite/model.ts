// One counter in a store, two holders of the same lock, and a write that
// arrives late. A read 5 under token 33 and will write 6. A then stalled, its
// lease ran out, and B got the lock with token 34. B reads the counter and
// writes back what it read plus one. A's write reaches the store at `place`:
// 0 before B's read, 1 between B's read and B's write, 2 after both.

/** What the store compares with the highest token it has seen. */
export type Check = "nothing" | "writes" | "both";
export const CHECKS: Check[] = ["nothing", "writes", "both"];

export interface Step {
  by: "A" | "B";
  kind: "read" | "write";
  token: number;
  /** The value read or offered. */
  value: number;
  refused: boolean;
  /** After the step. */
  highest: number;
  counter: number;
}

export interface Outcome {
  steps: Step[];
  counter: number;
  /** Additions the store said yes to. */
  accepted: number;
  /** Of those, how many the counter doesn't hold. */
  lost: number;
}

export const BEFORE = 5;

export function run(check: Check, place: number): Outcome {
  let counter = BEFORE;
  let highest = 0;
  let accepted = 0;
  const seen = { A: 0, B: 0 };
  const steps: Step[] = [];
  const order: ["A" | "B", "read" | "write"][] = [["B", "read"], ["B", "write"]];
  order.splice(place, 0, ["A", "write"]);
  for (const [by, kind] of [["A", "read"], ...order] as typeof order) {
    const token = by === "A" ? 33 : 34;
    const checked = check === "both" || (check === "writes" && kind === "write");
    const refused = checked && token < highest;
    if (checked && !refused) highest = token;
    const value = kind === "read" ? counter : seen[by] + 1;
    if (kind === "read") seen[by] = counter;
    else if (!refused) {
      counter = value;
      accepted++;
    }
    steps.push({ by, kind, token, value, refused, highest, counter });
  }
  return { steps, counter, accepted, lost: BEFORE + accepted - counter };
}
