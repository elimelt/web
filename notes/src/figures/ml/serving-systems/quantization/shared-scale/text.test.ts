import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const note = new URL("../../../../../../content/ml/serving-systems/quantization", import.meta.url);
const text = readFileSync(`${note.pathname}.mdx`, "utf8");
const layer = JSON.parse(readFileSync(`${note.pathname}/shared-scales.json`, "utf8"));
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
  const rise = (want: object, digits = 2) => `+${Math.abs(run(want).dppl_pct).toFixed(digits)}%`;
  const share = (e: number) => `${(e * 100).toFixed(e < 0.01 ? 1 : 0)}%`;
  const rows: [string, { quiet: number; comma: number }, string][] = [
    ["INT8, a scale per matrix", layer.methods["per matrix"], rise({ label: "int8", act: "tensor" }, 0)],
    ["INT8, a scale per token", layer.methods["per word"], rise({ label: "int8", act: "token" })],
    ["the same, rotated", layer.rotation.int8_weights, "not run"],
    ["the same, SmoothQuant", layer.methods["SmoothQuant, alpha 0.5"], rise({ label: "smoothquant", act: "token", alpha: 0.5, seed: 0 })],
    ["LLM.int8()", layer.methods["LLM.int8(), threshold 6"], rise({ label: "llm.int8", threshold: 6 })],
    ["FP8, a scale per matrix", layer.methods["FP8 per matrix"], rise({ label: "fp8-e4m3" })],
  ];
  for (const [name, e, score] of rows) assert.ok(text.includes(`| ${name} | ${share(e.quiet)} | ${share(e.comma)} | ${score} |`), `${name} ${share(e.quiet)} ${share(e.comma)} ${score}`);
  assert.equal(run({ label: "int8", act: "tensor" }).ppl.toFixed(0), "34");
  assert.equal(rise({ label: "int8-skip", skip: "ffn.wo" }), "+0.56%");
});

test("only the figure's kind of matrix gets huge inputs", () => {
  const linears = Object.entries(results["outliers-base"].linears) as [string, { absmax: number }][];
  const largest = (wo: boolean) => Math.max(...linears.filter(([n]) => n.endsWith(".ffn.wo") === wo).map(([, v]) => v.absmax));
  assert.equal(Math.round(largest(true)), 14273);
  assert.ok(largest(false) < 29);
});

test("INT4 in blocks of 128 loses every weight that meets channel 888", () => {
  const four = (times: number) => layer.weights.find((w: { bits: number; times: number }) => w.bits === 4 && w.times === times);
  assert.equal(layer.int4_block.not_zero, 0);
  assert.ok(layer.int4_block.smallest_step > 0.1);
  assert.deepEqual([four(1).comma, four(1).quiet, four(64).comma, four(64).quiet].map((e) => Math.round(e * 100)), [123, 11, 12, 11]);
  assert.equal((layer.comma["loud number's part"] / layer.comma.result).toFixed(1), "1.2");
});
