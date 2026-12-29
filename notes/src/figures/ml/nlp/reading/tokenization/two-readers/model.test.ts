import assert from "node:assert/strict";
import { test } from "node:test";
import fixture from "./fixture.json" with { type: "json" };
import data from "./vocab.json" with { type: "json" };
import { encode, readable, vocabulary } from "./model.ts";

test("cuts every line as Hugging Face tokenizers does", () => {
  for (const name of ["book", "python"] as const) {
    const vocab = vocabulary(data[name]);
    assert.equal(vocab.size, data[name].length, "no token is learned twice");
    for (const [line, tokens] of fixture[name] as [string, string[]][]) assert.deepEqual(encode(line, vocab), tokens, line);
  }
});

test("tokens read as text, or as bytes where a letter is broken", () => {
  assert.equal(readable("Ġwhale"), " whale");
  assert.equal(readable("Ã©"), "é");
  assert.equal(readable("Ã"), "c3");
});
