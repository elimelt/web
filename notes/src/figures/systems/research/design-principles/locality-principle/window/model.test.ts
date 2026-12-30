import assert from "node:assert/strict";
import { test } from "node:test";
import { workingSet } from "./model.ts";
import { REFS, SHOWN, T } from "./render.ts";

test("the three windows hold what the text says", () => {
  assert.deepEqual(SHOWN.map((t) => workingSet(REFS, t, T).join("")), ["abc", "abde", "de"]);
});

test("a window agrees with counting back one reference at a time", () => {
  const refs = "abacbadedefedfefabab";
  for (let w = 1; w <= 8; w++) {
    for (let t = 1; t <= refs.length; t++) {
      const want = new Set<string>();
      for (let s = t; s > t - w && s >= 1; s--) want.add(refs[s - 1]);
      assert.deepEqual(workingSet(refs, t, w), [...want].sort());
    }
  }
});
