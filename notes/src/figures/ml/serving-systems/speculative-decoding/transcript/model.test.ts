import assert from "node:assert/strict";
import { test } from "node:test";
import { before, pieces, rounds } from "./model.ts";
import { render } from "./render.ts";

test("the text's counts", () => {
  assert.equal(pieces.length, 100);
  assert.equal(pieces.filter((p) => p.by === "draft").length, 68);
  assert.equal(rounds.length, 32);
  assert.equal(pieces.filter((p) => p.by === "target").length, 32);
  // Every pass ends with the target's own token, and the first is the 8 of 0x8A.
  for (const r of rounds) assert.equal(r.emitted.length, r.accepted + 1);
  assert.equal(pieces.slice(0, 6).map((p) => p.text).join(""), " #  0x8A");
  assert.equal(pieces[4].by, "target");
  const overlaps = rounds.flatMap((r) => r.positions.map((p) => p.alpha));
  assert.equal((overlaps.reduce((a, b) => a + b, 0) / overlaps.length).toFixed(2), "0.80");
});

test("the recorded decisions follow from the recorded chances", () => {
  for (const r of rounds) {
    r.positions.forEach((p, i) => assert.equal(p.u! < p.qx / p.px, i < r.accepted));
  }
});

test("the drawing holds the whole text, in order", () => {
  const drawn = render().replace(/\n<p.*$/s, "").replace(/<s>.*?<\/s>/gs, "").replace(/<\/div><div class="st-line">/g, "\n").replace(/<b class="st-nl">.*?<\/b>/g, "").replace(/<[^>]*>/g, "").replace(/&gt;/g, ">");
  assert.equal(drawn, before + pieces.map((p) => p.text).join(""));
});
