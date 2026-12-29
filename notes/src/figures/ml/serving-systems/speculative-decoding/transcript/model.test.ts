import assert from "node:assert/strict";
import { test } from "node:test";
import { before, pieces, rounds } from "./model.ts";
import { render } from "./render.ts";

test("the text's counts", () => {
  assert.equal(pieces.length, 100);
  assert.equal(pieces.filter((p) => p.by === "draft").length, 68);
  assert.equal(rounds.length, 32);
  assert.equal(pieces.filter((p) => p.by === "target").length, 32);
  const digits = pieces.filter((p) => /^([0-9A-F]|[0-9a-f])$/.test(p.text));
  assert.equal(digits.length, 23);
  assert.equal(digits.filter((p) => p.by === "draft").length, 6);
});

test("the recorded decisions follow from the recorded chances", () => {
  for (const r of rounds) {
    r.positions.forEach((p, i) => assert.equal(p.u! < p.qx / p.px, i < r.accepted));
  }
});

test("the drawing holds the whole text, in order", () => {
  const drawn = render().replace(/\n<p.*$/s, "").replace(/<s>.*?<\/s>/gs, "").replace(/<b class="st-nl">.*?<\/b>/g, "").replace(/<[^>]*>/g, "").replace(/&gt;/g, ">");
  assert.equal(drawn, before + pieces.map((p) => p.text).join(""));
});
