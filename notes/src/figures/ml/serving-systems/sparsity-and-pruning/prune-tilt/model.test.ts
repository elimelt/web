import assert from "node:assert/strict";
import test from "node:test";
import check from "../../../../../../content/ml/serving-systems/sparsity-and-pruning/tilt-check.json" with { type: "json" };
import data from "../../../../../../content/ml/serving-systems/sparsity-and-pruning/tilt.json" with { type: "json" };
import { cut, load } from "./model.ts";
import { ends, tiltTo } from "./render.ts";

const layer = load(data);

test("the page's errors are numpy's, at every tilt and share checked", () => {
  assert.equal(layer.loud, check.loud_channel);
  for (const c of check.cases) {
    const got = cut(layer, c.degrees, c.share);
    assert.ok(Math.abs(got.off - c.off) < 1e-9, `${c.degrees} degrees, ${c.share}: ${got.off} against ${c.off}`);
    assert.equal(Boolean(got.kept[layer.loud]), c.loud_kept);
  }
});

test("0 degrees is magnitude and 45 is |w| ||x||", () => {
  for (const [degrees, score] of [
    [0, (j: number) => layer.across[j]],
    [45, (j: number) => layer.across[j] + layer.up[j]],
  ] as const) {
    const order = Array.from({ length: layer.n }, (_, j) => j).sort((a, b) => score(a) - score(b));
    const { kept } = cut(layer, degrees, 0.5);
    assert.ok(order.slice(0, 1024).every((j) => !kept[j]) && order.slice(1024).every((j) => kept[j]));
  }
});

test("the drawn cut separates what is kept from what is removed", () => {
  for (const degrees of [0, 30, 45, 90])
    for (const share of [0.05, 0.5, 0.95]) {
      const c = cut(layer, degrees, share);
      const a = (degrees * Math.PI) / 180;
      for (let j = 0; j < layer.n; j++) {
        const side = Math.cos(a) * layer.across[j] + Math.sin(a) * layer.up[j] - c.level!;
        // equal weights can fall on both sides of a cut that runs through them
        assert.ok(Math.abs(side) < 1e-9 || side > 0 === (c.kept[j] === 1));
      }
      assert.ok(ends(degrees, c.level), `${degrees}, ${share}: no line in the box`);
    }
});

test("the ends of the slider, and a knob dragged anywhere", () => {
  assert.equal(cut(layer, 0, 0).off, 0);
  assert.equal(cut(layer, 0, 1).off, 1);
  assert.equal(tiltTo(-9999, 9999), 90);
  assert.equal(tiltTo(9999, -9999), 0);
});
