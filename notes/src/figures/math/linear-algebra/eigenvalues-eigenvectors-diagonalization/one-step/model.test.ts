import assert from "node:assert/strict";
import { test } from "node:test";
import { times } from "../two-pieces/model.ts";
import { A, NEXT, PIECES, START, nextPieces } from "./model.ts";

test("A scales each piece by its factor, and the pieces add up before and after", () => {
  PIECES.forEach((p, i) => assert.deepEqual(times(A, p.at0), nextPieces[i]));
  for (const i of [0, 1]) {
    assert.equal(PIECES[0].at0[i] + PIECES[1].at0[i], START[i]);
    assert.equal(nextPieces[0][i] + nextPieces[1][i], NEXT[i]);
  }
});

test("ten steps, by multiplying and by the pieces, as the text has it", () => {
  let x = START;
  for (let k = 0; k < 10; k++) x = times(A, x);
  assert.deepEqual(x, [524800, 523776]);
  assert.deepEqual(x, [0, 1].map((i) => PIECES[0].at0[i] * 4 ** 10 + PIECES[1].at0[i] * 2 ** 10));
});
