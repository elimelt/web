import assert from "node:assert/strict";
import test from "node:test";
import runs from "../../../../../../content/ml/serving-systems/sparsity-and-pruning/combined.json" with { type: "json" };
import trade from "../../../../../../content/ml/serving-systems/sparsity-and-pruning/trade.json" with { type: "json" };
import { render } from "./render.ts";

const at = (points: { bits: number; rise: number }[], bits: number) => points.find((p) => p.bits === bits)!.rise;

test("what the text says of the plot", () => {
  assert.equal(at(trade.rounded, 8).toFixed(2), "0.02");
  assert.equal(at(trade.rounded, 4.25).toFixed(1), "1.1");
  assert.equal(at(trade.pruned, 9).toFixed(1), "7.1");
  assert.equal(at(trade.pruned, 4.2).toFixed(0), "143");
  assert.deepEqual([at(trade.rounded, 3.25).toFixed(1), at(trade.both, 3.25).toFixed(1)], ["4.5", "8.2"]);
  assert.deepEqual([at(trade.rounded, 2.25).toFixed(0), at(trade.both, 2.25).toFixed(0)], ["117", "78"]);
});

test("the order at each size holds in every sample, beyond its interval", () => {
  for (const seed of [0, 1, 2] as const) {
    const [, half, , quarter] = runs[`combined-${seed}`].runs;
    assert.ok(half.over_gptq!.dppl_pct_ci[0] > 0);
    assert.ok(quarter.over_gptq!.dppl_pct_ci[1] < 0);
  }
});

test("every point is drawn", () => {
  const svg = render(trade);
  assert.equal(svg.match(/<circle/g)!.length, 8);
  assert.ok(!svg.includes("NaN"));
});
