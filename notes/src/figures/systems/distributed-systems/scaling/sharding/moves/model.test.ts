import assert from "node:assert/strict";
import { test } from "node:test";
import { KEYS, MOST, copied, least, share } from "./model.ts";

test("the formula agrees with counting remainders", () => {
  for (let n = 1; n <= MOST; n++) {
    for (let m = 1; m <= MOST; m++) {
      const all = 27720; // a multiple of every count up to 12
      let moved = 0;
      for (let h = 0; h < all; h++) if (h % n !== h % m) moved++;
      assert.ok(Math.abs(moved / all - share(n, m)) < 1e-12, `${n} to ${m}`);
    }
  }
});

test("the trace's keys follow it within half a point", () => {
  for (let n = 1; n <= MOST; n++) for (let m = 1; m <= MOST; m++) assert.ok(Math.abs(copied(n, m) / KEYS - share(n, m)) < 0.005, `${n} to ${m}`);
});

test("only multiples reach the least", () => {
  for (let n = 1; n <= MOST; n++) {
    for (let m = n + 1; m <= MOST; m++) assert.equal(Math.abs(share(n, m) - (1 - n / m)) < 1e-9, m % n === 0, `${n} to ${m}`);
  }
  assert.equal(copied(4, 5), 114873);
  assert.equal(least(4, 5), 28708);
});
