import assert from "node:assert/strict";
import { test } from "node:test";
import { method } from "../source.ts";
import { INPUTS, PAIRS, output } from "./model.ts";

test("the pairs differ where the note says, and nowhere else", () => {
  const differ = INPUTS.flatMap(([i]) => PAIRS.filter(([p]) => output(i, p).differs).map(([p]) => `${i} ${p} ${output(i, p).stream}`));
  assert.deepEqual(differ, ["norole group NullPointerException", "add filter UnsupportedOperationException", "add map UnsupportedOperationException"]);
});

test("an empty list, and a sum too large for an int", () => {
  assert.equal(output("none", "all").stream, "true");
  assert.equal(output("none", "any").stream, "false");
  assert.equal(output("huge", "sum").loop, String(3_000_000_000 | 0));
});

test("every pair is in the Java file, narrow enough for two columns", () => {
  for (const [p] of PAIRS) for (const half of ["Loop", "Stream"]) {
    const code = method(p + half, true);
    assert.ok(code.split("\n").every((l) => l.length <= 46), code);
  }
});
