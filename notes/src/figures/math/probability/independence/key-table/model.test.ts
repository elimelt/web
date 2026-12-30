import assert from "node:assert/strict";
import { test } from "node:test";
import { after, cipher } from "./model.ts";
import { START, render, summary, verdict } from "./render.ts";

const subsets = Array.from({ length: 15 }, (_, i) => [0, 1, 2, 3].filter((k) => ((i + 1) >> k) & 1));

test("the chances agree with counting equally likely (message, key) pairs", () => {
  for (const keys of subsets)
    for (let seen = 0; seen < 4; seen++) {
      const pairs = [0, 1, 2, 3].flatMap((m) => keys.filter((k) => cipher(m, k) === seen).map(() => m));
      after(seen, keys).forEach(([top, bottom], m) => assert.equal(top / bottom, pairs.filter((x) => x === m).length / pairs.length));
      // Every key fewer rules out one message more.
      assert.equal(after(seen, keys).filter(([top]) => top === 0).length, 4 - keys.length);
    }
});

test("words", () => {
  assert.equal(verdict(2, 0, [0, 1, 2, 3]), "1/4");
  assert.equal(verdict(2, 3, [0, 2, 3]), "ruled out");
  assert.equal(verdict(2, 2, [0]), "certain");
  assert.equal(summary(2, [0]), "Given cipher 10, only 1 of the 4 messages is possible.");
  assert.equal(render().match(/kt-hit/g)!.length, START.keys.length);
});
