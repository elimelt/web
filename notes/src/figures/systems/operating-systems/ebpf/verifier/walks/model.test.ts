import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SIZES, processed, walks, type Last } from "./model.ts";

const counts = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/operating-systems/ebpf/verifier-experiments/counts.json", import.meta.url), "utf8")) as Record<string, Record<string, [boolean, number]>>;
const LASTS: Last[] = ["store", "index"];

test("the dots add up to the count each kernel printed", () => {
  for (const k of SIZES)
    for (const last of LASTS)
      for (const kernel of ["6.18", "7.4"]) {
        assert.deepEqual(counts[`paths:${k}:${last}`][kernel], [true, processed(k, last)], `${k} ${last}`);
        const drawn = walks(k, last).reduce((n, w) => n + w.dots.length + (w.ring === null ? 0 : 1), 0);
        assert.equal(drawn, processed(k, last));
      }
});

test("as an index, r5 reaches the end with every value it can have", () => {
  for (const k of SIZES) {
    const seen = walks(k, "index").map((w) => w.r5).filter((r) => r !== null);
    assert.deepEqual(seen.toSorted((a, b) => a - b), Array.from({ length: 2 ** k }, (_, i) => i));
  }
});

test("the cost of the index is 7 * 2^k + 5 as far as it was recorded", () => {
  for (const k of [1, 2, 3, 4, 5, 8, 12, 16, 17]) assert.equal(counts[`paths:${k}:index`]["7.4"][1], 7 * 2 ** k + 5);
  assert.deepEqual(counts["paths:18:index"]["7.4"], [false, 1000001]);
});

test("every walk but the first leaves an earlier one", () => {
  for (const k of SIZES) for (const last of LASTS) walks(k, last).forEach((w, i) => assert.ok(i ? w.parent >= 0 && w.parent < i : w.parent === -1));
});
