import assert from "node:assert/strict";
import { test } from "node:test";
import { model } from "#lib/tiny-llama.node.ts";
import tails from "./tails.json" with { type: "json" };

// Written apart from story/model.ts: sort, add up, count.
test("the recorded distributions are the model's, and so are the cuts", () => {
  for (const t of tails) {
    const z = Array.from(model.run(model.encode(t.text)).logits);
    const all = z.reduce((s, x) => s + Math.exp(x), 0);
    const p = z.map((x) => Math.exp(x) / all).sort((a, b) => b - a);
    t.p.forEach((x, i) => assert.ok(Math.abs(x - p[i]) < 1e-5));
    let mass = 0;
    let n = 0;
    while (mass < 0.9) mass += p[n++];
    assert.equal(n, t.kept);
    assert.ok(Math.abs(t.ten - p.slice(0, 10).reduce((a, b) => a + b)) < 1e-9);
  }
});

test("what the text says of the two cuts", () => {
  const [day, very] = tails;
  assert.equal(day.kept, 2);
  assert.deepEqual(day.pieces.slice(0, 2), [" on", ","]);
  for (const w of [" there", " with", " was"]) assert.ok(day.pieces.slice(2, 10).includes(w));
  const two = day.p[0] + day.p[1];
  assert.equal(Math.round((100 * (day.ten - two)) / day.ten), 6);
  assert.equal(Math.round(100 * (1 - very.ten)), 39);
});
