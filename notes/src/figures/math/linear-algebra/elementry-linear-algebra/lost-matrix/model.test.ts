import assert from "node:assert/strict";
import test from "node:test";
import { compare, eq, LOST, KEPT, MISSING, column, parse, q, read, RECIPES, recipes, REDUCED, rref, sameRecipe, show, type Q } from "./model.ts";
import { FILLED, render, solved, status } from "./render.ts";
import fixture from "./rref.fixture.json" with { type: "json" };

const text = (M: Q[][]) => M.map((r) => r.map(show));
const minusSign = (s: string) => s.replace("-", "−");

test("reduces 155 matrices as sympy does", () => {
  assert.equal(fixture.rref.length, 155);
  for (const f of fixture.rref) {
    const { R, pivots } = rref(f.input.map((r) => r.map((x) => parse(x)!)));
    assert.deepEqual(text(R), f.rref.map((r) => r.map(minusSign)));
    assert.deepEqual(pivots, f.pivots);
  }
});

test("a recipe that holds in R holds in the matrix itself", () => {
  for (const f of fixture.rref) {
    const M = f.input.map((r) => r.map((x) => parse(x)!));
    const { R, pivots } = rref(M);
    recipes(R, pivots).forEach((recipe, c) => {
      if (recipe === "pivot") return;
      M.forEach((row) => {
        const sum = recipe.reduce((s, t) => q(s.n * t.times.d * row[t.of].d + t.times.n * row[t.of].n * s.d, s.d * t.times.d * row[t.of].d), q(0));
        assert.ok(eq(sum, row[c]));
      });
    });
  }
});

test("the lost matrix and its reduced form", () => {
  assert.deepEqual(text(REDUCED.R), [["1", "2", "0", "3", "4"], ["0", "0", "1", "−1", "1"], ["0", "0", "0", "0", "0"]]);
  assert.deepEqual(REDUCED.pivots, KEPT);
});

test("the edits named in the text", () => {
  const count = (b: boolean[][] | boolean[]) => b.flat().filter(Boolean).length;
  const five = compare(FILLED("2,2=5"));
  assert.deepEqual([count(five.inM), count(five.inR), count(five.inRecipes)], [1, 8, 1]);
  assert.deepEqual(five.pivots, [0, 1, 2]);
  assert.ok(sameRecipe(five.made[3], RECIPES[3]) && sameRecipe(five.made[4], RECIPES[4]));
  const seven = compare(FILLED("3,5=7"));
  assert.deepEqual(text(seven.R), [["1", "2", "0", "3", "0"], ["0", "0", "1", "−1", "0"], ["0", "0", "0", "0", "1"]]);
  assert.equal(seven.made[4], "pivot");
});

test("typed columns are read correctly", () => {
  for (const c of MISSING) assert.deepEqual(read(c, column(LOST, c)), { right: true, recipe: RECIPES[c] });
  // The column of R itself, the likeliest wrong answer.
  assert.equal(read(3, column(REDUCED.R, 3)).recipe, "pivot");
  assert.equal(read(3, [q(2), q(4), q(2)]).right, false);
  assert.deepEqual(read(3, [q(0), q(0), q(0)]).recipe, []);
});

test("a wrong column is described as the whole matrix would reduce", () => {
  let pivots = 0;
  for (const c of MISSING)
    for (let k = 0; k < 343; k++) {
      const typed = [k % 7, Math.floor(k / 7) % 7, Math.floor(k / 49)].map((x) => q(x - 2));
      const { recipe } = read(c, typed);
      const whole = compare(LOST.map((row, i) => row.map((x, j) => (j === c ? typed[i] : x))));
      assert.ok(sameRecipe(recipe, whole.made[c]));
      if (recipe === "pivot") pivots++;
    }
  assert.ok(pivots > 0 && pivots < 1029);
});

test("entries", () => {
  assert.equal(show(parse(" −3/6 ")!), "−1/2");
  assert.equal(show(parse("0.25")!), "1/4");
  for (const bad of ["", "-", "1/0", "x", "1e9", "99999", "1/2/3"]) assert.equal(parse(bad), null);
});

test("markup", () => {
  assert.equal(render().match(/<input/g)!.length, 15);
  assert.doesNotMatch(render() + solved(FILLED("2,2=5")).status, /undefined|NaN/);
  assert.match(status(compare(LOST)), /pivots/);
});
