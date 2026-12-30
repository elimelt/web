import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { N, render, when } from "./render.ts";

test("agrees with check.py", () => {
  const text = readFileSync(new URL("../../../../../../content/math/probability/waiting-times-experiments/check.txt", import.meta.url), "utf8");
  const line = text.match(/until the j-th new server: \{(.*)\}/)![1];
  for (const [k, v] of line.split(", ").map((p) => p.split(": ").map(Number))) assert.ok(Math.abs(when(k) - v) < 0.06, `${k}`);
  assert.equal(when(1), 1);
  assert.equal((render().match(/cl-mark/g) ?? []).length, N);
});
