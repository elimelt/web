import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST, OPENING, SWAPS, compare, split } from "./model.ts";
import opening from "./opening.json" with { type: "json" };
import { columnsHtml, readout } from "./render.ts";
import { model } from "#lib/tiny-llama.node.ts";

test("the opening state is what the model computes", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(compare(model, OPENING))), opening);
});

test("a swapped word changes itself in layer 1 and everything from itself on below", () => {
  const words = split(FIRST);
  words.forEach((w, i) => {
    const swap = SWAPS[w];
    if (!swap) return;
    assert.equal(model.encode(w, false).length, model.encode(swap, false).length, `${w} and ${swap} differ in length`);
    const view = compare(model, words.with(i, swap).join(" "));
    assert.equal(view.prefix, i);
    view.columns.forEach((c, j) => assert.deepEqual(c.same, c.same.map((_, l) => (l === 0 ? j !== i : j < i))));
  });
});

test("a word added at the front leaves nothing, layer 1 included", () => {
  const view = compare(model, `Today, ${FIRST}`);
  assert.ok(view.columns.every((c) => c.same.every((s) => !s)));
});

test("the text's claims: sad for scared, happy for brave", () => {
  assert.equal(compare(model, FIRST).next.word, "sad");
  assert.equal(compare(model, FIRST.replace("scared", "brave")).next.word, "happy");
});

test("a line stands before the first word that can't be reused, unless that is the first or none", () => {
  const stops = (text: string) => columnsHtml(compare(model, text), false).split("kc-stop").length - 1;
  assert.equal(stops(OPENING), 1);
  assert.equal(stops(FIRST), 0);
  assert.equal(stops(`Today, ${FIRST}`), 0);
  assert.equal(readout(compare(model, OPENING)), "The 7 words before the line can be reused. The faded blue bars after it can’t.");
});
