import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loadLayer, nearestE4M3 } from "../shared-scale/model.ts";
import { CODES, histogram, lost, reach } from "./model.ts";

const dir = new URL("../../../../../../content/ml/serving-systems/quantization/", import.meta.url);
const json = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));
const { X } = loadLayer(json("outlier-layer.json"));
const { zeroed } = json("shared-scales.json");

test("the codes are the formats'", () => {
  assert.deepEqual(CODES["FP4 E2M1"], [0.5, 1, 1.5, 2, 3, 4, 6]);
  assert.equal(CODES["FP8 E4M3"].length, 126);
  assert.equal(CODES["FP8 E4M3"].at(-1), 448);
  assert.equal(CODES["FP8 E4M3"][0], 2 ** -9);
  for (const c of CODES["FP8 E4M3"]) assert.equal(nearestE4M3(c), c);
});

test("the share that rounds to zero agrees with numpy", () => {
  for (const [name, key] of [["INT8", "int8"], ["FP8 E4M3", "fp8"], ["INT4", "int4"], ["FP4 E2M1", "fp4"]]) {
    assert.ok(Math.abs(lost(X, name) - zeroed[key].share) < 1e-6);
    assert.ok(Math.abs(reach(name)[0] - zeroed[key].first_code) < 1e-5);
  }
});

test("the histogram counts every number of at least 0.001", () => {
  const n = X.filter((v) => Math.abs(v) >= 0.001).length;
  assert.equal(histogram(X, 72).reduce((a, b) => a + b, 0), n);
  assert.ok(n / X.length > 0.99, `${n / X.length}`);
});
