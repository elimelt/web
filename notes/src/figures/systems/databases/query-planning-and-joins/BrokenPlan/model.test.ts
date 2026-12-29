import assert from "node:assert/strict";
import { test } from "node:test";
import { OPENING, all, method, off, plan, type State } from "./model.ts";

test("every state has a recorded plan, and all give the same answer", () => {
  assert.equal(all().length, 16);
  for (const b of [true, false]) for (const c of [true, false]) for (const d of [true, false]) for (const e of [true, false]) {
    const p = plan({ currency: b, language: c, index: d, stats: e });
    assert.equal(p.lines[0].actual, 198);
    assert.equal(p.lines.length, 3);
  }
});

test("rows read add up from the lines: 100,000 customers, a million orders", () => {
  for (const [k, p] of all()) {
    const o = p.lines.find((l) => l.table === "orders")!;
    const looksUp = o.step !== "Seq Scan";
    assert.equal(p.read, 100_000 + (looksUp ? 10 : 1_000_000) * o.loops, k);
  }
});

test("the claims in the text", () => {
  const bad = plan(OPENING);
  assert.equal(method(bad), "nested loop");
  assert.equal(bad.read, 2_000_100_000);
  const c = bad.lines.find((l) => l.table === "customers")!;
  assert.deepEqual([c.guess, c.actual, off(c).times], [1, 2000, 2000]);
  for (const one of [{ currency: false }, { language: false }, { stats: true }]) {
    const p = plan({ ...OPENING, ...one });
    assert.equal(method(p), "hash join");
    assert.equal(p.read, 1_100_000);
  }
  assert.equal(plan({ ...OPENING, index: true }).read, 120_000);
  // Both repairs together: nine times the rows of the index alone.
  assert.equal(plan({ ...OPENING, index: true, stats: true }).read, 1_100_000);
  const guess = (s: Partial<State>) => plan({ ...OPENING, ...s }).lines.find((l) => l.table === "customers")!.guess;
  assert.equal(guess({ currency: false }), 42);
  assert.equal(guess({ stats: true }), 2057);
  // Without repeated conditions the statistics object changes nothing.
  assert.equal(guess({ currency: false, language: false }), guess({ stats: true }));
});
