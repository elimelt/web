import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./runs.json" with { type: "json" };
import { SIZES, WIDTH, at, cell } from "./render.ts";

test("every estimate lies on the drawing", () => {
  for (const k of SIZES) for (const s of ["all", "mobile", "one"] as const) for (const t of ["plain", "weighted"] as const) {
    const { runs, low, high } = cell(k, s, t);
    assert.equal(runs.length, 200);
    for (const e of runs) assert.ok(at(e) >= 0 && at(e) <= WIDTH, `${e}`);
    // The range is over 2,000 samples, the first 200 of them drawn.
    const inside = runs.filter((e) => e >= low && e <= high).length;
    assert.ok(inside >= 168 && inside <= 192, `${k} ${s} ${t} ${inside}`);
  }
});

test("what the text says of them", () => {
  const wide = (k: "100" | "400" | "1000", s: "all" | "mobile" | "one", t: "plain" | "weighted") => data[k][s][t].high / data[k][s][t].low;
  for (const k of SIZES) {
    assert.ok(wide(k, "all", "plain") > 2 * wide(k, "all", "weighted"));
    assert.ok(wide(k, "one", "plain") < wide(k, "one", "weighted"));
  }
});
