import assert from "node:assert/strict";
import { test } from "node:test";
import { PAIRS } from "./model.ts";
import { outcome, render } from "./render.ts";

test("each pair has one part that can be lost, and not always the same button", () => {
  for (const p of PAIRS) assert.equal(p.things.filter((t) => t.spare).length, 1, p.id);
  assert.equal(new Set(PAIRS.map((p) => p.things.findIndex((t) => t.spare))).size, 2);
});

test("the page opens with the recoverable part of each pair removed", () => {
  const shown = render().replace(/<noscript>.*<\/noscript>/s, "");
  for (const p of PAIRS) for (const t of p.things) assert.equal(shown.includes(t.gone), t.spare, t.name);
  assert.equal(shown.split('aria-pressed="true"').length - 1, PAIRS.length);
  assert.match(outcome(3, 1), /can’t recover/);
  assert.equal(outcome(0, null), "");
});
