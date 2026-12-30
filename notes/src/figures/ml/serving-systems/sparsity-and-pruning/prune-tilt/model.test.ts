import assert from "node:assert/strict";
import test from "node:test";
import check from "../../../../../../content/ml/serving-systems/sparsity-and-pruning/tilt-check.json" with { type: "json" };
import tilts from "../../../../../../content/ml/serving-systems/sparsity-and-pruning/tilts.json" with { type: "json" };
import data from "../../../../../../content/ml/serving-systems/sparsity-and-pruning/tilt.json" with { type: "json" };
import { cut, load } from "./model.ts";
import { ends, percent, tiltTo } from "./render.ts";

const layer = load(data);

test("the page removes the weights numpy removes, and shows the error numpy measured", () => {
  for (const c of check.cases) {
    const got = cut(layer, c.degrees);
    assert.equal(Array.from(got.kept).join(""), c.kept, `${c.degrees} degrees`);
    assert.ok(Math.abs(got.off - c.off) < 1e-3, `${c.degrees} degrees: ${got.off} against ${c.off}`);
  }
});

test("0 degrees is magnitude and 45 is |w| ||x||", () => {
  for (const [degrees, score] of [
    [0, (j: number) => layer.across[j]],
    [45, (j: number) => layer.across[j] + layer.up[j]],
  ] as const) {
    const order = Array.from({ length: layer.n }, (_, j) => j).sort((a, b) => score(a) - score(b));
    const { kept } = cut(layer, degrees);
    assert.ok(order.slice(0, layer.n / 2).every((j) => !kept[j]) && order.slice(layer.n / 2).every((j) => kept[j]));
  }
});

test("the drawn cut separates what is kept from what is removed", () => {
  for (let degrees = 0; degrees <= 90; degrees++) {
    const c = cut(layer, degrees);
    const a = (degrees * Math.PI) / 180;
    for (let j = 0; j < layer.n; j++) {
      const side = Math.cos(a) * layer.across[j] + Math.sin(a) * layer.up[j] - c.level;
      // equal weights can fall on both sides of a cut that runs through them
      assert.ok(Math.abs(side) < 1e-9 || side > 0 === (c.kept[j] === 1));
    }
    assert.ok(ends(degrees, c.level).every(Number.isFinite), `${degrees}: no line in the box`);
  }
});

test("what the text says of this output, its layer and the others", () => {
  assert.deepEqual([0, 45, 90].map((d) => percent(cut(layer, d).off)), ["24%", "19%", "47%"]);
  assert.ok(layer.off.every((v) => v >= cut(layer, 45).off - 0.005), "45 degrees is close to the best");
  assert.ok(layer.off.every((v) => v <= layer.off[90]), "the flat cut is the worst");
  const [first, second] = check.loudest_inputs;
  assert.ok(first.over_median > 20 && second.over_median > 10 && first.smaller_than > 0.8 && second.smaller_than > 0.8);
  const all = Object.values(check.matrices);
  assert.equal(all.length, 84);
  assert.ok(all.every((m) => m["45"] < m["0"] && m["45"] < m["90"]));
});

test("what the text says of the whole model", () => {
  const rise = (runs: { eval: { dppl_pct: number }; shakespeare?: { dppl_pct: number } }[], i: number, on: "eval" | "shakespeare" = "eval") => Math.round(runs[i][on]!.dppl_pct);
  assert.deepEqual(tilts.angles.runs.map((r) => r.degrees), [90, 45, 0, 60, 30]);
  assert.deepEqual([0, 1, 2].map((i) => rise(tilts.angles.runs, i)), [764, 13, 33]);
  assert.equal(Math.round(tilts.angles.runs[0].eval.ppl), 211);
  const [spared] = tilts.loud.runs;
  assert.deepEqual([spared.loud_inputs, spared.inputs, rise(tilts.loud.runs, 0)], [289, 196608, 25]);
  const [, wanda, size] = tilts.angles.runs.map((r) => r.eval.dppl_pct);
  assert.equal(((size - spared.eval.dppl_pct) / (size - wanda)).toFixed(1), "0.4");
  assert.deepEqual([0, 1].map((i) => rise(tilts.sample.runs, i, "shakespeare")), [9, 4]);
  assert.deepEqual([0, 1].map((i) => rise(tilts.sample.runs, i)), [18, 21]);
});

test("a knob dragged anywhere", () => {
  assert.equal(tiltTo(-9999, 9999), 90);
  assert.equal(tiltTo(9999, -9999), 0);
});
