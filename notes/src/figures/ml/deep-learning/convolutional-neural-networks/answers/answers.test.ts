import assert from "node:assert/strict";
import { test } from "node:test";
import { DIGITS, move, room, run } from "../slide/model.ts";
import data from "./answers.json" with { type: "json" };
import { near, panels, render, right, rightNear } from "./render.ts";

test("the first table is what the page's own network answers", () => {
  DIGITS.forEach((d, i) => {
    const [up, down, left, far] = room(d.image);
    assert.deepEqual(data[i].room, [up, down, left, far]);
    let said = "";
    for (let y = -up; y <= down; y++) for (let x = -left; x <= far; x++) said += run(move(d.image, y, x)).answer;
    assert.equal(data[i].answers.flat, said, `digit ${i}`);
  });
});

test("the 9 at home is a 9 in both, and its place is outlined once in each", () => {
  const html = panels(9);
  assert.equal(html.match(/class="ca-home">9</g)?.length, 2);
  assert.equal(html.match(/ca-home/g)?.length, 2);
  assert.deepEqual(right(9, "flat"), [35, 117]);
  assert.deepEqual([rightNear(9, "flat"), rightNear(9, "refit")], [[33, 63], [59, 63]]);
  assert.deepEqual(near(9), { top: 2, bottom: 8, left: 4, right: 12 });
  assert.match(render(), /aria-pressed="true" disabled>9</);
});

test("training the last layer again costs the 3 its usual place", () => {
  assert.match(panels(3), /class="ca-home">3<[\s\S]*class="ca-wrong ca-home">5</);
});

test("the counts in the text: ten digits together, the 3, and the 9 four pixels right", () => {
  const sum = (net: "flat" | "refit") => DIGITS.reduce((n, _, d) => n + rightNear(d, net)[0], 0);
  assert.deepEqual([sum("flat"), sum("refit"), DIGITS.reduce((n, _, d) => n + rightNear(d, "flat")[1], 0)], [489, 640, 696]);
  assert.deepEqual([rightNear(3, "flat"), rightNear(3, "refit")], [[36, 72], [21, 72]]);
  const [up, , left, far] = data[9].room;
  assert.equal(data[9].answers.refit[up * (left + far + 1) + left + 4], "4");
});
