import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CHANNELS, LOUD, START, WORDS, loadLayer, view, type Format } from "./model.ts";
import { readout } from "./render.ts";

const dir = new URL("../../../../../../content/ml/serving-systems/quantization/", import.meta.url);
const json = (name: string) => JSON.parse(readFileSync(new URL(name, dir), "utf8"));
const layer = loadLayer(json("outlier-layer.json"));
const ref = json("shared-scales.json");
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 2e-6, `${a} is not ${b}`);

test("every cut the sliders can make agrees with numpy, in both formats", () => {
  assert.equal(ref.tiles.length, 2 * WORDS.length * CHANNELS.length);
  for (const t of ref.tiles) {
    const v = view(layer, { words: t.words, channels: t.channels, format: t.fmt as Format, out: 0 });
    assert.equal(v.scales, t.scales);
    v.error.forEach((e, i) => near(e, t.error[i]));
  }
});

test("taking out the largest numbers agrees with numpy", () => {
  for (const r of ref.taken_out) {
    const v = view(layer, { ...START, out: r.n });
    near(v.quiet, r.quiet);
    near(v.error[LOUD[0]], r.the);
    near(v.error[LOUD[1]], r.comma);
  }
});

test("what the text says of the first state: one number is left in 22 tokens", () => {
  const v = view(layer, START);
  let left = 0;
  v.rounded.forEach((q, i) => (left += q !== 0 && !LOUD.includes(Math.floor(i / layer.N)) ? 1 : 0));
  assert.equal(left, 1);
  assert.equal(readout(v).replace(/<[^>]+>/g, ""), "1 scale, 8 bits a number. Output error: 99% on average over the 22 other tokens, 41% for “the” and 30% for the comma.");
});

test("the fewest scales that bring every word under 10%, in INT8 with every number in the grid", () => {
  let best = Infinity;
  let at = "";
  for (const words of WORDS)
    for (const channels of CHANNELS) {
      const v = view(layer, { words, channels, format: "int8", out: 0 });
      if (Math.max(...v.error) < 0.1 && v.scales < best) [best, at] = [v.scales, `${words} ${channels}`];
    }
  assert.deepEqual([best, at], [512, "24 4"]);
});

test("what is said of the eight largest: all are at the two words", () => {
  const eight = view(layer, { ...START, out: 8 }).taken;
  assert.ok(eight.every((i) => LOUD.includes(Math.floor(i / layer.N))));
  assert.deepEqual(eight.map((i) => Math.round(Math.abs(layer.X[i]))), [7784, 2164, 169, 162, 58, 43, 35, 32]);
});
