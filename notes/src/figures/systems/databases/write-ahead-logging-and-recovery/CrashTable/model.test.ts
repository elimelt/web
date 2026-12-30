// The model against wal.py: check_wal.py writes a digest of all 5,461 outcomes under each of the
// eight settings of the rules, computed by a separate program with its own idea of what is right.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SOUND, crash, schedules, tally } from "./model.ts";

const file = new URL("../../../../../../content/systems/databases/write-ahead-logging-experiments/check_wal.json", import.meta.url);
const reference = JSON.parse(readFileSync(file, "utf8")).rules as Record<string, { ways: number; wrong: number; digest: string }>;

for (const [bits, want] of Object.entries(reference)) {
  const [logFirst, commitFlushes, compares] = [...bits].map((b) => b === "1");
  test(`rules ${bits}: every crash ends as in wal.py`, () => {
    const h = createHash("sha256");
    let ways = 0;
    let wrong = 0;
    for (const w of schedules()) {
      const o = crash(w, { logFirst, commitFlushes, compares });
      ways++;
      wrong += Number(!o.right);
      h.update(`${w.join("")} ${o.flushed} ${o.disk.stock.n}@${o.disk.stock.lsn} ${o.disk.sold.n}@${o.disk.sold.lsn} ${o.final.stock} ${o.final.sold} ${Number(o.right)}\n`);
    }
    assert.deepEqual([ways, wrong, h.digest("hex")], [want.ways, want.wrong, want.digest]);
  });
}

test("with the rules on nothing can be lost, and each rule off has an example", () => {
  assert.deepEqual(tally(SOUND), { ways: 5461, wrong: 0, lost: 0, mixed: 0, examples: [] });
  for (const rule of ["logFirst", "commitFlushes", "compares"] as const) {
    const rules = { ...SOUND, [rule]: false };
    const t = tally(rules);
    assert.ok(t.examples.length > 0);
    for (const w of t.examples) assert.equal(crash(w, rules).right, false);
  }
});

test("a missing flush at commit only loses sales; pages before their log only mixes them", () => {
  const late = tally({ ...SOUND, commitFlushes: false });
  assert.deepEqual([late.lost, late.mixed], [1072, 0]);
  const early = tally({ ...SOUND, logFirst: false });
  assert.deepEqual([early.lost, early.mixed], [0, 1040]);
});
