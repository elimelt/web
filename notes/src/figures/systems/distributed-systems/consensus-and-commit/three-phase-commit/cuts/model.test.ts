import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PHASES, SIDES, moments, split, waits, type Proto } from "./model.ts";

const dir = "../../../../../../../content/systems/distributed-systems/consensus-and-commit/non-blocking-two-phase-commit-experiments/";
const want: { [p in Proto]: [string, string][][] } = JSON.parse(readFileSync(new URL(dir + "cuts.json", import.meta.url), "utf8"));
const PROTOS: Proto[] = ["2pc", "3pc", "paxos"];

test("every cell agrees with cuts.py", () => {
  for (const p of PROTOS) assert.deepEqual(moments(p).map((m) => m.cuts.map((c) => c.map((s) => s.outcome))), want[p]);
});

test("claims in the text", () => {
  const tally = Object.fromEntries(PROTOS.map((p) => {
    const cells = moments(p).flatMap((m) => m.cuts);
    return [p, [cells.length, cells.filter(split).length, cells.filter(waits).length]];
  }));
  assert.deepEqual(tally, { "2pc": [70, 0, 36], "3pc": [112, 15, 0], paxos: [112, 0, 78] });
  // The cost table: one column for each message, one phase for each delay.
  assert.deepEqual(PROTOS.map((p) => [PHASES[p].length, moments(p).length - 1]), [[3, 9], [5, 15], [4, 15]]);
  for (const p of PROTOS) {
    // The larger side always finishes under Paxos Commit.
    if (p === "paxos") for (const m of moments(p)) m.cuts.forEach(([k, rest], i) => assert.notEqual((SIDES[i].length > 2 ? k : rest).outcome, "wait"));
    const all = moments(p);
    for (let i = 1; i < all.length; i++) {
      all[i].cuts.forEach(([k, rest], row) => {
        const before = all[i - 1].cuts[row];
        const changed = [k.outcome !== before[0].outcome, rest.outcome !== before[1].outcome];
        // One delivery never changes both sides.
        assert.ok(!(changed[0] && changed[1]), `${p} ${i} ${SIDES[row]}`);
        // And a side changes only when something reaches it from across the cut.
        const { from, to } = all[i].last!;
        const across = SIDES[row].includes(from) !== SIDES[row].includes(to);
        if (changed[0]) assert.ok(across && SIDES[row].includes(to), `${p} ${i} ${SIDES[row]}`);
        if (changed[1]) assert.ok(across && !SIDES[row].includes(to), `${p} ${i} ${SIDES[row]}`);
      });
    }
  }
});
