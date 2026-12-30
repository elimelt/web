import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { full, head, rows } from "./model.ts";

test("the means are the ones summarize.py wrote, and the text's", () => {
  const txt = readFileSync(new URL("../../../../../../content/ml/training-systems/peft-and-preference-optimization-experiments/summary.txt", import.meta.url), "utf8");
  const said = (name: string) => Number(new RegExp(`^${name} +mean ([\\d.]+)`, "m").exec(txt)![1]);
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.006, `${a} ${b}`);
  near(full.mean, said("full"));
  near(head.mean, said("head"));
  for (const r of rows) {
    near(r.lora.mean, said(`lora${r.rank}`));
    near(r.cut.mean, said(`trunc${r.rank}`));
  }
  const eight = rows.find((r) => r.rank === 8)!;
  assert.deepEqual([eight.lora.mean, eight.cut.mean, head.mean, full.mean].map((x) => x.toFixed(1)), ["76.5", "65.9", "68.8", "77.7"]);
});
