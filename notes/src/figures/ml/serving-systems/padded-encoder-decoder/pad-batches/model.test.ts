import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIPS, WINDOW, arrival, computed, kept, longest, sorted, swap } from "./model.ts";
import { render } from "./render.ts";

/** Every way to split the clips into groups of four. */
function* partitions(rest: number[]): Generator<number[][]> {
  if (!rest.length) return yield [];
  const [first, ...others] = rest;
  for (let i = 0; i < others.length; i++)
    for (let j = i + 1; j < others.length; j++)
      for (let k = j + 1; k < others.length; k++) {
        const group = [first, others[i], others[j], others[k]];
        for (const tail of partitions(others.filter((x) => !group.includes(x)))) yield [group, ...tail];
      }
}

test("kept lengths follow the fixed margin, and a clip whose cut would be under 100 positions stays whole", () => {
  assert.equal(kept(2.1), 105 + 100);
  assert.equal(kept(5), 350);
  assert.equal(kept(26), 1400);
  assert.equal(kept(26.1), WINDOW);
  assert.equal(kept(29.3), WINDOW);
});

test("none of the 5,775 ways to batch the clips beats sorting them", () => {
  let n = 0;
  let least = Infinity;
  for (const p of partitions(CLIPS.map((_, i) => i))) {
    n++;
    least = Math.min(least, computed(p));
  }
  assert.equal(n, 5775);
  assert.equal(computed(sorted()), least);
});

test("the numbers in the note", () => {
  assert.equal(CLIPS.length * WINDOW, 18000);
  assert.equal(computed(arrival()), 16880);
  assert.equal(computed(sorted()), 9200);
  assert.deepEqual(arrival().map(longest), [1500, 1220, 1500]);
  assert.deepEqual(sorted().map(longest), [255, 545, 1500]);
});

test("a swap keeps every clip exactly once", () => {
  const b = swap(arrival(), 3, 9);
  assert.deepEqual(b.flat().sort((x, y) => x - y), CLIPS.map((_, i) => i));
  assert.ok(b[0].includes(9) && b[2].includes(3));
});

test("the page has all twelve clips before any script runs", () => {
  assert.equal(render().match(/data-clip=/g)?.length, 12);
});
