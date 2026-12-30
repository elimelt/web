import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CASES, resolve, type Level } from "./model.ts";

const file = new URL("../../../../../../content/hardware/digital-design/system-verilog-experiments/results.txt", import.meta.url);

test("two drivers on a wire read what Icarus prints, for all 16 pairs", () => {
  const pairs = [...readFileSync(file, "utf8").matchAll(/^wire driven by ([01xz]) and ([01xz]) reads ([01xz])$/gm)];
  assert.equal(pairs.length, 16);
  for (const [line, a, b, y] of pairs) assert.equal(resolve(a as Level, b as Level), y, line);
  assert.deepEqual(CASES.map((c) => resolve(c.a, c.b)).join(""), "1x1z");
});
