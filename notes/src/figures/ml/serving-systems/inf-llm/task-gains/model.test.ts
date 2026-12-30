import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../../../../../../content/ml/serving-systems/inf-llm-experiments/infinitebench.json" with { type: "json" };
import { HIDDEN, mean, rows, shareOfGain } from "./model.ts";
import { render } from "./render.ts";

test("the typed-in rows average to what the paper prints", () => {
  const averages = { mistral: [25.2, 57.7], llama3: [18.4, 45.0] } as const;
  for (const model of ["mistral", "llama3"] as const) {
    assert.ok(Math.abs(mean(rows(model).map((r) => r.cut)) - averages[model][0]) < 0.06);
    assert.ok(Math.abs(mean(rows(model).map((r) => r.infllm)) - averages[model][1]) < 0.06);
  }
});

test("the note's sentences about the figure hold", () => {
  assert.equal(Math.round(shareOfGain(rows("mistral"), 3) * 100), 97);
  assert.equal(Math.round(shareOfGain(rows("llama3"), 2) * 100), 98);
  assert.ok(rows("llama3")[2]!.infllm < rows("llama3")[2]!.cut);
  const rest = rows("mistral").slice(HIDDEN);
  assert.equal(mean(rest.map((r) => r.infllm)).toFixed(1), "27.7");
  assert.equal(mean(rest.map((r) => r.cut)).toFixed(1), "26.0");
  assert.equal(mean(rows("llama3").slice(HIDDEN).map((r) => r.infllm)).toFixed(1), "27.8");
  assert.equal(mean(data.llama1m.scores.slice(HIDDEN)).toFixed(1), "25.5");
});

test("every task is drawn once for each model", () => {
  assert.equal(render().match(/class="tg-row"/g)?.length, 14);
});
