import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };

/** Runs the pushes on the way to a probe over the two words add() stored. */
function pushes(skip: number, returnAddress: number): number[] {
  const word = Array<number>(20).fill(0);
  word[0] = 2;
  word[1] = 2;
  let top = skip / 8;
  for (const value of [returnAddress, 0 /* rcx, cleared by the test */]) word[top++] = value;
  return word;
}

test("two pushes explain the sum the process computed", () => {
  const { before, nop5, nop10 } = data;
  assert.equal(before.sum, 4);
  const broken = pushes(0, nop5.next);
  assert.deepEqual(nop5.below.slice(0, 2), broken.slice(0, 2));
  assert.equal(nop5.sum, broken[0] + broken[1]);
  const fixed = pushes(128, nop10.next);
  assert.deepEqual([...nop10.below.slice(0, 2), ...nop10.below.slice(16, 18)], [...fixed.slice(0, 2), ...fixed.slice(16, 18)]);
  assert.equal(nop10.sum, 4);
});
