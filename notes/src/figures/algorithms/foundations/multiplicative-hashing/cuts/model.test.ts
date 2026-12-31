import assert from "node:assert/strict";
import { test } from "node:test";
import { GOLDEN, PI, rows } from "./model.ts";
import { LAST } from "./render.ts";

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test("every key falls into a gap that was shaded in the row above", () => {
  for (const a of [GOLDEN, PI]) {
    const all = rows(a, LAST);
    for (let k = 1; k <= LAST; k++) {
      const cut = all[k - 1].gaps.find((g) => all[k].at > g.from && all[k].at < g.from + g.length);
      assert.ok(cut?.longest, `${a}, key ${k}`);
      assert.ok(near(all[k].gaps.reduce((s, g) => s + g.length, 0), 1));
    }
  }
});

test("at most three lengths, and with the golden ratio none 2.62 times another", () => {
  for (const a of [GOLDEN, PI]) {
    for (const { gaps } of rows(a, 200)) {
      const lengths = gaps.map((g) => g.length).sort((x, y) => x - y);
      assert.ok(lengths.filter((x, i) => !i || !near(x, lengths[i - 1])).length <= 3);
      if (a === GOLDEN) assert.ok(lengths.at(-1)! / lengths[0] < 2.6181);
    }
  }
});

test("0.1416: seven equal pieces off one gap, then keys right beside them", () => {
  const seven = rows(PI, 7)[7].gaps;
  assert.equal(seven.filter((g) => near(g.length, PI)).length, 7);
  assert.ok(rows(PI, 6)[6].gaps.filter((g) => g.longest).length === 1);
  assert.ok(near(Math.min(...rows(PI, 12)[12].gaps.map((g) => g.length)), 1 - 7 * PI));
});
