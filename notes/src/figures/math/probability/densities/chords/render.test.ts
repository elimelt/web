import assert from "node:assert/strict";
import { test } from "node:test";
import { CHORDS, WAYS, chords, isLong, render } from "./render.ts";

test("the drawn chords split as the chances say", () => {
  WAYS.forEach((way, i) => {
    const [a, b] = way.chance.split("/").map(Number);
    assert.equal(chords(way, 7 + i).filter(({ d }) => isLong(d)).length, (CHORDS * a) / b, way.name);
  });
});
test("the area of each density below one half is the chance", () => {
  for (const way of WAYS) {
    const [a, b] = way.chance.split("/").map(Number);
    let area = 0;
    for (let i = 0; i < 5000; i++) area += way.density(((i + 0.5) / 5000) * 0.5) * (0.5 / 5000);
    assert.ok(Math.abs(area - a / b) < 1e-4, `${way.name} ${area}`);
  }
});
test("nothing drawn is broken", () => assert.doesNotMatch(render(), /NaN|Infinity|undefined/));
