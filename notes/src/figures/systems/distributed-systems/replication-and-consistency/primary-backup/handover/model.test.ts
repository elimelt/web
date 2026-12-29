import assert from "node:assert/strict";
import { test } from "node:test";
import { SPAN, both, handover, stale, type Heir } from "./model.ts";

// An independent check: the servers as message handlers, asked ten times a second.
function ask(heir: Heir, s2: number, s3: number, alone: boolean) {
  const view: Record<string, number> = { S1: 1, S2: 1, S3: 1 };
  const members = [null, ["S1", "S2"], [heir, null]] as const;
  const forward = (to: string, v: number) => view[to] === v;
  const answers = (s: string, write: boolean): boolean => {
    const [primary, backup] = members[view[s]]!;
    if (primary !== s) return false;
    if (!write && alone) return true;
    return backup === null || forward(backup, view[s]);
  };
  let twoWrite = 0;
  let none = 0;
  let staleReads = 0;
  for (let i = 0; i < SPAN * 10; i++) {
    if (i === s2 * 10) view.S2 = 2;
    if (i === s3 * 10) view.S3 = 2;
    const oldWrites = answers("S1", true);
    const newWrites = answers(heir, true);
    if (oldWrites && newWrites) twoWrite++;
    if (!oldWrites && !newWrites) none++;
    if (answers("S1", false) && newWrites) staleReads++;
  }
  return { twoWrite, none, staleReads };
}

test("the bars are what the servers do", () => {
  for (const heir of ["S2", "S3"] as const) for (const alone of [false, true]) {
    for (let s2 = 0; s2 <= SPAN; s2 += 0.5) for (let s3 = 0; s3 <= SPAN; s3 += 0.5) {
      const h = handover(heir, { s2, s3, alone });
      const got = ask(heir, s2, s3, alone);
      assert.equal(got.twoWrite, Math.max(0, both(h)) * 10);
      assert.equal(got.none, Math.max(0, -both(h)) * 10);
      assert.equal(got.staleReads, stale(h) * 10);
      if (heir === "S2") assert.equal(both(h), 0);
    }
  }
});
