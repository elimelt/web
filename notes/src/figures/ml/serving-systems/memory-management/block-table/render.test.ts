import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOCK, LENGTH, TABLE, render } from "./render.ts";

test("the drawing holds the request it names", () => {
  assert.equal(TABLE.length, Math.ceil(LENGTH / BLOCK));
  const html = render();
  for (const words of ["0–15", "16–31", "32–40", "[2, 5, 0]"]) assert.ok(html.includes(words), words);
  // The answer has 9 of 16 tokens in its last block, drawn twice: in order and in memory.
  assert.equal(html.match(/class="bt-answer"[^>]*width="24.75"/g)?.length, 2);
});
