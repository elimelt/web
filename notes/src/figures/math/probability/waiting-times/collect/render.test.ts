import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { N, render, when } from "./render.ts";

test("agrees with check.py", () => {
  const text = readFileSync(new URL("../../../../../../content/math/probability/waiting-times-experiments/check.txt", import.meta.url), "utf8");
  const list = text.match(/until the j-th new server: \{(.*)\}/)![1];
  for (const [k, v] of list.split(", ").map((p) => p.split(": ").map(Number))) assert.ok(Math.abs(when(k) - v) < 0.06, `${k}`);
  assert.equal(when(1), 1);
  // One step up per server, and the last one ends at the top right.
  const line = render().match(/class="cl-line"[^>]* d="([^"]*)"/)![1];
  assert.equal((line.match(/V/g) ?? []).length, N);
  assert.match(line, /V0\.00$/);
});
