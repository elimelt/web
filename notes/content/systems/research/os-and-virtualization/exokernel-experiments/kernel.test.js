// node --test kernel.test.js
import assert from "node:assert/strict";
import { test } from "node:test";
import { pointers, run } from "./formats.js";
import { allocate, create, mayRead } from "./kernel.js";

const file = [4, 5, 0, 0, 0, 0, 0, 0, 2]; // owns blocks 4 and 5
const ask = (change, block = 9) => allocate(pointers, file, change, block, new Set([9, 12]));

test("the same numbers are different blocks in the two formats", () => {
  assert.deepEqual(pointers([7, 2]), [7, 2]);
  assert.deepEqual(run([7, 2]), [7, 8]);
});

test("the four changes on the page", () => {
  assert.deepEqual(ask([[2, 9], [8, 3]]), [4, 5, 9, 0, 0, 0, 0, 0, 3]);
  assert.equal(ask([[2, 9], [3, 7]]), null);
  assert.deepEqual(ask([[2, 9], [8, 200]]), [4, 5, 9, 0, 0, 0, 0, 0, 200]);
  assert.equal(ask([[0, 9]]), null);
});

test("a block that isn't free is refused, and a granted one is no longer free", () => {
  assert.equal(ask([[2, 7]], 7), null);
  const free = new Set([9]);
  allocate(pointers, file, [[2, 9]], 9, free);
  assert.equal(free.size, 0);
});

test("the same check serves the other format", () => {
  assert.deepEqual(allocate(run, [7, 2], [[1, 3]], 9, new Set([9])), [7, 3]);
  assert.equal(allocate(run, [7, 2], [[1, 4]], 9, new Set([9, 10])), null);
});

test("a deterministic owns never owns a block that wasn't granted", () => {
  // Every function from three states to subsets of {7, 9}: all 64 of them.
  const sets = [[], [7], [9], [7, 9]];
  const zeros = Array(9).fill(0);
  let honest = 0;
  for (const a of sets) for (const b of sets) for (const c of sets) {
    const owns = (m) => (m[0] === 0 ? a : m[0] === 9 ? b : c);
    if (!create(owns, zeros)) continue;
    const m = allocate(owns, zeros, [[0, 9]], 9, new Set([9]));
    if (!m) continue;
    honest++;
    assert.ok(mayRead(owns, m, 9) && !mayRead(owns, m, 7));
  }
  assert.equal(honest, 4);
});
