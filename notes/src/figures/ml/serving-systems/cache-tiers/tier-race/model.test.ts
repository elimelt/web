import assert from "node:assert/strict";
import { test } from "node:test";
import { CHUNKS, PIECE, PIECES, RATIOS, WHOLE, bars, both, loadAlone, ratesAdd } from "./model.ts";

test("every run fills the prompt once, computed from the front and loaded from the back", () => {
  for (const r of RATIOS) {
    let front = 0;
    let back = PIECES;
    for (const b of bars(r)) {
      assert.ok(b.to > b.from);
      if (b.who === "computed") {
        assert.equal(b.piece, front);
        assert.ok(b.count * PIECE <= 512);
        front += b.count;
      } else {
        assert.equal(b.count, 1);
        back -= 1;
        assert.equal(b.piece, back);
      }
    }
    assert.equal(front, back);
  }
});

test("what the text says", () => {
  assert.equal(PIECES * PIECE, 4096);
  assert.deepEqual([WHOLE, CHUNKS, loadAlone(1), both(1)].map((t) => t.toFixed(1)), ["7.7", "8.9", "8.9", "4.2"]);
  assert.equal(Math.round(100 * (CHUNKS / WHOLE - 1)), 16);
  assert.equal((WHOLE - both(0.25)).toFixed(1), "0.9");
  // Every run beats the plain sum of the rates, by 4 to 6%.
  for (const r of RATIOS) assert.ok(both(r) / ratesAdd(r) > 0.935 && both(r) / ratesAdd(r) < 0.965, `${r}: ${both(r) / ratesAdd(r)}`);
});
