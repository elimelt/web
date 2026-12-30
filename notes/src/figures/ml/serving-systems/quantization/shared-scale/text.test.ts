import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const note = new URL("../../../../../../content/ml/serving-systems/quantization", import.meta.url);
const text = readFileSync(`${note.pathname}.mdx`, "utf8");
const results = JSON.parse(readFileSync(`${note.pathname}/results.json`, "utf8"));

// Bits a weight: a 16-bit scale and a zero point of the format's own size for every block.
const ROWS: [number, number | string, string, boolean][] = [
  [4, "tensor", "the whole matrix", true],
  [4, "channel", "the weights of one output", false],
  [4, 128, "128 weights", false],
  [4, 32, "32 weights", false],
  [3, 16, "16 weights", false],
];

test("the table of weights prints the stored results", () => {
  const runs = [...results.weights.runs, ...results.blocks.runs];
  for (const [bits, gran, shared, sym] of ROWS) {
    const pct = runs.find((r) => r.bits === bits && r.gran === gran && r.sym === sym).eval.dppl_pct;
    const rise = pct > 1000 ? (Math.round(pct / 100) * 100).toLocaleString("en-US") : pct.toFixed(1);
    const size = (bits + (typeof gran === "number" ? (16 + bits) / gran : 0)).toFixed(1);
    assert.ok(text.includes(`| INT${bits} | ${shared} | ${size} | +${rise}% |`), `INT${bits} ${shared} ${size} ${rise}`);
  }
});

test("the table of inputs prints the stored results", () => {
  const run = (want: object) => results.w8a8.runs.find((r: Record<string, unknown>) => Object.entries(want).every(([k, v]) => r[k] === v)).eval;
  assert.ok(text.includes(`| nothing | +${run({ label: "int8", act: "tensor" }).dppl_pct.toFixed(0)}% |`));
  assert.ok(text.includes(`| one more product per output | +${run({ label: "int8", act: "token" }).dppl_pct.toFixed(2)}% |`));
  assert.ok(text.includes(`| sample text, coarser weights | +${run({ label: "smoothquant", act: "token", alpha: 0.5, seed: 0 }).dppl_pct.toFixed(2)}% |`));
  assert.ok(text.includes(`| precision, a chip that multiplies FP8 | +${run({ label: "fp8-e4m3" }).dppl_pct.toFixed(2)}% |`));
  assert.equal(run({ label: "int8", act: "tensor" }).ppl.toFixed(0), "34");
});
