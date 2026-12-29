import assert from "node:assert/strict";
import { test } from "node:test";
import { DIGITS, move, room, run } from "../slide/model.ts";
import data from "./answers.json" with { type: "json" };
import { panels, render, right } from "./render.ts";

test("the first table is what the page's own network answers", () => {
  DIGITS.forEach((d, i) => {
    const [up, down, left, far] = room(d.image);
    assert.deepEqual(data[i].room, [up, down, left, far]);
    let said = "";
    for (let y = -up; y <= down; y++) for (let x = -left; x <= far; x++) said += run(move(d.image, y, x)).answer;
    assert.equal(data[i].answers.flat, said, `digit ${i}`);
  });
});

test("the 9 at home is a 9 in all three, and its place is outlined once in each", () => {
  const html = panels(9);
  assert.equal(html.match(/class="ca-home">9</g)?.length, 3);
  assert.equal(html.match(/ca-home/g)?.length, 3);
  assert.deepEqual(right(9, "flat"), [35, 117]);
  assert.match(render(), /aria-pressed="true" disabled>9</);
});
