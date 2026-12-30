import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { above, overall, render, stretches } from "./render.ts";

const printed = readFileSync(path.join(import.meta.dirname, "../../../../../../content/math/probability/variance-and-covariance-experiments/checks.txt"), "utf8");

test("the drawn averages and error bars are the ones checks.py found", () => {
  stretches.forEach(({ average, error }, k) => assert.ok(printed.includes(`  stretch ${k + 1}  ${average.toFixed(2)}  error bar ${error.toFixed(2)}\n`), `stretch ${k + 1}: ${average} ${error}`));
  assert.equal(stretches.filter(({ average, error }) => Math.abs(average - overall) < 2 * error).length, 1);
  assert.equal(above.length, 3);
  assert.doesNotMatch(render(), /NaN|undefined/);
});
