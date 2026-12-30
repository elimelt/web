import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FIRST, START, STEPS, cause, check, culprit, next, permutations, type Step } from "./model.ts";

const reference: Record<string, number | null> = JSON.parse(
  readFileSync(new URL("../../../../../../../content/systems/operating-systems/memory/tlb-experiments/unmap_orders.json", import.meta.url), "utf8"),
);
const all = permutations(STEPS);
const order = (s: string) => s.split(" ") as Step[];

test("all 120 orders agree with unmap_orders.py, verdict and length", () => {
  assert.equal(all.length, 120);
  for (const o of all) {
    const v = check(o);
    assert.equal(v.safe ? null : v.run.length, reference[o.join(" ")], o.join(" "));
  }
});

test("safe means: clear first, wait for the interrupt sent, free last", () => {
  for (const o of all) {
    const at = (s: Step) => o.indexOf(s);
    const rule = at("clear") === 0 && at("send") < at("wait") && at("free") === 4;
    assert.equal(check(o).safe, rule, o.join(" "));
  }
  assert.equal(all.filter((o) => check(o).safe).length, 3);
});

test("every run shown can happen, one event after another", () => {
  for (const o of all) {
    const { safe, run } = check(o);
    let s = START;
    for (const e of run) {
      if (e.act === "use") {
        assert.deepEqual(e.after, s);
        if (safe) assert.ok(!s.reused && s.copy1);
        continue;
      }
      assert.ok(next(s, o).some((x) => x.core === e.core && x.act === e.act && JSON.stringify(x.after) === JSON.stringify(e.after)));
      s = e.after;
    }
    if (safe) assert.equal(s.done, 5);
    else assert.equal(culprit(s), run[run.length - 1].core);
  }
});

test("what the text says about single orders", () => {
  const why = (s: string) => {
    const v = check(order(s));
    return v.safe ? "safe" : cause(v.run);
  };
  assert.ok(check(FIRST).safe);
  assert.equal(why("clear flush free send wait"), "never told");
  assert.equal(why("clear flush send free wait"), "not answered");
  assert.equal(why("flush send wait clear free"), "reloaded");
  assert.equal(why("clear send wait free flush"), "own copy");
  assert.equal(why("flush send wait free clear"), "entry left");
  assert.equal(why("clear flush send wait free"), "safe");
  assert.equal(why("clear send wait flush free"), "safe");
  assert.equal(why("clear send flush wait free"), "safe");
});
