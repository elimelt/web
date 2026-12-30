import assert from "node:assert/strict";
import test from "node:test";
import { anyPlace, twoOfFour, wholeInputs } from "./model.ts";
import { corner } from "./data.ts";

const c = corner();
const kept = (row: boolean[]) => row.filter(Boolean).length;

test("each pattern removes half, in its own way", () => {
  assert.equal(c.score.length, 16);
  assert.equal(c.score[0].length, 2048);
  for (const row of anyPlace(c)) assert.equal(kept(row), 1024);
  for (const row of twoOfFour(c)) for (let j = 0; j < 2048; j += 4) assert.equal(kept(row.slice(j, j + 4)), 2);
  const whole = wholeInputs(c);
  assert.equal(kept(whole[0]), 1024);
  for (const row of whole) assert.deepEqual(row, whole[0]);
});

test("two of four keeps the larger two, equal ones included", () => {
  assert.deepEqual(twoOfFour({ score: [[3, 1, 2, 4]] }), [[true, false, false, true]]);
  assert.deepEqual(twoOfFour({ score: [[1, 1, 1, 1]] }), [[true, true, false, false]]);
});
