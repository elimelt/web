import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX, RANGES, VARIANTS, downtimes, long, median } from "./model.ts";

test("the figure's data gives the medians and maxima of results.json", () => {
  // Median and maximum from results.json, in the order of RANGES.
  const want = {
    stock: [[448, 1753], [341, 2444], [358, 1538], [377, 2801], [353, 1642]],
    paper: [[163, 3031], [168, 2540], [181, 549], [193, 606], [245, 635]],
    prevote: [[181, 375], [185, 510], [189, 597], [203, 380], [236, 475]],
  };
  for (const [v] of VARIANTS)
    RANGES.forEach((r, i) => {
      const xs = downtimes(v, r);
      assert.equal(xs.length, 100);
      assert.deepEqual([median(xs), xs.at(-1)], want[v][i]);
      assert.ok(xs.at(-1)! < MAX);
    });
});

test("counts in the text", () => {
  assert.deepEqual(VARIANTS.map(([v]) => long(downtimes(v, "150"))), [33, 2, 0]);
  assert.deepEqual(VARIANTS.map(([v]) => long(downtimes(v, "0"))), [28, 21, 0]);
  assert.deepEqual([median(downtimes("prevote", "0")), median(downtimes("prevote", "150"))], [181, 236]);
});
