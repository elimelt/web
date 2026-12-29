import assert from "node:assert/strict";
import { test } from "node:test";
import { PHRASES, pieces } from "./model.ts";

test("pieces rebuild the text, and match Python's regex module", () => {
  // counted with `regex` and the patterns in bpe_reference.py
  const want = { gpt2: [2, 9], o200k: [2, 2] };
  for (const rule of ["gpt2", "o200k"] as const) {
    PHRASES.forEach(({ text }, i) => {
      assert.equal(pieces(text, rule).join(""), text);
      assert.equal(pieces(text, rule).length, want[rule][i]);
    });
  }
});
