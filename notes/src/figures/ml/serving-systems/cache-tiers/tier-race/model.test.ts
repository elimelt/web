import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPUTE_ALONE, PIECES, RATIOS, bars, both, ratesAdd } from "./model.ts";
import { times } from "./render.ts";

test("every run fills the prompt once, computed from the front and loaded from the back", () => {
  for (const r of RATIOS) {
    const b = bars(r);
    assert.deepEqual(b.map((x) => x.piece).sort((p, q) => p - q), [...Array(PIECES).keys()]);
    const computed = b.filter((x) => x.who === "computed").map((x) => x.piece);
    const loaded = b.filter((x) => x.who === "loaded").map((x) => x.piece);
    assert.deepEqual(computed, computed.map((_, i) => i));
    assert.deepEqual(loaded, loaded.map((_, i) => PIECES - 1 - i));
    assert.ok(b.every((x) => x.to > x.from));
  }
});

test("what the text says: adding the rates predicts each run within 7%", () => {
  for (const r of RATIOS) {
    assert.ok(Math.abs(both(r) / ratesAdd(r) - 1) < 0.07, `${r}: ${both(r)} against ${ratesAdd(r)}`);
    assert.ok(both(r) < COMPUTE_ALONE);
  }
  assert.equal(times(1).replace(/<[^>]+>/g, ""), "Load alone 4.1 s Compute alone 4.1 s Both 2.1 s");
  assert.equal(times(0.25).replace(/<[^>]+>/g, ""), "Load alone 16.6 s Compute alone 4.1 s Both 3.2 s");
});
