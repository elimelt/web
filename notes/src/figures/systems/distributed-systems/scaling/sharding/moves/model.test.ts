import assert from "node:assert/strict";
import { test } from "node:test";
import costs from "../../../../../../../content/systems/distributed-systems/scaling/sharding-experiments/move-costs.json" with { type: "json" };
import { KEYS, MOST, moved, least, share } from "./model.ts";

test("the formula agrees with counting remainders", () => {
  for (let n = 1; n <= MOST; n++) {
    for (let m = 1; m <= MOST; m++) {
      const all = 27720; // a multiple of every count up to 12
      let changed = 0;
      for (let h = 0; h < all; h++) if (h % n !== h % m) changed++;
      assert.ok(Math.abs(changed / all - share(n, m)) < 1e-12, `${n} to ${m}`);
    }
  }
});

test("the trace's keys follow it within half a point", () => {
  for (let n = 1; n <= MOST; n++) for (let m = 1; m <= MOST; m++) assert.ok(Math.abs(moved(n, m) / KEYS - share(n, m)) < 0.005, `${n} to ${m}`);
});

test("only multiples reach the least", () => {
  for (let n = 1; n <= MOST; n++) {
    for (let m = n + 1; m <= MOST; m++) assert.equal(Math.abs(share(n, m) - (1 - n / m)) < 1e-9, m % n === 0, `${n} to ${m}`);
  }
  assert.equal(moved(4, 5), 114873);
  assert.equal(least(4, 5), 28708);
});

test("the misses after the change, as the text gives them", () => {
  const share10 = (o: { requests: number; misses: number }) => Math.round((100 * o.misses) / o.requests);
  assert.equal(share10(costs.cold["fifth joins"][10]), 28);
  assert.equal(share10(costs.cold["four stay"][10]), 13);
});
