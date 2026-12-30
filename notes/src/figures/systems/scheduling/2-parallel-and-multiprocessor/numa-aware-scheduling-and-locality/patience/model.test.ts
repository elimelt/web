import assert from "node:assert/strict";
import { test } from "node:test";
import { breakEven } from "../lost/model.ts";
import { knowingLoses, ruleLoses, scanPass, secondPass, worst } from "./model.ts";

const terms = [{ f: 0.5, r: 1.8, gb: 8, speed: 1 }, { f: 0.2, r: 2, gb: 1, speed: 2 }];

test("no moment is worse than the one worst() names", () => {
  for (const t of terms)
    for (const w of [0.5, 3, 10, 28, 60, 120]) {
      let most = 0;
      for (let L = 0.01; L < 400; L += 0.01) most = Math.max(most, ruleLoses(t, w, L) / knowingLoses(t, L));
      assert.ok(most <= worst(t, w) + 1e-9 && most > worst(t, w) * 0.97, `${w}: ${most} ${worst(t, w)}`);
    }
});

test("copying at the break-even is the best rule, and at most doubles the loss", () => {
  for (const t of terms) {
    const b = breakEven(t);
    assert.ok(Math.abs(worst(t, b) - 2) < 1e-9);
    for (const k of [0.1, 0.5, 0.9, 1.1, 2, 5]) {
      assert.ok(worst(t, b * k) > 2);
      assert.ok(Math.abs(worst(t, b * k) - (1 + Math.max(k, 1 / k))) < 1e-9);
    }
  }
});

test("a scan pass takes a second at least, and is held to 2,560 MB a second", () => {
  assert.equal(scanPass(0.1), 1);
  assert.equal(scanPass(16), 6.4);
  assert.equal(scanPass(16) + secondPass(16), 19.200000000000003);
  for (const gb of [4, 16, 64, 100]) assert.ok(Math.abs(scanPass(gb) - (gb * 1024) / 2560) < 1e-9);
});
