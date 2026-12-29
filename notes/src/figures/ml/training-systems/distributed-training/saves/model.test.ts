import assert from "node:assert/strict";
import { test } from "node:test";
import { COSTS, EVERY, FAILURES, GAP, HORIZON, expected, expectedParts, failures, replay, shares, young } from "./model.ts";

test("pieces cover the 54 days without gaps", () => {
  for (const every of EVERY) {
    for (const cost of COSTS) {
      let t = 0;
      for (const p of replay(every, cost, failures())) {
        assert.ok(Math.abs(p.from - t) < 1e-6 && p.to > p.from);
        t = p.to;
      }
      assert.ok(Math.abs(t - HORIZON) < 1e-6);
    }
  }
});

// Minute by minute, the way the job itself would keep count.
test("shares match a job stepped through second by second", () => {
  const fails = failures().map((f) => Math.round(f * 60));
  const hit = new Set(fails);
  for (const [every, cost] of [[19, 1], [240, 1], [5, 5]]) {
    let safe = 0, since = 0, saving = 0, savedTime = 0, lost = 0;
    for (let s = 0; s < HORIZON * 60; s++) {
      if (hit.has(s)) {
        lost += since + saving;
        since = saving = 0;
      }
      if (since < every * 60) since++;
      else if (++saving === cost * 60) {
        safe += since;
        savedTime += saving;
        since = saving = 0;
      }
    }
    const got = shares(every, cost, fails.map((f) => f / 60));
    assert.ok(Math.abs(got.lost - lost / 60 / HORIZON) < 1e-9);
    assert.ok(Math.abs(got.save + got.kept - (safe + savedTime + since + saving) / 60 / HORIZON) < 1e-9);
  }
});

test("many runs average to the closed form", () => {
  for (const every of [5, 19, 60, 240]) {
    let sum = 0;
    let saving = 0;
    for (let seed = 1; seed <= 60; seed++) sum += 1 - shares(every, 1, failures(seed)).kept;
    for (let seed = 1; seed <= 60; seed++) saving += shares(every, 1, failures(seed)).save;
    assert.ok(Math.abs(saving / 60 - expectedParts(every, 1).save) < 0.006);
    assert.ok(Math.abs(sum / 60 - expected(every, 1)) < 0.006, `${every}: ${sum / 60} ${expected(every, 1)}`);
  }
});

test("Young's interval is close to the best one", () => {
  for (const cost of COSTS) {
    const best = Math.min(...Array.from({ length: 4800 }, (_, i) => expected(1 + i / 10, cost)));
    assert.ok(expected(young(cost), cost) - best < 0.002);
  }
});

test("the interruptions are Llama 3's in number", () => {
  assert.equal(failures().length, FAILURES);
  assert.equal(Math.round(GAP), 186);
});
