import assert from "node:assert/strict";
import { test } from "node:test";
import { PAIRS } from "./model.ts";
import { outcome, render } from "./render.ts";

test("each pair has one thing that can be spared, and not always the same button", () => {
  for (const p of PAIRS) assert.equal(p.things.filter((t) => t.spare).length, 1, p.id);
  assert.equal(new Set(PAIRS.map((p) => p.things.findIndex((t) => t.spare))).size, 2);
});

test("no answer is on the page before a click, except for readers without scripts", () => {
  const shown = render().replace(/<noscript>.*<\/noscript>/s, "");
  for (const p of PAIRS) for (const t of p.things) assert.ok(!shown.includes(t.gone));
  assert.match(outcome(3, 1), /can’t do without/);
  assert.equal(outcome(0, null), "");
});
