import assert from "node:assert/strict";
import { test } from "node:test";
import { guesses, parse } from "./model.ts";
import { compiled, render, says } from "./render.ts";

test("a forward jump in the listing is what stepping through the code found", () => {
  for (const type of ["uint64_t", "double"]) assert.equal(guesses(parse(compiled["sum_if gcc -O2"][type])), compiled["branch on the data"][`gcc -O2 ${type}`].sum_if);
});

test("every jump lands on a row of the loop", () => {
  for (const type of ["uint64_t", "double"]) {
    const l = parse(compiled["sum_if gcc -O2"][type]);
    for (const j of l.jumps) assert.ok(j.to >= 0 && j.to < l.rows.length);
    assert.equal(l.jumps.at(-1)!.to, 0);
    // All but the closing compare and jump are explained.
    assert.ok(l.rows.slice(0, -2).every((r) => says(r.code)));
  }
  assert.equal(render().match(/tt-guess/g)?.length, 1);
});

test("the table in the note is what the compilers did at -O1, -O2 and -O3", () => {
  const b = compiled["branch on the data"];
  for (const level of ["-O1", "-O2", "-O3"])
    for (const cc of ["gcc", "clang"]) {
      const ints = b[`${cc} ${level} uint64_t`];
      assert.deepEqual(ints, { sum_if: false, sum_mask: false, keep_if: true, keep_always: false });
      assert.equal(b[`${cc} ${level} double`].sum_if, cc === "gcc");
    }
});
